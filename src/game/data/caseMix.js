// Random case mix for each round (CORE). Pure data and maths, no imports from
// React or Three.js. Every round gets a fresh, balanced mix of cases in random
// spots; the customer's difficulty sets how many there are and which kinds
// appear. The total always equals countTargets(customer), so the server's
// reward check (which counts the same way) stays in step.
//
// randomConditions(customer, seed) -> [{ type, area, count }]

import { countTargets, CASES_BY_DIFFICULTY } from './customers.js';

export { CASES_BY_DIFFICULTY };

// Where each kind of case likes to appear (weights per face area).
const AREA_WEIGHTS = {
  juicyPimple: { forehead: 3, chin: 3, leftCheek: 2, rightCheek: 2, nose: 0.4 },
  giantPimple: { forehead: 3, leftCheek: 2, rightCheek: 2 },
  bigCyst: { forehead: 3, leftCheek: 2.5, rightCheek: 2.5 },
  whitehead: { forehead: 3, chin: 3, leftCheek: 2, rightCheek: 2, nose: 0.6 },
  inflamedSpot: { forehead: 2, chin: 3, leftCheek: 2, rightCheek: 2 },
  deepBump: { leftCheek: 3, rightCheek: 3, chin: 2, forehead: 1 },
  milia: { leftCheek: 3, rightCheek: 3, forehead: 2 },
  ingrownHair: { chin: 4, leftCheek: 1.5, rightCheek: 1.5 },
  blackhead: { nose: 4, chin: 2, forehead: 1, leftCheek: 0.5, rightCheek: 0.5 },
  noseCongestion: { nose: 1 },
  packedNose: { nose: 1 },
  noseHair: { nose: 1 },
  browHair: { forehead: 1 },
  beardHair: { chin: 1 },
  cloggedPore: { chin: 2, leftCheek: 2, rightCheek: 2, forehead: 1, nose: 0.6 },
  congestedZone: { forehead: 2, leftCheek: 2, rightCheek: 2, chin: 1 },
  oilyPatch: { forehead: 3, nose: 1, chin: 1, leftCheek: 1, rightCheek: 1 },
  dryFlake: { leftCheek: 3, rightCheek: 3, forehead: 1, chin: 1 },
  makeupResidue: { forehead: 2, leftCheek: 2, rightCheek: 2, chin: 1 },
  dirtPatch: { forehead: 2, chin: 2, leftCheek: 1, rightCheek: 1 },
};

// How much room a case takes in an area, and how much room each area has.
const COST = { nose: 4.4, hairs: 0, big: 4.5, patch: 3, cluster: 2, bump: 1, spot: 0.6 };
const KIND = {
  packedNose: 'nose', noseHair: 'hairs', browHair: 'hairs', beardHair: 'patch', bigCyst: 'big', noseCongestion: 'cluster', cloggedPore: 'cluster', congestedZone: 'patch', oilyPatch: 'patch', dryFlake: 'patch',
  makeupResidue: 'patch', dirtPatch: 'patch', blackhead: 'spot', milia: 'spot',
};
const ROOM = { forehead: 11, nose: 4.4, leftCheek: 9, rightCheek: 9, chin: 5 };
const PATCHES = ['oilyPatch', 'dryFlake', 'makeupResidue', 'dirtPatch'];

function mulberry32(a) {
  return function rng() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(rng, entries) {
  const total = entries.reduce((a, [, w]) => a + Math.max(0, w), 0);
  if (total <= 0) return null;
  let x = rng() * total;
  for (const [k, w] of entries) {
    x -= Math.max(0, w);
    if (x <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

/** Which kinds of case a round needs: mostly pimples and blackheads, with a few others for variety. */
function caseList(difficulty, total, rng, flavour) {
  const d = Math.max(1, Math.min(5, Math.round(difficulty) || 1));
  const list = [];
  const add = (t, n = 1) => { for (let i = 0; i < n; i++) list.push(t); };
  // the satisfying core of every round
  add('juicyPimple', 4);
  add('blackhead', 3);
  add('whitehead', 2);
  add('noseCongestion', 1);
  // one or more others, a different one each time; harder kinds come in as the levels go up
  const others = ['cloggedPore', 'inflamedSpot', 'congestedZone', PATCHES[Math.floor(rng() * PATCHES.length)]];
  if (d >= 2) others.push('deepBump', 'ingrownHair');
  if (d >= 3) others.push('milia', 'milia');
  for (let n = Math.min(d, 4); n > 0; n--) add(others.splice(Math.floor(rng() * others.length), 1)[0]);
  // fill up to the total, leaning on easy, juicy cases and the customer's own conditions
  const pool = {
    juicyPimple: 4, whitehead: 2, blackhead: 4, cloggedPore: 0.8, inflamedSpot: 0.5,
    deepBump: d >= 2 ? 1 + d * 0.3 : 0, ingrownHair: d >= 2 ? 0.8 : 0, milia: d >= 3 ? 1 : 0,
  };
  for (const t of flavour) if (pool[t] !== undefined) pool[t] += 2;
  while (list.length < total) add(pickWeighted(rng, Object.entries(pool)));
  // too many for this round (a low total): drop the extras from the end
  while (list.length > total) list.pop();
  return list;
}

/**
 * A fresh random mix for one round. The same seed always gives the same mix.
 * `customer.customCases` keeps the customer's own conditions (Freeplay setups).
 */
export function randomConditions(customer, seed = Date.now()) {
  if (!customer || customer.customCases) return customer?.conditions || [];
  const rng = mulberry32((seed >>> 0) ^ 0x51ed27);
  const total = Math.min(24, countTargets(customer));
  const flavour = (customer.conditions || []).map((c) => c.type);
  const types = caseList(customer.difficulty || 1, total, rng, flavour);
  return assignAreas(types, rng);
}

/** Gives each case an area that suits it and still has room. */
function assignAreas(types, rng) {
  const room = { ...ROOM };
  const counts = {};
  for (const type of types) {
    const kind = KIND[type] || 'bump';
    const cost = COST[kind];
    const weights = AREA_WEIGHTS[type] || { forehead: 1, chin: 1, leftCheek: 1, rightCheek: 1 };
    let area = pickWeighted(rng, Object.entries(weights).map(([a, w]) => [a, room[a] >= cost ? w * (0.5 + room[a] / ROOM[a]) : 0]));
    if (!area) area = pickWeighted(rng, Object.entries(weights)) || 'forehead';
    room[area] -= cost;
    const key = `${type}|${area}`;
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts).map(([k, count]) => {
    const [type, area] = k.split('|');
    return { type, area, count };
  });
}

/* ---------- Freeplay: the player chooses how many of each kind ---------- */

/** The most cases the skin shader can show at once (the same number as MAX_BLEMISHES in SkinOverlay.js). */
export const FREEPLAY_MAX = 24;

/** Kinds in the order the list shows them, with the most that fit on a face and how often a random mix picks them. */
export const FREEPLAY_KINDS = [
  { type: 'packedNose', label: 'Packed nose', max: 1, weight: 1.5 },
  { type: 'bigCyst', label: 'Big cysts', max: 3, weight: 0.9 },
  { type: 'noseHair', label: 'Nose hair', max: 1, weight: 0.7 },
  { type: 'browHair', label: 'Unibrow', max: 1, weight: 0.7 },
  { type: 'beardHair', label: 'Beard hairs', max: 1, weight: 0.5 },
  { type: 'juicyPimple', label: 'Pimples', max: 12, weight: 5 },
  { type: 'blackhead', label: 'Blackheads', max: 12, weight: 4 },
  { type: 'whitehead', label: 'Whiteheads', max: 12, weight: 4 },
  { type: 'deepBump', label: 'Deep bumps', max: 8, weight: 2 },
  { type: 'inflamedSpot', label: 'Angry spots', max: 8, weight: 1.5 },
  { type: 'ingrownHair', label: 'Ingrown hairs', max: 8, weight: 1.5 },
  { type: 'milia', label: 'Milia', max: 12, weight: 1.5 },
  { type: 'cloggedPore', label: 'Clogged pores', max: 4, weight: 1.5 },
  { type: 'noseCongestion', label: 'Blackhead clusters', max: 2, weight: 1 },
  { type: 'congestedZone', label: 'Congested skin', max: 2, weight: 0.8 },
  { type: 'oilyPatch', label: 'Oily patches', max: 2, weight: 0.5 },
  { type: 'dryFlake', label: 'Dry flakes', max: 2, weight: 0.5 },
  { type: 'makeupResidue', label: 'Leftover makeup', max: 2, weight: 0.4 },
  { type: 'dirtPatch', label: 'Grime', max: 2, weight: 0.4 },
];

/** A random { type: count } with `total` cases. */
export function randomCounts(total, seed = newRoundSeed()) {
  const rng = mulberry32(seed);
  const counts = {};
  for (let i = 0; i < Math.min(total, FREEPLAY_MAX); i++) {
    const type = pickWeighted(rng, FREEPLAY_KINDS.map((k) => [k.type, (counts[k.type] || 0) < k.max ? k.weight : 0]));
    counts[type] = (counts[type] || 0) + 1;
  }
  return counts;
}

/** One area that suits this kind of case (Live rounds add spots one by one). */
export function randomAreaFor(type) {
  return pickWeighted(Math.random, Object.entries(AREA_WEIGHTS[type] || { forehead: 1, chin: 1, leftCheek: 1, rightCheek: 1 }));
}

/** Turns { type: count } into conditions, spread over the face. */
export function spreadCounts(counts, seed = newRoundSeed()) {
  const types = []; // in this order, so a packed nose gets the nose to itself
  for (const { type } of FREEPLAY_KINDS) for (let i = 0; i < (counts[type] || 0); i++) types.push(type);
  return assignAreas(types, mulberry32(seed));
}

/** A new seed for each round. */
export function newRoundSeed() {
  return (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0;
}
