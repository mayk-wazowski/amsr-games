// What can be inside an ear, and the random pair of ears each visit gets.
import { rng } from './noise.js';

export const KINDS = {
  sticky: { id: 'sticky', name: 'Sticky honey wax', drops: 3, sectors: 7, suction: true, pullSpeed: 1, tip: 'Soft and stretchy. Tweezers or suction both work.' },
  flaky: { id: 'flaky', name: 'Dry flaky wax', drops: 4, sectors: 8, suction: true, pullSpeed: 1.15, tip: 'Dry and crumbly. A few more drops help.' },
  rock: { id: 'rock', name: 'Rock-hard plug', drops: 6, sectors: 10, suction: false, pullSpeed: 0.75, tip: 'Too hard for suction. Soften it well, then use the tweezers.' },
};

export const SURPRISES = {
  pearl: { id: 'pearl', name: 'a lost pearl bead' },
  ladybug: { id: 'ladybug', name: 'a sleepy ladybug' },
  star: { id: 'star', name: 'a tiny gold star' },
  brick: { id: 'brick', name: 'a tiny toy brick' },
  cotton: { id: 'cotton', name: 'an old cotton bud tip' },
};

const pick = (r, list) => list[Math.floor(r() * list.length)];

/** Left and right ear for one visit: always two different kinds, about half the visits hide a surprise. */
export function makeVisit(seed = (Math.random() * 0xffffffff) >>> 0) {
  const r = rng(seed);
  const first = pick(r, Object.keys(KINDS));
  const second = pick(r, Object.keys(KINDS).filter((k) => k !== first));
  const surpriseEar = r() < 0.6 ? (r() < 0.5 ? 0 : 1) : -1;
  const surprise = pick(r, Object.keys(SURPRISES));
  return [first, second].map((kind, i) => ({
    side: i === 0 ? 'left' : 'right',
    kind,
    surprise: i === surpriseEar ? surprise : null,
    seed: Math.floor(r() * 1e9),
    lengthMm: Math.round(9 + r() * 12),
  }));
}

export const TOOLS = [
  { id: 'drops', name: 'Drops', icon: 'drop', how: 'Tap the wax to drip on softening drops' },
  { id: 'pick', name: 'Pick', icon: 'pick', how: 'Rub around the edge of the wax to loosen it' },
  { id: 'tweezers', name: 'Tweezers', icon: 'tweezers', how: 'Hold the wax and drag down, slowly' },
  { id: 'suction', name: 'Suction', icon: 'suction', how: 'Press and hold on wax' },
  { id: 'rinse', name: 'Rinse', icon: 'rinse', how: 'Hold and sweep the water over the walls' },
  { id: 'swab', name: 'Dry', icon: 'swab', how: 'Wipe the wet walls until they are dry' },
];

export const STAGES = ['drops', 'loosen', 'pull', 'crumbs', 'rinse', 'dry'];
export const STAGE_INFO = {
  drops: { label: 'Soften', tool: 'drops', hint: 'Tap the wax to drip on softening drops' },
  loosen: { label: 'Loosen', tool: 'pick', hint: 'Rub all around the edge of the wax' },
  pull: { label: 'Pull it out', tool: 'tweezers', hint: 'Hold the wax and drag down, slowly' },
  crumbs: { label: 'Crumbs', tool: 'pick', hint: 'Touch each leftover crumb' },
  rinse: { label: 'Rinse', tool: 'rinse', hint: 'Hold and sweep the water over the walls' },
  dry: { label: 'Dry', tool: 'swab', hint: 'Wipe the walls until the shine is gone' },
};
