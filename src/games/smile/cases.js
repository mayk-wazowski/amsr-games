// What can be on the teeth, and the random mouth each visit gets.
import { rng } from '../ear/noise.js';

/** clusters: groups of tartar. hard: how much rubbing a piece takes. stain: how strong the film on the teeth is. */
export const KINDS = {
  crusty: { id: 'crusty', name: 'Crusty yellow tartar', chunk: 'Crusty yellow tartar', clusters: 11, pieces: [3, 5], hard: 1, big: 1, stain: 0.9, tip: 'Dry and crunchy. Rub each piece until it cracks off.' },
  coffee: { id: 'coffee', name: 'Coffee stains', chunk: 'Coffee-brown tartar', clusters: 7, pieces: [2, 4], hard: 1.2, big: 0.8, stain: 1, tip: 'Less tartar, but the brown stains need a good polish.' },
  plaque: { id: 'plaque', name: 'Soft fuzzy plaque', chunk: 'Fuzzy plaque lump', clusters: 13, pieces: [3, 5], hard: 0.55, big: 0.9, stain: 0.95, tip: 'Soft and creamy. It comes off with a light touch.' },
  boulder: { id: 'boulder', name: 'Giant stuck chunk', chunk: 'Giant tartar chunk', clusters: 6, pieces: [2, 4], hard: 1.3, big: 1.7, stain: 0.85, tip: 'One huge piece on the lower teeth. Free its edges first.' },
  candy: { id: 'candy', name: 'Pink candy crust', chunk: 'Pink candy crust', clusters: 10, pieces: [2, 5], hard: 0.9, big: 1.1, stain: 0.7, tip: 'Glassy old sugar. It snaps off in shiny pieces.' },
  honey: { id: 'honey', name: 'Golden honey crystals', chunk: 'Golden honey crystal', clusters: 9, pieces: [3, 5], hard: 0.8, big: 1.2, stain: 0.75, tip: 'Dried honey, hard as glass. Listen to it crackle.' },
  stone: { id: 'stone', name: 'Old grey stone', chunk: 'Grey stone tartar', clusters: 8, pieces: [3, 4], hard: 1.5, big: 1.4, stain: 0.8, tip: 'Years old and very hard. Watch the cracks spread.' },
};

export const SURPRISES = {
  gold: { id: 'gold', icon: '🦷', name: 'a shiny gold tooth' },
  popcorn: { id: 'popcorn', icon: '🍿', name: 'an old popcorn shell' },
  gem: { id: 'gem', icon: '💎', name: 'a tiny lost gem' },
  sprout: { id: 'sprout', icon: '🌱', name: 'a little green sprout' },
  pearl: { id: 'pearl', icon: '🦪', name: 'a smooth pearl' },
  star: { id: 'star', icon: '⭐', name: 'a tiny gold star' },
  duck: { id: 'duck', icon: '🐥', name: 'a teeny rubber duck' },
  ring: { id: 'ring', icon: '💍', name: 'somebody’s lost ring' },
  heart: { id: 'heart', icon: '❤️', name: 'a red candy heart' },
};

const pick = (r, list) => list[Math.floor(r() * list.length)];

/** Something to find in the big piece. Mostly one the player doesn't have yet. */
export function pickSurprise(r, found = [], skip = []) {
  const all = Object.keys(SURPRISES).filter((k) => !skip.includes(k));
  const fresh = all.filter((k) => !found.includes(k));
  return pick(r, fresh.length && r() < 0.7 ? fresh : all);
}

/** Freeplay: patches of tartar the player can put on the teeth, and how many fit at once. */
export const FREE_MAX = 20;
export const FREE_KINDS = Object.values(KINDS).map((k) => ({ type: k.id, label: k.name, max: k.id === 'boulder' ? 6 : 12 }));

export function randomCounts(n) {
  const out = {};
  for (let left = Math.max(1, n); left > 0; left--) {
    const open = FREE_KINDS.filter((k) => (out[k.type] || 0) < k.max);
    const { type } = pick(Math.random, open);
    out[type] = (out[type] || 0) + 1;
  }
  return out;
}

/** Freeplay's mouth: the player's own patches. The kind they picked most is on the big piece. */
export function makeFreeplay(counts, found) {
  const kind = Object.keys(counts).reduce((a, k) => ((counts[k] || 0) > (counts[a] || 0) ? k : a));
  const def = makeVisit(undefined, null, found);
  return { ...def, kind, free: true, counts, lengthMm: Math.round((9 + Math.random() * 6) * KINDS[kind].big) };
}

/** One mouth. About three visits in four hide a surprise. */
export function makeVisit(seed = (Math.random() * 0xffffffff) >>> 0, lastKind = null, found = []) {
  const r = rng(seed);
  const kind = pick(r, Object.keys(KINDS).filter((k) => k !== lastKind));
  return {
    kind,
    surprise: r() < 0.75 ? pickSurprise(r, found) : null,
    seed: Math.floor(r() * 1e9),
    lengthMm: Math.round((9 + r() * 6) * KINDS[kind].big),
  };
}

export const TOOLS = [
  { id: 'scaler', name: 'Scraper', icon: 'scaler', how: 'Rub back and forth on the tartar' },
  { id: 'tweezers', name: 'Tweezers', icon: 'tweezers', how: 'Hold a food bit and drag it out' },
  { id: 'polish', name: 'Polish', icon: 'polish', how: 'Hold and sweep the brush over the teeth' },
  { id: 'rinse', name: 'Rinse', icon: 'rinse', how: 'Hold and sweep the water over the foam' },
  { id: 'suction', name: 'Suction', icon: 'suction', how: 'Press and hold on the water' },
];

export const STAGES = ['scrape', 'food', 'polish', 'rinse', 'suction'];
export const STAGE_INFO = {
  scrape: { label: 'Scrape', tool: 'scaler', hint: 'Rub back and forth on the tartar' },
  food: { label: 'Pick', tool: 'tweezers', hint: 'Hold a food bit and drag it out' },
  polish: { label: 'Polish', tool: 'polish', hint: 'Hold and sweep over the teeth' },
  rinse: { label: 'Rinse', tool: 'rinse', hint: 'Hold and wash the foam away' },
  suction: { label: 'Suction', tool: 'suction', hint: 'Press and hold on the water' },
};
