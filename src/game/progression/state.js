// The player's saved progress and every rule that changes it.
// Pure functions shared by the browser (guest / offline play) and the server
// (accounts). The server runs these same functions on its own copy of the state,
// so a modified browser can never grant itself coins, items or unlocks.
//
// Every action takes a state and returns { state, result } with a NEW state object.
// Invalid actions throw GameError(code, message).

import { CUSTOMERS, CAMPAIGN_CUSTOMERS, getCustomer, countTargetsByType } from '../data/customers.js';
import { levelForXp, levelProgress } from './levels.js';
import { computeTreatmentRewards, computeVisitRewards, normalizeStats } from './rewards.js';
import {
  TOOL_UNLOCKS, TOOL_UPGRADE_LEVELS, MAX_TOOL_UPGRADE, toolModifiers,
  SHOP_ITEMS, SHOP_BY_ID, STARTER_ITEMS, MAX_DECORATIONS_EQUIPPED, ACHIEVEMENTS,
} from './catalog.js';
import { dayId, getDailyChallengeDef, getWeeklyEventDef, readMetric } from './challenges.js';

export const STATE_VERSION = 1;
export const STARTING_COINS = 100;
export const HISTORY_LIMIT = 50;
/** Visits in the other games: 'ear' is Ear Perfect, 'smile' is Smile Perfect. */
export const VISIT_MODES = ['ear', 'smile'];
export const MODES = ['campaign', 'free', 'sandbox', 'event', ...VISIT_MODES];

export class GameError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'GameError';
    this.code = code;
    this.status = status;
  }
}

const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

function emptyCounters() {
  return { treatments: 0, threeStars: 0, flawless: 0, blemishes: 0, underPar: 0, eventTreatments: 0, eventThreeStars: 0, byType: {} };
}

export function createInitialState() {
  return {
    v: STATE_VERSION,
    coins: STARTING_COINS,
    xp: 0,
    level: 1,
    stats: {
      treatments: 0, threeStars: 0, flawless: 0, blemishes: 0, underPar: 0, playTimeMs: 0,
      coinsEarned: 0, coinsSpent: 0, dailyClaims: 0, weeklyClaims: 0, eventTreatments: 0, sandboxSessions: 0, byType: {},
    },
    customers: {}, // id -> { completed, bestScore, bestStars, medal, firstClearAt, lastAt }
    tools: { upgrades: {} }, // toolId -> upgrade level
    clinic: { owned: [...STARTER_ITEMS], equipped: { theme: 'theme_mint', decorations: ['deco_plant', 'deco_shelf'] } },
    achievements: {}, // id -> unlockedAt
    daily: { day: null, counters: emptyCounters(), claimed: false },
    weekly: { weekId: null, counters: emptyCounters(), claimed: false },
    settings: {},
    history: [],
    ads: { outfitTrialUntil: 0 },
  };
}

/** Fills in anything missing from an older or partial save. Never throws. */
export function migrateState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object') return base;
  const s = clone(raw);
  const out = { ...base, ...s };
  out.v = STATE_VERSION;
  out.coins = Math.max(0, Math.floor(Number(s.coins) || 0));
  out.xp = Math.max(0, Math.floor(Number(s.xp) || 0));
  out.level = levelForXp(out.xp);
  out.stats = { ...base.stats, ...(s.stats || {}) };
  out.customers = s.customers && typeof s.customers === 'object' ? s.customers : {};
  out.tools = { upgrades: { ...(s.tools?.upgrades || {}) } };
  const owned = Array.isArray(s.clinic?.owned) ? s.clinic.owned.filter((id) => SHOP_BY_ID[id]) : [];
  out.clinic = {
    owned: [...new Set([...STARTER_ITEMS, ...owned])],
    equipped: {
      theme: SHOP_BY_ID[s.clinic?.equipped?.theme] ? s.clinic.equipped.theme : base.clinic.equipped.theme,
      decorations: Array.isArray(s.clinic?.equipped?.decorations)
        ? s.clinic.equipped.decorations.filter((id) => SHOP_BY_ID[id]?.slot === 'decorations')
        : base.clinic.equipped.decorations,
    },
  };
  out.achievements = s.achievements && typeof s.achievements === 'object' ? s.achievements : {};
  out.daily = { ...base.daily, ...(s.daily || {}), counters: { ...emptyCounters(), ...(s.daily?.counters || {}) } };
  out.weekly = { ...base.weekly, ...(s.weekly || {}), counters: { ...emptyCounters(), ...(s.weekly?.counters || {}) } };
  out.settings = s.settings && typeof s.settings === 'object' ? s.settings : {};
  out.history = Array.isArray(s.history) ? s.history.slice(0, HISTORY_LIMIT) : [];
  out.ads = { outfitTrialUntil: Number(s.ads?.outfitTrialUntil) || 0 };
  out.adClaims = Array.isArray(s.adClaims) ? s.adClaims.filter((x) => typeof x === 'string').slice(-60) : [];
  return out;
}

// ---------------------------------------------------------------- unlocks

export function isCustomerUnlocked(state, customer, nowMs = Date.now()) {
  if (!customer) return false;
  const u = customer.unlock || { type: 'start' };
  if (customer.eventOnly) {
    const ev = getWeeklyEventDef(nowMs);
    if (!ev || ev.customerId !== customer.id) return Boolean(state.customers[customer.id]?.completed);
  }
  if (u.type === 'start') return true;
  if (u.type === 'level') return state.level >= (u.level || 1);
  if (u.type === 'customer') return (state.customers[u.customerId]?.bestStars || 0) >= (u.minStars || 1);
  return false;
}

/** Customers the player can pick now (campaign order, then an active event guest). */
export function unlockedCustomerIds(state, nowMs = Date.now()) {
  return CUSTOMERS.filter((c) => isCustomerUnlocked(state, c, nowMs)).map((c) => c.id);
}

/** Tool ids unlocked at the player's level. `tools` = TREATMENT's TOOLS list, if available. */
export function unlockedToolIds(state, tools = null) {
  const levels = { ...TOOL_UNLOCKS };
  if (Array.isArray(tools)) for (const t of tools) if (t?.id && !(t.id in levels)) levels[t.id] = t.unlockLevel || 1;
  return Object.entries(levels).filter(([, lvl]) => state.level >= lvl).map(([id]) => id);
}

function toolUnlockLevel(toolId) {
  return TOOL_UNLOCKS[toolId];
}

/** Which modes may start for this customer, and why not. */
export function checkCanStart(state, customerId, mode, nowMs = Date.now()) {
  const customer = getCustomer(customerId);
  if (!customer) throw new GameError('unknown_customer', 'That customer doesn\u2019t exist.', 404);
  if (!MODES.includes(mode)) throw new GameError('bad_mode', 'Unknown game mode.');
  if (VISIT_MODES.includes(mode)) return customer; // every customer is open in the other games
  const unlocked = isCustomerUnlocked(state, customer, nowMs);
  if (mode === 'free' && !state.customers[customerId]?.completed) {
    throw new GameError('not_completed', 'Finish this customer in the campaign first.', 403);
  }
  if (mode === 'event') {
    const ev = getWeeklyEventDef(nowMs);
    if (!ev || ev.customerId !== customerId) throw new GameError('event_over', 'That event isn\u2019t running right now.', 403);
  }
  if (!unlocked && mode !== 'free') throw new GameError('locked', 'That customer is still locked.', 403);
  return customer;
}

// ---------------------------------------------------------------- treatments

function refreshPeriods(s, nowMs) {
  const day = dayId(nowMs);
  if (s.daily.day !== day) s.daily = { day, counters: emptyCounters(), claimed: false };
  const ev = getWeeklyEventDef(nowMs);
  const weekId = ev ? ev.weekId : `none:${day.slice(0, 7)}`;
  if (s.weekly.weekId !== weekId) s.weekly = { weekId, counters: emptyCounters(), claimed: false };
}

function bump(counters, r, byType, isEvent) {
  counters.treatments += 1;
  if (r.stars === 3) counters.threeStars += 1;
  if (r.cleared && r.stats.mistakes === 0) counters.flawless += 1;
  if (r.cleared && r.underPar) counters.underPar += 1;
  let n = 0;
  for (const [t, c] of Object.entries(byType)) {
    counters.byType[t] = (counters.byType[t] || 0) + c;
    n += c;
  }
  counters.blemishes = (counters.blemishes || 0) + n;
  if (isEvent) {
    counters.eventTreatments += 1;
    if (r.stars === 3) counters.eventThreeStars += 1;
  }
}

/** Blemish counts by type, never more than the customer actually had. */
function clearedByType(customer, stats) {
  const max = countTargetsByType(customer);
  const out = {};
  const sent = stats.byType || {};
  const hasSent = Object.keys(sent).length > 0;
  let budget = stats.completed;
  // rounds use a random mix, so the types the client sends are trusted up to the round's total
  if (hasSent) {
    for (const [t, v0] of Object.entries(sent)) {
      const take = Math.min(Math.max(0, Math.floor(Number(v0) || 0)), budget);
      if (take > 0 && /^[a-zA-Z]{2,24}$/.test(t)) out[t] = take;
      budget -= Math.max(0, take);
    }
    return out;
  }
  for (const [t, m] of Object.entries(max)) {
    const v = stats.completed >= stats.total ? m : 0;
    const take = Math.min(v, budget);
    if (take > 0) out[t] = take;
    budget -= take;
  }
  if (!hasSent && stats.completed < stats.total && stats.completed > 0) {
    // spread a partial clear across types in order
    let left = stats.completed;
    for (const [t, m] of Object.entries(max)) {
      const take = Math.min(m, left);
      if (take > 0) out[t] = take;
      left -= take;
    }
  }
  return out;
}

function evaluateAchievements(s, nowMs) {
  const ctx = {
    campaignTotal: CAMPAIGN_CUSTOMERS.length,
    campaignCleared: CAMPAIGN_CUSTOMERS.filter((c) => s.customers[c.id]?.completed).length,
    campaignGold: CAMPAIGN_CUSTOMERS.filter((c) => s.customers[c.id]?.medal === 'gold').length,
  };
  const earned = [];
  for (const a of ACHIEVEMENTS) {
    if (s.achievements[a.id]) continue;
    let ok = false;
    try {
      ok = a.test(s, ctx);
    } catch {
      ok = false;
    }
    if (ok) {
      s.achievements[a.id] = nowMs;
      s.coins += a.coins;
      s.stats.coinsEarned += a.coins;
      earned.push({ id: a.id, name: a.name, desc: a.desc, coins: a.coins });
    }
  }
  return earned;
}

const MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 };

/**
 * Applies one finished treatment.
 * input: { customerId, mode, stats:{completed,total,mistakes,accuracy,timeMs}, stages|stagesDone, blemishTypesDone }
 */
export function applyTreatment(state, input, nowMs = Date.now()) {
  const mode = input?.mode === 'daily' ? 'campaign' : input?.mode || (input?.sandbox ? 'sandbox' : 'campaign');
  const before = migrateState(state);
  const customer = checkCanStart(before, input?.customerId, mode, nowMs);
  if (VISIT_MODES.includes(mode)) return applyVisit(before, customer, input, nowMs, mode);
  const s = clone(before);
  refreshPeriods(s, nowMs);

  const prev = s.customers[customer.id] || { completed: 0, bestScore: 0, bestStars: 0, medal: null };
  const ev = getWeeklyEventDef(nowMs);
  const coinMultiplier = mode !== 'sandbox' && ev ? ev.coinMultiplier || 1 : 1;
  const r = computeTreatmentRewards(customer, input, { mode, history: prev, coinMultiplier });

  if (mode === 'sandbox') {
    s.stats.sandboxSessions += 1;
    return { state: s, result: buildResult(before, s, r, [], customer) };
  }

  const levelBefore = s.level;
  const toolsBefore = new Set(unlockedToolIds(s));
  const customersBefore = new Set(unlockedCustomerIds(s, nowMs));

  s.coins += r.coins;
  s.xp += r.xp;
  s.level = levelForXp(s.xp);
  s.stats.coinsEarned += r.coins;
  s.stats.playTimeMs += r.stats.timeMs;

  const byType = clearedByType(customer, r.stats);
  const isEvent = Boolean(ev && ev.customerId === customer.id);
  s.stats.treatments += 1;
  if (r.stars === 3) s.stats.threeStars += 1;
  if (r.cleared && r.stats.mistakes === 0) s.stats.flawless += 1;
  if (r.cleared && r.underPar) s.stats.underPar += 1;
  for (const [t, c] of Object.entries(byType)) {
    s.stats.byType[t] = (s.stats.byType[t] || 0) + c;
    s.stats.blemishes += c;
  }
  if (isEvent) s.stats.eventTreatments += 1;
  bump(s.daily.counters, r, byType, isEvent);
  bump(s.weekly.counters, r, byType, isEvent);

  if (r.cleared) {
    const rec = { ...prev };
    rec.completed = (prev.completed || 0) + 1;
    rec.bestScore = Math.max(prev.bestScore || 0, r.score);
    rec.bestStars = Math.max(prev.bestStars || 0, r.stars);
    if (!prev.medal || MEDAL_RANK[r.medal] > MEDAL_RANK[prev.medal]) rec.medal = r.medal;
    rec.firstClearAt = prev.firstClearAt || nowMs;
    rec.lastAt = nowMs;
    s.customers[customer.id] = rec;
  } else if (!s.customers[customer.id]) {
    s.customers[customer.id] = { completed: 0, bestScore: Math.max(0, r.score), bestStars: 0, medal: null, lastAt: nowMs };
  }

  const achievements = evaluateAchievements(s, nowMs);
  s.history = [
    { at: nowMs, customerId: customer.id, mode, score: r.score, stars: r.stars, medal: r.medal, coins: r.coins, xp: r.xp },
    ...s.history,
  ].slice(0, HISTORY_LIMIT);

  const result = buildResult(before, s, r, achievements, customer);
  result.leveledUp = s.level > levelBefore;
  result.newTools = unlockedToolIds(s).filter((id) => !toolsBefore.has(id));
  result.newCustomers = unlockedCustomerIds(s, nowMs).filter((id) => !customersBefore.has(id));
  result.daily = dailyView(s, nowMs);
  result.event = weeklyView(s, nowMs);
  return { state: s, result };
}

/**
 * A finished visit in Ear Perfect or Smile Perfect. It pays into the same coins and XP, but leaves Pore Perfect's
 * campaign, records, challenges and achievements alone.
 */
function applyVisit(before, customer, input, nowMs, mode) {
  const s = clone(before);
  const r = computeVisitRewards(customer, input, mode);
  s.coins += r.coins;
  s.xp += r.xp;
  s.level = levelForXp(s.xp);
  s.stats.coinsEarned += r.coins;
  s.stats.playTimeMs += r.stats.timeMs;
  s.history = [
    { at: nowMs, customerId: customer.id, mode, score: r.score, stars: r.stars, medal: null, coins: r.coins, xp: r.xp },
    ...s.history,
  ].slice(0, HISTORY_LIMIT);
  const result = buildResult(before, s, r, [], customer);
  result.leveledUp = s.level > before.level;
  return { state: s, result };
}

function buildResult(before, s, r, achievements, customer) {
  return {
    customerId: customer.id,
    mode: r.mode,
    score: r.score,
    stars: r.stars,
    medal: r.medal,
    cleared: r.cleared,
    parts: r.parts,
    objectives: r.objectives,
    breakdown: r.breakdown,
    // reward earned by this treatment (achievement coins are listed separately)
    coins: r.coins,
    xp: r.xp,
    level: s.level,
    achievements,
    totals: { coins: s.coins, xp: s.xp, level: s.level, progress: levelProgress(s.xp) },
    leveledUp: false,
    newTools: [],
    newCustomers: [],
  };
}

// ---------------------------------------------------------------- shop and tools

export function purchase(state, itemId, nowMs = Date.now()) {
  const s = migrateState(state);
  const item = SHOP_BY_ID[itemId];
  if (!item) throw new GameError('unknown_item', 'That item doesn\u2019t exist.', 404);
  if (s.clinic.owned.includes(itemId)) throw new GameError('owned', 'You already own this.', 409);
  if (s.level < item.unlockLevel) throw new GameError('locked', `Reach level ${item.unlockLevel} to buy this.`, 403);
  if (s.coins < item.price) throw new GameError('not_enough_coins', 'Not enough coins yet.', 402);
  s.coins -= item.price;
  s.stats.coinsSpent += item.price;
  s.clinic.owned.push(itemId);
  const achievements = evaluateAchievements(s, nowMs);
  return { state: s, result: { itemId, spent: item.price, coins: s.coins, achievements } };
}

/** Theme: replaces the equipped theme. Decoration: toggles it on or off. */
export function equip(state, itemId, slot = null) {
  const s = migrateState(state);
  const item = SHOP_BY_ID[itemId];
  if (!item) throw new GameError('unknown_item', 'That item doesn\u2019t exist.', 404);
  if (!s.clinic.owned.includes(itemId)) throw new GameError('not_owned', 'Buy this item first.', 403);
  if (item.slot === 'theme') {
    s.clinic.equipped.theme = itemId;
  } else {
    const set = new Set(s.clinic.equipped.decorations);
    const wantOn = slot === 'on' ? true : slot === 'off' ? false : !set.has(itemId);
    if (wantOn) {
      if (!set.has(itemId) && set.size >= MAX_DECORATIONS_EQUIPPED) {
        throw new GameError('too_many', `You can place up to ${MAX_DECORATIONS_EQUIPPED} decorations.`, 409);
      }
      set.add(itemId);
    } else set.delete(itemId);
    s.clinic.equipped.decorations = [...set];
  }
  return { state: s, result: { equipped: s.clinic.equipped } };
}

export function upgradeTool(state, toolId, nowMs = Date.now()) {
  const s = migrateState(state);
  if (typeof toolId !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(toolId)) throw new GameError('unknown_tool', 'Unknown tool.', 404);
  const unlockAt = toolUnlockLevel(toolId);
  if (unlockAt == null) throw new GameError('unknown_tool', 'That tool can\u2019t be upgraded.', 404);
  if (s.level < unlockAt) throw new GameError('locked', 'Unlock this tool first.', 403);
  const current = s.tools.upgrades[toolId] || 0;
  if (current >= MAX_TOOL_UPGRADE) throw new GameError('maxed', 'This tool is fully upgraded.', 409);
  const next = TOOL_UPGRADE_LEVELS[current];
  if (s.coins < next.cost) throw new GameError('not_enough_coins', 'Not enough coins yet.', 402);
  s.coins -= next.cost;
  s.stats.coinsSpent += next.cost;
  s.tools.upgrades[toolId] = current + 1;
  const achievements = evaluateAchievements(s, nowMs);
  return { state: s, result: { toolId, level: current + 1, spent: next.cost, coins: s.coins, modifiers: toolModifiers(current + 1), achievements } };
}

// ---------------------------------------------------------------- daily and weekly

export function claimDaily(state, nowMs = Date.now()) {
  const s = migrateState(state);
  refreshPeriods(s, nowMs);
  const def = getDailyChallengeDef(nowMs);
  if (s.daily.claimed) throw new GameError('already_claimed', 'You already claimed today\u2019s challenge.', 409);
  if (readMetric(s.daily.counters, def.metric) < def.target) throw new GameError('not_done', 'Finish the challenge first.', 409);
  s.daily.claimed = true;
  s.coins += def.reward.coins;
  s.xp += def.reward.xp;
  s.level = levelForXp(s.xp);
  s.stats.coinsEarned += def.reward.coins;
  s.stats.dailyClaims += 1;
  const achievements = evaluateAchievements(s, nowMs);
  return { state: s, result: { challengeId: def.id, day: def.day, reward: def.reward, coins: s.coins, xp: s.xp, level: s.level, achievements } };
}

export function claimWeekly(state, nowMs = Date.now()) {
  const s = migrateState(state);
  refreshPeriods(s, nowMs);
  const ev = getWeeklyEventDef(nowMs);
  if (!ev) throw new GameError('event_over', 'No event is running this week.', 409);
  if (s.weekly.claimed) throw new GameError('already_claimed', 'You already claimed this week\u2019s event reward.', 409);
  if (readMetric(s.weekly.counters, ev.goal.metric) < ev.goal.target) throw new GameError('not_done', 'Finish the event goal first.', 409);
  s.weekly.claimed = true;
  s.coins += ev.reward.coins;
  s.xp += ev.reward.xp;
  s.level = levelForXp(s.xp);
  s.stats.coinsEarned += ev.reward.coins;
  s.stats.weeklyClaims += 1;
  const achievements = evaluateAchievements(s, nowMs);
  return { state: s, result: { eventId: ev.id, weekId: ev.weekId, reward: ev.reward, coins: s.coins, xp: s.xp, level: s.level, achievements } };
}

// ---------------------------------------------------------------- settings

/** Keeps settings small and plain: up to 40 keys, values are numbers, booleans, short strings or one level of those. */
export function sanitizeSettings(input) {
  const clean = (v, depth) => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : undefined;
    if (typeof v === 'string') return v.slice(0, 60);
    if (v && typeof v === 'object' && !Array.isArray(v) && depth < 2) {
      const o = {};
      for (const [k, val] of Object.entries(v).slice(0, 40)) {
        if (!/^[A-Za-z0-9_.-]{1,40}$/.test(k)) continue;
        const c = clean(val, depth + 1);
        if (c !== undefined) o[k] = c;
      }
      return o;
    }
    return undefined;
  };
  const out = clean(input, 0);
  if (!out || typeof out !== 'object') throw new GameError('bad_settings', 'Settings must be an object.');
  if (JSON.stringify(out).length > 4000) throw new GameError('bad_settings', 'Settings are too large.');
  return out;
}

export function updateSettings(state, settings) {
  const s = migrateState(state);
  s.settings = sanitizeSettings(settings);
  return { state: s, result: { settings: s.settings } };
}

// ---------------------------------------------------------------- guest import

// Caps for moving a guest (device-only) save into a brand-new account. Guest saves
// can be edited in the browser, so only a modest amount carries over.
export const GUEST_IMPORT_CAPS = { coins: 1500, xp: totalXpCap() };
function totalXpCap() {
  return 800; // level 6
}

export function importGuestState(accountState, guestRaw) {
  const guest = migrateState(guestRaw);
  const s = migrateState(accountState);
  s.coins = Math.min(guest.coins, GUEST_IMPORT_CAPS.coins);
  s.xp = Math.min(guest.xp, GUEST_IMPORT_CAPS.xp);
  s.level = levelForXp(s.xp);
  // customer clears carry over only along the campaign chain, so locks still make sense
  for (const c of CAMPAIGN_CUSTOMERS) {
    const g = guest.customers[c.id];
    if (!g?.completed || !isCustomerUnlocked(s, c)) break;
    s.customers[c.id] = {
      completed: Math.min(g.completed, 50),
      bestScore: Math.min(100, g.bestScore || 0),
      bestStars: Math.min(3, g.bestStars || 0),
      medal: ['bronze', 'silver', 'gold'].includes(g.medal) ? g.medal : 'bronze',
      firstClearAt: g.firstClearAt || Date.now(),
      lastAt: g.lastAt || Date.now(),
    };
  }
  s.settings = guest.settings ? sanitizeSettingsSafe(guest.settings) : {};
  return s;
}

function sanitizeSettingsSafe(v) {
  try {
    return sanitizeSettings(v);
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------- views for screens

export function dailyView(state, nowMs = Date.now()) {
  const s = migrateState(state);
  refreshPeriods(s, nowMs);
  const def = getDailyChallengeDef(nowMs);
  const progress = Math.min(def.target, readMetric(s.daily.counters, def.metric));
  return {
    id: def.id, day: def.day, title: def.title, desc: def.desc, target: def.target, progress,
    reward: def.reward, completed: progress >= def.target, claimed: Boolean(s.daily.claimed), endsAt: def.endsAt,
  };
}

export function weeklyView(state, nowMs = Date.now()) {
  const ev = getWeeklyEventDef(nowMs);
  if (!ev) return null;
  const s = migrateState(state);
  refreshPeriods(s, nowMs);
  const progress = Math.min(ev.goal.target, readMetric(s.weekly.counters, ev.goal.metric));
  const customer = ev.customerId ? getCustomer(ev.customerId) : null;
  return {
    id: ev.id, weekId: ev.weekId, title: ev.title, desc: ev.desc, customerId: ev.customerId,
    customerUnlocked: customer ? isCustomerUnlocked(s, customer, nowMs) : null,
    customerLevel: customer?.unlock?.level || null,
    coinMultiplier: ev.coinMultiplier, goal: ev.goal.text, target: ev.goal.target, progress,
    reward: ev.reward, completed: progress >= ev.goal.target, claimed: Boolean(s.weekly.claimed),
    startsAt: ev.startsAt, endsAt: ev.endsAt,
  };
}

export function achievementsView(state) {
  const s = migrateState(state);
  return ACHIEVEMENTS.map((a) => ({ id: a.id, name: a.name, desc: a.desc, coins: a.coins, unlocked: Boolean(s.achievements[a.id]), unlockedAt: s.achievements[a.id] || null }));
}

export function shopView(state) {
  const s = migrateState(state);
  return SHOP_ITEMS.map((i) => ({
    ...i,
    owned: s.clinic.owned.includes(i.id),
    equipped: i.slot === 'theme' ? s.clinic.equipped.theme === i.id : s.clinic.equipped.decorations.includes(i.id),
    locked: s.level < i.unlockLevel,
    affordable: s.coins >= i.price,
  }));
}

export function toolsView(state, tools = null) {
  const s = migrateState(state);
  const unlocked = new Set(unlockedToolIds(s, tools));
  const ids = new Set([...Object.keys(TOOL_UNLOCKS), ...(Array.isArray(tools) ? tools.map((t) => t.id) : [])]);
  return [...ids].map((id) => {
    const lvl = s.tools.upgrades[id] || 0;
    const next = TOOL_UPGRADE_LEVELS[lvl] || null;
    return {
      id, unlocked: unlocked.has(id), unlockLevel: TOOL_UNLOCKS[id] ?? tools?.find((t) => t.id === id)?.unlockLevel ?? 1,
      upgradeLevel: lvl, maxUpgrade: MAX_TOOL_UPGRADE, modifiers: toolModifiers(lvl),
      upgradable: id in TOOL_UNLOCKS, nextUpgrade: next ? { level: next.level, cost: next.cost, label: next.label } : null,
    };
  });
}

/** The profile object CORE's screens read (see CONTRACTS.md). */
export function profileView(state, { username = null, nowMs = Date.now(), tools = null, mode = 'guest' } = {}) {
  const s = migrateState(state);
  return {
    username,
    mode, // 'guest' (device only), 'online' (account), 'offline' (account, server unreachable)
    coins: s.coins,
    xp: s.xp,
    level: s.level,
    levelProgress: levelProgress(s.xp),
    unlockedTools: unlockedToolIds(s, tools),
    toolUpgrades: { ...s.tools.upgrades },
    outfitTrialUntil: s.ads?.outfitTrialUntil || 0,
    unlockedCustomers: unlockedCustomerIds(s, nowMs),
    customers: s.customers,
    owned: [...s.clinic.owned],
    equipped: { theme: s.clinic.equipped.theme, decorations: [...s.clinic.equipped.decorations] },
    achievements: Object.keys(s.achievements),
    stats: s.stats,
    history: s.history,
    best: Object.fromEntries(Object.entries(s.customers).map(([id, c]) => [id, c.bestStars || 0])),
    settings: s.settings && Object.keys(s.settings).length ? s.settings : null,
  };
}

export { normalizeStats };

// ---------------------------------------------------------------- rewarded ads
// Granted only after the ad provider reports the ad was watched to the end (the
// client calls this from that callback). The server adds a database guard so each
// reward is claimed once per period. Ad networks for web games give no proof of a
// view to the server, so these rewards are kept small.

export const AD_REWARDS = {
  doubleCoins: { label: 'Double the coins from your last treatment', period: 'treatment' },
  dailyBonus: { label: 'Bonus daily coins', coins: 40, period: 'day' },
  outfitTrial: { label: 'Try every holiday outfit for a day', period: 'day' },
  toolUpgrade: { label: 'A free tool upgrade', period: 'day' },
};

/** Returns { state, result, periodId }. kind: a key of AD_REWARDS. ref: toolId for toolUpgrade. */
export function claimAdReward(state, kind, ref, nowMs = Date.now()) {
  const s = migrateState(state);
  const def = AD_REWARDS[kind];
  if (!def) throw new GameError('unknown_reward', 'Unknown reward.', 404);
  const day = dayId(nowMs);
  let periodId = `${kind}:${day}`;
  const result = { kind, coins: 0 };
  if (kind === 'doubleCoins') {
    const last = s.history[0];
    if (!last || nowMs - last.at > 15 * 60 * 1000) throw new GameError('expired', 'Play a treatment first.', 409);
    if (last.doubled) throw new GameError('already_claimed', 'You already doubled these coins.', 409);
    const extra = Math.max(0, Math.min(500, Math.floor(last.coins || 0)));
    if (!extra) throw new GameError('nothing_to_double', 'There are no coins to double.', 409);
    last.doubled = true;
    s.coins += extra;
    s.stats.coinsEarned += extra;
    result.coins = extra;
    periodId = `doubleCoins:${last.at}`;
  } else if (kind === 'dailyBonus') {
    s.coins += def.coins;
    s.stats.coinsEarned += def.coins;
    result.coins = def.coins;
  } else if (kind === 'outfitTrial') {
    s.ads.outfitTrialUntil = nowMs + 24 * 60 * 60 * 1000;
    result.until = s.ads.outfitTrialUntil;
  } else if (kind === 'toolUpgrade') {
    if (typeof ref !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(ref)) throw new GameError('unknown_tool', 'Unknown tool.', 404);
    const unlockAt = toolUnlockLevel(ref);
    if (unlockAt == null) throw new GameError('unknown_tool', 'That tool can\u2019t be upgraded.', 404);
    if (s.level < unlockAt) throw new GameError('locked', 'Unlock this tool first.', 403);
    const current = s.tools.upgrades[ref] || 0;
    if (current >= MAX_TOOL_UPGRADE) throw new GameError('maxed', 'This tool is fully upgraded.', 409);
    s.tools.upgrades[ref] = current + 1;
    result.toolId = ref;
    result.level = current + 1;
  }
  result.balance = s.coins;
  return { state: s, result, periodId };
}
