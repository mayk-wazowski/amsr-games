// Daily challenges and weekly events, picked from the date alone so every player
// gets the same one. Online, the date comes from the server clock (/api/time),
// so changing the device clock does nothing. Each reward can be claimed once.

import { CONDITION_TYPES } from '../data/customers.js';

const DAY_MS = 86400000;

export function dayId(nowMs) {
  return new Date(nowMs).toISOString().slice(0, 10); // UTC YYYY-MM-DD
}

export function dayEndsAt(nowMs) {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + DAY_MS;
}

/** ISO week id like "2026-W52" (UTC) plus its start and end. */
export function weekInfo(nowMs) {
  const d = new Date(nowMs);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const start = dayStart - dow * DAY_MS;
  const thursday = new Date(start + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const jan4 = Date.UTC(year, 0, 4);
  const jan4dow = (new Date(jan4).getUTCDay() + 6) % 7;
  const week1Start = jan4 - jan4dow * DAY_MS;
  const week = Math.round((start - week1Start) / (7 * DAY_MS)) + 1;
  return { weekId: `${year}-W${String(week).padStart(2, '0')}`, week, year, startsAt: start, endsAt: start + 7 * DAY_MS };
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TYPE_LABELS = {
  blackhead: 'blackheads',
  whitehead: 'whiteheads',
  cloggedPore: 'clogged pores',
  oilyPatch: 'oily patches',
  dryFlake: 'dry patches',
  ingrownHair: 'ingrown hairs',
  milia: 'milia bumps',
  makeupResidue: 'makeup smudges',
};

// metric names match the counters kept in state.daily.counters
const DAILY_POOL = [
  { key: 'treatments-2', metric: 'treatments', target: 2, title: 'Busy Day', desc: 'Finish 2 treatments.', reward: { coins: 60, xp: 30 } },
  { key: 'treatments-3', metric: 'treatments', target: 3, title: 'Full Schedule', desc: 'Finish 3 treatments.', reward: { coins: 90, xp: 45 } },
  { key: 'stars-1', metric: 'threeStars', target: 1, title: 'Shine Bright', desc: 'Earn 3 stars on any customer.', reward: { coins: 80, xp: 40 } },
  { key: 'stars-2', metric: 'threeStars', target: 2, title: 'Star Streak', desc: 'Earn 3 stars twice.', reward: { coins: 120, xp: 60 } },
  { key: 'flawless-1', metric: 'flawless', target: 1, title: 'Steady Hands', desc: 'Finish a treatment with no mistakes.', reward: { coins: 90, xp: 45 } },
  { key: 'blemishes-15', metric: 'blemishes', target: 15, title: 'Pore Patrol', desc: 'Clear 15 blemishes.', reward: { coins: 70, xp: 35 } },
  { key: 'blemishes-30', metric: 'blemishes', target: 30, title: 'Deep Clean', desc: 'Clear 30 blemishes.', reward: { coins: 110, xp: 55 } },
  { key: 'underPar-2', metric: 'underPar', target: 2, title: 'On the Clock', desc: 'Finish 2 treatments within par time.', reward: { coins: 90, xp: 45 } },
  ...['blackhead', 'whitehead', 'cloggedPore', 'dryFlake'].map((t) => ({
    key: `type-${t}`,
    metric: `type:${t}`,
    target: 8,
    title: `Spotlight: ${TYPE_LABELS[t]}`,
    desc: `Clear 8 ${TYPE_LABELS[t]}.`,
    reward: { coins: 80, xp: 40 },
  })),
];

export function getDailyChallengeDef(nowMs) {
  const day = dayId(nowMs);
  const def = DAILY_POOL[hash(`daily:${day}`) % DAILY_POOL.length];
  return { ...def, id: `${day}:${def.key}`, day, endsAt: dayEndsAt(nowMs) };
}

// ---------------------------------------------------------------- weekly events
// A null entry is a quiet week: the game must work with no event running.
export const WEEKLY_EVENTS = [
  {
    key: 'stream-marathon',
    title: 'Stream Marathon Week',
    desc: 'Blaze is visiting after a 48-hour charity stream. Coins are boosted for every treatment.',
    customerId: 'blaze',
    coinMultiplier: 1.25,
    goal: { metric: 'eventThreeStars', target: 1, text: 'Earn 3 stars on Blaze.' },
    reward: { coins: 200, xp: 100 },
  },
  {
    key: 'premiere-night',
    title: 'Premiere Night',
    desc: 'Celeste has a red-carpet premiere. Make her luminous.',
    customerId: 'celeste',
    coinMultiplier: 1.25,
    goal: { metric: 'eventTreatments', target: 2, text: 'Treat Celeste twice.' },
    reward: { coins: 220, xp: 110 },
  },
  {
    key: 'glow-week',
    title: 'Glow Week',
    desc: 'Every treatment pays 50% more coins this week.',
    customerId: null,
    coinMultiplier: 1.5,
    goal: { metric: 'treatments', target: 8, text: 'Finish 8 treatments.' },
    reward: { coins: 180, xp: 90 },
  },
  null,
  {
    key: 'steady-hands',
    title: 'Steady Hands Week',
    desc: 'Precision pays: flawless treatments count toward a big bonus.',
    customerId: null,
    coinMultiplier: 1.1,
    goal: { metric: 'flawless', target: 3, text: 'Finish 3 treatments with no mistakes.' },
    reward: { coins: 250, xp: 120 },
  },
];

export function getWeeklyEventDef(nowMs) {
  const info = weekInfo(nowMs);
  const ev = WEEKLY_EVENTS[info.week % WEEKLY_EVENTS.length];
  if (!ev) return null;
  return { ...ev, id: `${info.weekId}:${ev.key}`, weekId: info.weekId, startsAt: info.startsAt, endsAt: info.endsAt };
}

/** Reads a counter for a metric like "treatments" or "type:blackhead". */
export function readMetric(counters = {}, metric) {
  if (metric.startsWith('type:')) return counters.byType?.[metric.slice(5)] || 0;
  return counters[metric] || 0;
}

export { CONDITION_TYPES };
