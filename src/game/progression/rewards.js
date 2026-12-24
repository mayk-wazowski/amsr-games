// Treatment scoring and rewards. Pure functions shared by the browser and the server,
// so a result is scored the same way offline and online.
//
// SCORE (0..100), easy to explain on the results screen:
//   Completion  50 pts  targets cleared / targets total
//   Accuracy    25 pts  good actions / (good actions + mistakes)
//   Time        15 pts  full points within par time, sliding to 40% at 3x par (sandbox: full)
//   Care steps  10 pts  warm towel prep, cleaning, finishing (3.33 each)
//
// STARS (only when every target is cleared): 1 star always, 2 at 75+, 3 at 90+.
// MEDALS per customer: bronze = cleared, silver = 3 stars, gold = 3 stars + no mistakes + within par.
//
// COINS = base x (0.5 + 0.5 x score/100) + star bonus (2:+10, 3:+25) + 5 per objective met
//         + first-clear bonus the first time; replays pay half (plus +15 per new best star).
// XP    = base x (0.6 + 0.4 x score/100); replays pay half.
// Not finished: a small consolation (10% coins, 25% XP, scaled by completion), never a penalty.
// Sandbox pays nothing and never spends campaign coins.

import { countTargets } from '../data/customers.js';

export const STAR_THRESHOLDS = { two: 75, three: 90 };
export const STAR_COIN_BONUS = [0, 0, 10, 25];
export const OBJECTIVE_COIN_BONUS = 5;
export const REPLAY_FACTOR = 0.5;
export const NEW_BEST_STAR_BONUS = 15;
export const STAGES = ['prep', 'clean', 'finish'];

/** Steps in one full visit of the other games: seven per ear in both ears, five for the mouth. */
export const VISIT_STEPS = { ear: 14, smile: 5 };
/** What "everything done" means for this customer in this mode. */
export const targetsFor = (customer, mode) => VISIT_STEPS[mode] || countTargets(customer);

const clamp01 = (n) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const int = (n, d = 0) => (Number.isFinite(Number(n)) ? Math.floor(Number(n)) : d);

/**
 * Accepts the shapes the game may send and returns one clean stats object.
 * Inputs (any of): {stats:{completed,total,mistakes,accuracy,timeMs}}, flat fields,
 * stages as {prep:true,...}, stagesDone:['prep',...] or stagesCompleted:[...].
 */
export function normalizeStats(input = {}, customer = null, mode = 'campaign') {
  const s = { ...(input.stats || {}), ...input };
  const total = customer ? targetsFor(customer, mode) : Math.max(0, int(s.total ?? s.blemishesTotal));
  const completed = Math.max(0, Math.min(total, int(s.completed ?? s.blemishesDone)));
  const mistakes = Math.max(0, Math.min(999, int(s.mistakes)));
  const timeMs = Math.max(0, Math.min(6 * 3600 * 1000, int(s.timeMs ?? s.durationMs)));
  let accuracy = s.accuracy == null ? null : Number(s.accuracy);
  if (accuracy != null && accuracy > 1) accuracy /= 100;
  const stagesIn = s.stages || {};
  const stagesList = Array.isArray(s.stagesDone) ? s.stagesDone : Array.isArray(s.stagesCompleted) ? s.stagesCompleted : [];
  const stages = {};
  for (const st of STAGES) stages[st] = Boolean(stagesIn[st] || stagesList.includes(st));
  const byType = {};
  if (s.blemishTypesDone && typeof s.blemishTypesDone === 'object') {
    for (const [k, v] of Object.entries(s.blemishTypesDone)) {
      if (typeof k === 'string' && k.length <= 40) byType[k] = Math.max(0, Math.min(999, int(v)));
    }
  }
  return { total, completed, mistakes, timeMs, accuracy, stages, byType };
}

export function computeScore(customer, stats, { sandbox = false } = {}) {
  const completion = stats.total > 0 ? stats.completed / stats.total : 0;
  const accuracy =
    stats.accuracy != null && Number.isFinite(stats.accuracy)
      ? clamp01(stats.accuracy)
      : stats.completed + stats.mistakes > 0
        ? stats.completed / (stats.completed + stats.mistakes)
        : 0;
  const parMs = (customer?.parTimeSec || 180) * 1000;
  let timeFactor = 1;
  if (!sandbox && stats.timeMs > parMs) {
    const over = Math.min(1, (stats.timeMs - parMs) / (2 * parMs));
    timeFactor = 1 - 0.6 * over;
  }
  const stagesDone = STAGES.filter((s) => stats.stages[s]).length;
  const parts = {
    completion: Math.round(50 * clamp01(completion)),
    accuracy: Math.round(25 * clamp01(accuracy)),
    time: Math.round(15 * timeFactor),
    care: Math.round((10 * stagesDone) / STAGES.length),
  };
  const score = Math.max(0, Math.min(100, parts.completion + parts.accuracy + parts.time + parts.care));
  const cleared = stats.total > 0 && stats.completed >= stats.total;
  const stars = !cleared ? 0 : score >= STAR_THRESHOLDS.three ? 3 : score >= STAR_THRESHOLDS.two ? 2 : 1;
  const underPar = stats.timeMs > 0 && stats.timeMs <= parMs;
  const medal = !cleared ? null : stars === 3 && stats.mistakes === 0 && underPar ? 'gold' : stars === 3 ? 'silver' : 'bronze';
  return { score, stars, medal, cleared, parts, accuracy: clamp01(accuracy), underPar };
}

export function evaluateObjectives(customer, stats, scored) {
  return (customer?.objectives || []).map((o) => {
    let met = false;
    switch (o.kind) {
      case 'clearAll':
        met = scored.cleared;
        break;
      case 'stage':
        met = Boolean(stats.stages[o.target]);
        break;
      case 'allStages':
        met = STAGES.every((s) => stats.stages[s]);
        break;
      case 'maxMistakes':
        met = scored.cleared && stats.mistakes <= (o.target ?? 0);
        break;
      case 'minAccuracy':
        met = scored.cleared && scored.accuracy >= (o.target ?? 0);
        break;
      case 'underPar':
        met = scored.cleared && scored.underPar;
        break;
      default:
        met = false;
    }
    return { id: o.id, text: o.text, met };
  });
}

/**
 * Full result for one treatment. `history` = what the player had for this customer before:
 * { completed: number of earlier clears, bestStars }. `coinMultiplier` comes from events.
 */
export function computeTreatmentRewards(customer, rawStats, { mode = 'campaign', history = {}, coinMultiplier = 1 } = {}) {
  const sandbox = mode === 'sandbox';
  const stats = normalizeStats(rawStats, customer);
  const scored = computeScore(customer, stats, { sandbox });
  const objectives = evaluateObjectives(customer, stats, scored);
  const base = customer?.rewards || { coins: 50, xp: 30, firstClearCoins: 0 };
  const isReplay = (history.completed || 0) > 0;
  const breakdown = [];
  let coins = 0;
  let xp = 0;

  if (sandbox) {
    breakdown.push({ label: 'Freeplay (no rewards)', coins: 0, xp: 0 });
  } else if (!scored.cleared) {
    const c = stats.total ? stats.completed / stats.total : 0;
    coins = Math.round(base.coins * 0.1 * c);
    xp = Math.round(base.xp * 0.25 * c);
    breakdown.push({ label: 'Practice reward', coins, xp });
  } else {
    const treatCoins = Math.round(base.coins * (0.5 + (0.5 * scored.score) / 100));
    const treatXp = Math.round(base.xp * (0.6 + (0.4 * scored.score) / 100));
    breakdown.push({ label: 'Treatment', coins: treatCoins, xp: treatXp });
    const starCoins = STAR_COIN_BONUS[scored.stars] || 0;
    if (starCoins) breakdown.push({ label: `${scored.stars}-star bonus`, coins: starCoins, xp: 0 });
    const metCount = objectives.filter((o) => o.met).length;
    if (metCount) breakdown.push({ label: `Objectives met (${metCount})`, coins: metCount * OBJECTIVE_COIN_BONUS, xp: 0 });
    coins = breakdown.reduce((a, b) => a + b.coins, 0);
    xp = treatXp;
    if (isReplay) {
      const before = coins;
      coins = Math.round(coins * REPLAY_FACTOR);
      xp = Math.round(xp * REPLAY_FACTOR);
      breakdown.push({ label: 'Repeat visit (half rewards)', coins: coins - before, xp: xp - treatXp });
      const newStars = Math.max(0, scored.stars - (history.bestStars || 0));
      if (newStars) {
        breakdown.push({ label: 'New best stars', coins: newStars * NEW_BEST_STAR_BONUS, xp: 0 });
        coins += newStars * NEW_BEST_STAR_BONUS;
      }
    } else if (base.firstClearCoins) {
      breakdown.push({ label: 'First visit bonus', coins: base.firstClearCoins, xp: 0 });
      coins += base.firstClearCoins;
    }
  }
  if (!sandbox && coinMultiplier !== 1 && coins > 0) {
    const extra = Math.round(coins * (coinMultiplier - 1));
    breakdown.push({ label: 'Event bonus', coins: extra, xp: 0 });
    coins += extra;
  }
  return { ...scored, stats, objectives, coins: Math.max(0, coins), xp: Math.max(0, xp), breakdown, isReplay, mode };
}

const VISIT_LABEL = { ear: 'Ear cleaning', smile: 'Teeth cleaning' };

/**
 * Ear Perfect and Smile Perfect: 60 points for a full clean, up to 25 for being gentle, 15 for the care steps.
 * Nothing is timed. About the same pay as an easy Pore Perfect customer.
 */
export function computeVisitRewards(customer, rawStats, mode) {
  const stats = normalizeStats(rawStats, customer, mode);
  const completion = stats.total > 0 ? stats.completed / stats.total : 0;
  const cleared = completion >= 1;
  const gentle = clamp01(1 - stats.mistakes / 8);
  const care = STAGES.filter((st) => stats.stages[st]).length / STAGES.length;
  const parts = { completion: Math.round(60 * completion), accuracy: Math.round(25 * gentle), time: 0, care: Math.round(15 * care) };
  const score = parts.completion + parts.accuracy + parts.care;
  const stars = !cleared ? 0 : score >= STAR_THRESHOLDS.three ? 3 : score >= STAR_THRESHOLDS.two ? 2 : 1;
  const base = Math.round(40 * completion * (0.5 + score / 200));
  const bonus = STAR_COIN_BONUS[stars] || 0;
  const xp = Math.round(30 * completion * (0.6 + score / 250));
  const breakdown = [{ label: VISIT_LABEL[mode], coins: base, xp }];
  if (bonus) breakdown.push({ label: `${stars}-star bonus`, coins: bonus, xp: 0 });
  return { score, stars, medal: null, cleared, parts, accuracy: gentle, underPar: false, stats, objectives: [], coins: base + bonus, xp, breakdown, isReplay: false, mode };
}
