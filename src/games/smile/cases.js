// What can be on the teeth, and the random mouth each visit gets.
import { rng } from '../ear/noise.js';

/** clusters: groups of tartar. hard: how much rubbing a piece takes. stain: how strong the film on the teeth is. */
export const KINDS = {
  crusty: { id: 'crusty', name: 'Crusty yellow tartar', chunk: 'Crusty yellow tartar', clusters: 11, pieces: [3, 5], hard: 1, big: 1, stain: 0.9, tip: 'Dry and crunchy. Rub each piece until it cracks off.' },
  coffee: { id: 'coffee', name: 'Coffee stains', chunk: 'Coffee-brown tartar', clusters: 7, pieces: [2, 4], hard: 1.2, big: 0.8, stain: 1, tip: 'Less tartar, but the brown stains need a good polish.' },
  plaque: { id: 'plaque', name: 'Soft fuzzy plaque', chunk: 'Fuzzy plaque lump', clusters: 13, pieces: [3, 5], hard: 0.55, big: 0.9, stain: 0.95, tip: 'Soft and creamy. It comes off with a light touch.' },
  boulder: { id: 'boulder', name: 'Giant stuck chunk', chunk: 'Giant tartar chunk', clusters: 6, pieces: [2, 4], hard: 1.3, big: 1.7, stain: 0.85, tip: 'One huge piece on the lower teeth. Free its edges first.' },
};

export const SURPRISES = {
  gold: { id: 'gold', name: 'a shiny gold tooth' },
  popcorn: { id: 'popcorn', name: 'an old popcorn shell' },
  gem: { id: 'gem', name: 'a tiny lost gem' },
  sprout: { id: 'sprout', name: 'a little green sprout' },
};

const pick = (r, list) => list[Math.floor(r() * list.length)];

/** One mouth. About two visits in three hide a surprise. */
export function makeVisit(seed = (Math.random() * 0xffffffff) >>> 0, lastKind = null) {
  const r = rng(seed);
  const kind = pick(r, Object.keys(KINDS).filter((k) => k !== lastKind));
  return {
    kind,
    surprise: r() < 0.66 ? pick(r, Object.keys(SURPRISES)) : null,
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
  polish: { label: 'Polish', tool: 'polish', hint: 'Hold and sweep the brush over the teeth' },
  rinse: { label: 'Rinse', tool: 'rinse', hint: 'Sweep the water until the foam is gone' },
  suction: { label: 'Suction', tool: 'suction', hint: 'Press and hold on the water' },
};
