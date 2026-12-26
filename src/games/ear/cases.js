// What can be inside an ear, and the random pair of ears each visit gets.
import { rng } from './noise.js';

export const KINDS = {
  sticky: { id: 'sticky', name: 'Sticky honey wax', drops: 3, sectors: 7, suction: true, pullSpeed: 1, tip: 'Soft and stretchy. Tweezers or suction both work.' },
  flaky: { id: 'flaky', name: 'Dry flaky wax', drops: 4, sectors: 8, suction: true, pullSpeed: 1.15, tip: 'Dry and crumbly. A few more drops help.' },
  rock: { id: 'rock', name: 'Rock-hard plug', drops: 6, sectors: 10, suction: false, pullSpeed: 0.75, tip: 'Too hard for suction. Soften it well, then use the tweezers.' },
  layered: { id: 'layered', name: 'Layered old wax', drops: 5, sectors: 9, suction: false, pullSpeed: 0.85, tip: 'Years of it, layer on layer. Peel it out with the tweezers.' },
  peel: { id: 'peel', name: 'One long peel', drops: 3, sectors: 8, suction: false, pullSpeed: 0.6, tip: 'It comes out in one long piece. Pull slowly and enjoy it.' },
  gum: { id: 'gum', name: 'Bubblegum wax', drops: 3, sectors: 7, suction: true, pullSpeed: 0.9, rare: true, tip: 'How did that get in there? Soft, pink and very stretchy.' },
};

export const SURPRISES = {
  pearl: { id: 'pearl', name: 'a lost pearl bead' },
  ladybug: { id: 'ladybug', name: 'a sleepy ladybug' },
  star: { id: 'star', name: 'a tiny gold star' },
  brick: { id: 'brick', name: 'a tiny toy brick' },
  cotton: { id: 'cotton', name: 'an old cotton bud tip' },
  ring: { id: 'ring', name: 'a lost ring' },
  heart: { id: 'heart', name: 'a little red heart' },
  duck: { id: 'duck', name: 'a tiny rubber duck' },
};

const pick = (r, list) => list[Math.floor(r() * list.length)];

/** Left and right ear for one visit: always two different kinds, about half the visits hide a surprise. */
export function makeVisit(seed = (Math.random() * 0xffffffff) >>> 0) {
  const r = rng(seed);
  const common = Object.keys(KINDS).filter((k) => !KINDS[k].rare);
  const first = pick(r, common);
  const second = r() < 0.12 ? 'gum' : pick(r, common.filter((k) => k !== first));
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

/** One more ear for Freeplay. want: a wax kind, or 'any'. */
export function makeEar(side, want = 'any', seed = (Math.random() * 0xffffffff) >>> 0) {
  const r = rng(seed);
  const kind = KINDS[want] ? want : pick(r, Object.keys(KINDS));
  return { side, kind, surprise: r() < 0.3 ? pick(r, Object.keys(SURPRISES)) : null, seed: Math.floor(r() * 1e9), lengthMm: Math.round(9 + r() * 12) };
}

export const TOOLS = [
  { id: 'drops', name: 'Drops', icon: 'drop', how: 'Tap the wax to drip on softening drops' },
  { id: 'pick', name: 'Pick', icon: 'pick', how: 'Loosen the edge of the wax, or scrape the walls' },
  { id: 'tweezers', name: 'Tweezers', icon: 'tweezers', how: 'Hold the wax and drag down, slowly' },
  { id: 'suction', name: 'Suction', icon: 'suction', how: 'Press and hold on wax' },
  { id: 'rinse', name: 'Rinse', icon: 'rinse', how: 'Hold and sweep the water over the walls' },
  { id: 'swab', name: 'Dry', icon: 'swab', how: 'Wipe the wet walls until they are dry' },
  { id: 'brush', name: 'Brush', icon: 'brush', how: 'Glide the soft brush around, slowly' },
];

export const STAGES = ['drops', 'loosen', 'pull', 'crumbs', 'rinse', 'dry', 'fluff'];
/** The six tools on screen: once the wax is out, the soft brush takes the place of the drops. */
export const trayFor = (stage) => TOOLS.filter((t) => t.id !== (STAGES.indexOf(stage) > STAGES.indexOf('pull') || stage === 'done' ? 'drops' : 'brush'));
export const STAGE_INFO = {
  drops: { label: 'Soften', tool: 'drops', hint: 'Tap the wax to drip on softening drops' },
  loosen: { label: 'Loosen', tool: 'pick', hint: 'Rub all around the edge of the wax' },
  pull: { label: 'Pull it out', tool: 'tweezers', hint: 'Hold the wax and drag down, slowly' },
  crumbs: { label: 'Scrape', tool: 'pick', hint: 'Pick up the crumbs, then scrape the walls' },
  rinse: { label: 'Rinse', tool: 'rinse', hint: 'Hold and sweep the water over the walls' },
  dry: { label: 'Dry', tool: 'swab', hint: 'Wipe the walls until the shine is gone' },
  fluff: { label: 'Brush', tool: 'brush', hint: 'Glide the soft brush around, slowly' },
};
