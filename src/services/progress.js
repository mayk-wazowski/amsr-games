// Saving progress. Three modes, picked automatically:
//   guest   - no account: everything is saved on this device.
//   online  - signed in and the server answers: the server works out every reward
//             and this file mirrors what it says.
//   offline - signed in but the server can't be reached: play continues on a local
//             copy; finished treatments wait in a queue and are sent (and checked by
//             the server) when the connection is back.
//
// CORE uses: loadProfile, saveTreatmentResult, startTreatment, getShopItems, purchase,
// equip, upgradeTool, getDailyChallenge, claimDaily, getWeeklyEvent, claimEvent,
// getAchievements, getHistory, getLeaderboard, getTools, saveSettings, resetProgress,
// subscribe, getMode, syncNow.
import { api, isOfflineError, serverNow, ApiError } from './api.js';
import { getSession, onAuthChange, currentUser } from './auth.js';
import { readJson, writeJson, KEYS, newClientRef } from './storage.js';
import {
  createInitialState, migrateState, applyTreatment, checkCanStart, purchase as purchaseRule, equip as equipRule,
  upgradeTool as upgradeRule, claimDaily as claimDailyRule, claimWeekly as claimWeeklyRule, updateSettings, claimAdReward as claimAdRewardRule,
  profileView, dailyView, weeklyView, achievementsView, shopView, toolsView, GameError,
} from '../game/progression/index.js';

// TREATMENT's tool list, when it exists (Vite resolves this at build time).
// (Outside Vite, e.g. in Node tests, import.meta.glob doesn't exist and TOOLS stays null.)
let toolMods = {};
try {
  toolMods = import.meta.glob('../game/data/tools.js', { eager: true });
} catch {
  toolMods = {};
}
const TOOLS = Object.values(toolMods)[0]?.TOOLS || null;

let mode = 'guest';
let username = null;
let state = null; // what the screens show
let loaded = false;
let lastSync = null; // { saved, rejected, at }
const active = new Map(); // customerId -> { ref, id, local, startedAt, mode }
const listeners = new Set();

// ---------------------------------------------------------------- helpers

const now = () => serverNow();
const view = () => ({ ...profileView(state, { username, nowMs: now(), tools: TOOLS, mode }), pendingResults: queue().length, lastSync });

function notify() {
  const v = view();
  for (const fn of listeners) {
    try {
      fn(v);
    } catch (e) {
      console.error(e);
    }
  }
}

const queue = () => (username ? readJson(KEYS.queue(username), []) : []);
const setQueue = (q) => username && writeJson(KEYS.queue(username), q);
const QUEUE_MAX = 200; // weeks of offline play; the server takes 12 a day and nothing older than 7 days

/** The server didn't judge the result, it just couldn't take it now. Keep it and try again later. */
const TRY_LATER = new Set(['offline_cap', 'busy', 'rate_limited', 'error']);
const serverTrouble = (e) => isOfflineError(e) || (e instanceof ApiError && (e.status >= 500 || e.status === 429 || e.status === 401 || e.code === 'busy'));

/** One finished treatment as the server's offline route wants it. Its id stays the same however often it is sent. */
function queueItem(entry, customerId, m, body) {
  const finishedAt = now(); // the server's clock, so a wrong clock on the device doesn't matter
  const played = entry ? Date.now() - entry.startedAt : (Number(body.timeMs) || 60000) + 2000;
  return {
    clientRef: entry?.ref || newClientRef(),
    ...(entry && !entry.local ? { treatmentId: entry.id } : {}),
    customerId,
    mode: m,
    startedAt: finishedAt - Math.max(1000, played),
    finishedAt,
    ...body,
  };
}

function persistLocal() {
  if (mode === 'guest') writeJson(KEYS.guest, state);
  else if (username) {
    const prev = readJson(KEYS.cache(username), {});
    writeJson(KEYS.cache(username), { ...prev, localState: state, savedAt: Date.now() });
  }
}

function adoptServer(payload) {
  if (!payload?.state) return;
  state = migrateState(payload.state);
  mode = 'online';
  if (username) writeJson(KEYS.cache(username), { serverState: state, localState: state, pendingSettings: false, savedAt: Date.now() });
}

function goOffline() {
  if (mode === 'guest') return;
  mode = 'offline';
  const cache = username ? readJson(KEYS.cache(username), {}) : {};
  if (!state) state = migrateState(cache.localState || cache.serverState || createInitialState());
}

function rethrowGame(e) {
  if (e instanceof GameError) throw new ApiError(e.status || 400, e.code, e.message);
  throw e;
}

// keep in step with sign in / sign out
onAuthChange(({ user, payload }) => {
  active.clear();
  if (user) {
    username = user.username;
    if (payload?.state) adoptServer(payload);
    else {
      mode = user.offline ? 'offline' : 'online';
      goOffline();
    }
    loaded = true;
    notify();
    flushQueue().catch(() => {});
  } else {
    username = null;
    mode = 'guest';
    state = migrateState(readJson(KEYS.guest) || createInitialState());
    loaded = true;
    notify();
  }
});

// ---------------------------------------------------------------- loading

/**
 * Loads the save for whoever is playing and returns the profile:
 * { username, mode, coins, xp, level, levelProgress, unlockedTools, toolUpgrades,
 *   unlockedCustomers, customers, owned, equipped:{theme, decorations}, achievements,
 *   stats, history, best, settings, pendingResults }
 */
export async function loadProfile({ refresh = false } = {}) {
  if (loaded && !refresh) return view();
  const user = await getSession({ refresh });
  if (!user) {
    mode = 'guest';
    username = null;
    state = migrateState(readJson(KEYS.guest) || createInitialState());
  } else {
    username = user.username;
    if (user.offline) {
      mode = 'offline';
      state = null;
      goOffline();
    } else {
      try {
        adoptServer(await api.get('/profile'));
        await flushQueue();
      } catch (e) {
        if (!isOfflineError(e) && !(e.status >= 500)) {
          if (e instanceof ApiError && e.status === 401) return loadProfile({ refresh: true });
          throw e;
        }
        state = null;
        mode = 'offline';
        goOffline();
      }
    }
  }
  loaded = true;
  notify();
  return view();
}

export const getMode = () => mode;
export const getProfile = () => (loaded ? view() : null);

/** subscribe(fn) -> unsubscribe. fn(profile) runs after every change. */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const onProfileChange = subscribe;

async function ensureLoaded() {
  if (!loaded) await loadProfile();
}

// ---------------------------------------------------------------- treatments

/**
 * Call when a treatment begins (after the intro). Online this asks the server for
 * a treatment id, which is how the server knows real time passed. Throws if the
 * customer is locked. Returns { treatmentId, startedAt, local }.
 */
export async function startTreatment(customerId, gameMode = 'campaign') {
  await ensureLoaded();
  const m = gameMode === 'daily' ? 'campaign' : gameMode;
  try {
    checkCanStart(state, customerId, m, now());
  } catch (e) {
    rethrowGame(e);
  }
  let entry;
  if (mode === 'online' && m !== 'sandbox') {
    try {
      const r = await api.post('/treatments/start', { customerId, mode: m });
      entry = { ref: newClientRef(), id: r.treatmentId, local: false, startedAt: Date.now(), mode: m };
    } catch (e) {
      if (!isOfflineError(e)) throw e;
      goOffline();
      notify();
    }
  }
  if (!entry) {
    const ref = newClientRef();
    entry = { ref, id: ref, local: true, startedAt: Date.now(), mode: m };
  }
  active.set(customerId, entry);
  return { treatmentId: entry.id, startedAt: entry.startedAt, local: entry.local };
}

function statsBody(input) {
  const s = { ...(input.stats || {}) };
  const pick = (k, alt) => input[k] ?? s[k] ?? (alt ? input[alt] ?? s[alt] : undefined);
  return {
    completed: pick('completed', 'blemishesDone'),
    total: pick('total', 'blemishesTotal'),
    mistakes: pick('mistakes'),
    accuracy: pick('accuracy'),
    timeMs: pick('timeMs', 'durationMs'),
    stages: input.stages || s.stages,
    stagesDone: input.stagesDone || s.stagesDone || input.stagesCompleted || s.stagesCompleted,
    blemishTypesDone: input.blemishTypesDone || s.blemishTypesDone,
  };
}

function localApply(input) {
  try {
    const out = applyTreatment(state, input, now());
    return out;
  } catch (e) {
    return rethrowGame(e);
  }
}

/**
 * Saves a finished treatment and returns the result for the results screen:
 * { coins, xp, level, stars, score, medal, cleared, parts, objectives, breakdown,
 *   achievements, leveledUp, newTools, newCustomers, totals, daily, event, pending, profile }
 * coins / xp are what this treatment earned. pending = waiting to be sent to the server.
 *
 * input: { customerId, mode?: 'campaign'|'free'|'sandbox'|'event', sandbox?: bool, treatmentId?,
 *          stats: { completed, total, mistakes, accuracy, timeMs }, stagesDone?: ['prep','clean','finish'],
 *          blemishTypesDone?: { blackhead: 3, ... } }
 */
export async function saveTreatmentResult(input = {}) {
  await ensureLoaded();
  const customerId = input.customerId;
  const entry = active.get(customerId);
  const m = input.sandbox ? 'sandbox' : input.mode === 'daily' ? 'campaign' : input.mode || entry?.mode || 'campaign';
  const body = statsBody(input);
  const full = { customerId, mode: m, ...body, stats: body };

  // sandbox: score it, pay nothing, save nothing
  if (m === 'sandbox') {
    const { result } = localApply(full);
    active.delete(customerId);
    return { ...result, pending: false, profile: view() };
  }

  if (mode === 'online') {
    const tid = input.treatmentId || (entry && !entry.local ? entry.id : null);
    try {
      let res;
      if (tid) {
        try {
          res = await api.post(`/treatments/${encodeURIComponent(tid)}/finish`, body);
        } catch (e) {
          if (!(e instanceof ApiError) || !['expired', 'unknown_treatment', 'already_finished'].includes(e.code)) throw e;
          res = null; // server lost track of it, or an earlier try did arrive: the offline way sorts out which
        }
      }
      if (!res) {
        const item = queueItem(entry, customerId, m, body);
        const out = await api.post('/treatments/offline', { results: [item] });
        const o = out.outcomes[0];
        if (o.status === 'rejected' && TRY_LATER.has(o.reason)) return keepForLater(item, full);
        adoptServer(out);
        active.delete(customerId);
        notify();
        if (o.status === 'duplicate') return { ...localScore(full), pending: false, profile: view() }; // paid before: just show the score
        if (o.status !== 'saved') throw new ApiError(422, o.reason, o.message || 'That result couldn\u2019t be saved.');
        return { ...o.result, pending: false, profile: view() };
      }
      adoptServer(res);
      active.delete(customerId);
      notify();
      return { ...res.result, pending: false, profile: view() };
    } catch (e) {
      // the result is worth keeping whenever the server never looked at it
      if (!serverTrouble(e)) throw e;
      goOffline();
    }
  }

  // guest or offline: apply here
  if (mode === 'offline') return keepForLater(queueItem(entry, customerId, m, body), full);
  const { state: next, result } = localApply(full);
  state = next;
  persistLocal();
  active.delete(customerId);
  notify();
  return { ...result, pending: false, profile: view() };
}

/** The score a result earns, without paying it. */
function localScore(full) {
  const { result } = localApply(full);
  return { ...result, coins: 0, xp: 0 };
}

/** Shows the result now and puts it in line for the server. */
function keepForLater(item, full) {
  const { state: next, result } = localApply(full);
  const q = queue().filter((x) => x.clientRef !== item.clientRef);
  if (q.length >= QUEUE_MAX) throw new ApiError(507, 'queue_full', 'Too many results are waiting for the server. Connect to the internet to save them first.');
  setQueue([...q, item]);
  state = next;
  persistLocal();
  active.delete(full.customerId);
  notify();
  return { ...result, pending: true, profile: view() };
}

/**
 * Sends treatments played offline. The server re-checks each one and may refuse some (too fast or
 * too old); its answer replaces the local copy. Results over the daily offline limit stay in line
 * for the next day. Returns { saved, rejected } plus waiting when some stayed.
 */
let flushing = null;
export function flushQueue() {
  flushing ||= sendQueue().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function sendQueue() {
  if (mode === 'guest' || !username) return { saved: 0, rejected: 0 };
  const who = username;
  const q = queue();
  const cache = readJson(KEYS.cache(username), {});
  if (!q.length && !cache.pendingSettings) return { saved: 0, rejected: 0 };
  let saved = 0;
  let rejected = 0;
  let waiting = 0;
  try {
    for (let i = 0; i < q.length && !waiting; i += 25) {
      const out = await api.post('/treatments/offline', { results: q.slice(i, i + 25) });
      if (username !== who) return { saved, rejected }; // signed out meanwhile
      const settled = new Set();
      for (const o of out.outcomes) {
        if (o.status === 'rejected' && TRY_LATER.has(o.reason)) {
          waiting++;
          continue;
        }
        settled.add(o.clientRef);
        if (o.status === 'saved') saved++;
        else if (o.status === 'rejected') rejected++;
      }
      // take out only what was answered: a result may have been added while this was on its way
      setQueue(queue().filter((x) => !settled.has(x.clientRef)));
      adoptServer(out);
    }
    if (cache.pendingSettings && cache.localState?.settings) {
      adoptServer(await api.put('/settings', { settings: cache.localState.settings }));
    }
    if (q.length) lastSync = { saved, rejected, at: Date.now() };
    notify();
  } catch (e) {
    if (!serverTrouble(e)) throw e;
    goOffline();
    notify();
  }
  return waiting ? { saved, rejected, waiting: queue().length } : { saved, rejected };
}

/** Tries to reconnect (if offline) and send waiting results. Returns { saved, rejected, offline? }. */
export async function syncNow() {
  if (mode === 'offline') {
    const user = await getSession({ refresh: true });
    if (!user || user.offline) return { saved: 0, rejected: 0, offline: true };
    mode = 'online';
    const res = await flushQueue();
    if (mode === 'online' && !res.saved && !res.rejected) {
      try {
        adoptServer(await api.get('/profile'));
      } catch (e) {
        if (!isOfflineError(e)) throw e;
        goOffline();
      }
      notify();
    }
    return res;
  }
  return flushQueue();
}

// ---------------------------------------------------------------- shop, tools, claims

async function act(path, body, rule) {
  await ensureLoaded();
  if (mode === 'online') {
    try {
      const res = await api.post(path, body);
      adoptServer(res);
      notify();
      return { ...res.result, profile: view() };
    } catch (e) {
      if (!isOfflineError(e)) throw e;
      goOffline();
      notify();
    }
  }
  if (mode === 'offline') {
    throw new ApiError(503, 'offline', 'You\u2019re offline. Shop, upgrades and rewards come back when you reconnect.');
  }
  let out;
  try {
    out = rule(state);
  } catch (e) {
    rethrowGame(e);
  }
  state = out.state;
  persistLocal();
  notify();
  return { ...out.result, profile: view() };
}

/** Clinic shop items with owned / equipped / locked / affordable flags. */
export async function getShopItems() {
  await ensureLoaded();
  return shopView(state);
}
export const purchase = (itemId) => act('/shop/purchase', { itemId }, (s) => purchaseRule(s, itemId, now()));
/** Themes replace the current theme; decorations toggle. slot: 'on' | 'off' to force. */
export const equip = (itemId, slot) =>
  act('/shop/equip', slot === 'on' || slot === 'off' ? { itemId, slot } : { itemId }, (s) => equipRule(s, itemId, slot === 'on' || slot === 'off' ? slot : null));
export const upgradeTool = (toolId) => act('/tools/upgrade', { toolId }, (s) => upgradeRule(s, toolId, now()));
export const claimDaily = () => act('/daily/claim', {}, (s) => claimDailyRule(s, now()));
export const claimEvent = () => act('/event/claim', {}, (s) => claimWeeklyRule(s, now()));

/**
 * Rewarded ads. Call only from the ad provider's "ad watched" callback.
 * kind: 'doubleCoins' | 'dailyBonus' | 'outfitTrial' | 'toolUpgrade' (ref = toolId).
 * Offline play keeps a local record so each reward is still claimed once per period.
 */
export const claimAdReward = (kind, ref) =>
  act('/ads/reward', ref ? { kind, ref } : { kind }, (s) => {
    const out = claimAdRewardRule(s, kind, ref, now());
    const claimed = new Set(s.adClaims || []);
    if (claimed.has(out.periodId)) throw new ApiError(409, 'already_claimed', 'You already claimed this reward.');
    out.state.adClaims = [...claimed, out.periodId].slice(-60);
    return out;
  });

/** Today's challenge: { id, title, desc, target, progress, reward:{coins,xp}, completed, claimed, endsAt } */
export async function getDailyChallenge() {
  await ensureLoaded();
  return dailyView(state, now());
}
/** This week's event, or null on a quiet week. */
export async function getWeeklyEvent() {
  await ensureLoaded();
  return weeklyView(state, now());
}
export async function getAchievements() {
  await ensureLoaded();
  return achievementsView(state);
}
export async function getHistory() {
  await ensureLoaded();
  return state.history;
}
/** Tools with unlock level, upgrade level, next upgrade cost and gameplay modifiers {speed, forgiveness}. */
export async function getTools() {
  await ensureLoaded();
  return toolsView(state, TOOLS);
}

/** { period, entries:[{rank, username, level, points, me}], me } or null when not online. */
export async function getLeaderboard(period = 'weekly') {
  await ensureLoaded();
  if (mode !== 'online') return null;
  try {
    return await api.get(`/leaderboard?period=${period === 'all' ? 'all' : 'weekly'}`);
  } catch (e) {
    if (isOfflineError(e)) return null;
    throw e;
  }
}

// ---------------------------------------------------------------- settings and reset

export async function saveSettings(settings) {
  await ensureLoaded();
  let out;
  try {
    out = updateSettings(state, settings);
  } catch (e) {
    rethrowGame(e);
  }
  state = out.state;
  if (mode === 'online') {
    try {
      adoptServer(await api.put('/settings', { settings: out.state.settings }));
      notify();
      return state.settings;
    } catch (e) {
      if (!isOfflineError(e)) throw e;
      goOffline();
    }
  }
  persistLocal();
  if (mode === 'offline' && username) writeJson(KEYS.cache(username), { ...readJson(KEYS.cache(username), {}), pendingSettings: true });
  notify();
  return state.settings;
}
export async function getSettings() {
  await ensureLoaded();
  return state.settings;
}

/** Starts a fresh guest save. Accounts can't be reset from the game (delete the account instead). */
export async function resetProgress() {
  await ensureLoaded();
  if (mode !== 'guest') throw new ApiError(403, 'account', 'Account progress can\u2019t be reset here. Log out to play as a guest.');
  state = createInitialState();
  persistLocal();
  notify();
  return view();
}

export { currentUser };

// A page that the browser kept (Back), or another tab, can hold an older save in memory. It reads the newer one
// before it adds anything, so coins earned in another game in between are not lost.
const fromStore = () => {
  if (!loaded || mode !== 'guest') return;
  state = migrateState(readJson(KEYS.guest) || createInitialState());
  notify();
};
globalThis.window?.addEventListener?.('pageshow', (e) => e.persisted && fromStore());
globalThis.window?.addEventListener?.('storage', (e) => e.key === KEYS.guest && fromStore());
