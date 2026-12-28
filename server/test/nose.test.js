// The nose cases of Freeplay: the plug sliders, and hairs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLUG_DEFAULTS, PLUG_SLIDERS, cleanPlugs, plugShape, plugWord, sameAsUsual, warmed } from '../../src/game/data/plugs.js';
import { BLEMISH_TYPES } from '../../src/game/data/blemishTypes.js';
import { FREEPLAY_KINDS, FREEPLAY_MAX, randomConditions, randomCounts, spreadCounts } from '../../src/game/data/caseMix.js';
import { TOOL_BY_ID } from '../../src/game/data/tools.js';
import { SOUNDS } from '../../src/game/audio/sounds.js';

test('plug sliders in the middle are exactly the usual packed nose', () => {
  const p = plugShape(null);
  assert.deepEqual([p.count, p.len, p.wide, p.hold, p.pace, p.tone, p.soft, p.hard], [1, 1, 1, 0, 1, 0.5, 0, 0]);
  assert.deepEqual(plugShape(PLUG_DEFAULTS), p);
  assert.ok(sameAsUsual(PLUG_DEFAULTS));
});

test('each plug slider does its own thing, all the way up', () => {
  const at = (id, v) => plugShape({ [id]: v });
  const rises = (id, key) => [0, 0.25, 0.5, 0.75, 1].reduce((last, v) => { const now = at(id, v)[key]; assert.ok(now > last, `${id} ${v}`); return now; }, -1);
  rises('amount', 'count');
  rises('length', 'len');
  rises('color', 'tone');
  assert.ok(at('hardness', 1).hold > at('hardness', 0.75).hold && at('hardness', 0.75).hold > 0);
  assert.equal(at('hardness', 0.2).hold, 0, 'a soft one never has to be worked loose');
  assert.ok(at('hardness', 0).pace > 1 && at('hardness', 1).pace < 1);
  assert.ok(warmed(1, true) < warmed(1, false), 'a warm towel helps');
  for (const s of PLUG_SLIDERS) assert.equal(new Set([0, 0.25, 0.5, 0.75, 1].map((v) => plugWord(s, v))).size, 5);
});

test('plug sliders saved badly on the device never break a round', () => {
  for (const bad of [undefined, null, 5, 'x', {}, { amount: 'many', length: NaN, hardness: null, color: Infinity }]) assert.deepEqual(cleanPlugs(bad), PLUG_DEFAULTS);
  assert.deepEqual(cleanPlugs({ amount: 9, length: -3, hardness: 0.3, color: 1, extra: 1 }), { amount: 1, length: 0, hardness: 0.3, color: 1 });
});

test('plug sliders are kept on the device, and Reset puts them back', async (t) => {
  const box = new Map();
  globalThis.window = { localStorage: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) } };
  t.after(() => delete globalThis.window);
  const { plugStore, setPlugs, resetPlugs } = await import('../../src/app/plugs.js');
  setPlugs({ hardness: 0.9 });
  assert.equal(plugStore.getState().hardness, 0.9);
  assert.equal(JSON.parse(box.get('poreperfect.plugs.v1')).hardness, 0.9);
  resetPlugs();
  assert.ok(sameAsUsual(plugStore.getState()));
});

test('hard and soft plugs have their own sounds', () => {
  for (const id of ['plug_tug', 'plug_snap', 'plug_soft']) assert.ok(SOUNDS[id]?.files.length >= 10, id);
});

const HAIRS = { noseHair: 'nose', browHair: 'forehead', beardHair: 'chin' };

test('nose hair, unibrow and beard hairs can each be picked in Freeplay, once', () => {
  for (const [type, area] of Object.entries(HAIRS)) {
    const kind = FREEPLAY_KINDS.find((k) => k.type === type);
    assert.equal(kind?.max, 1, type);
    assert.equal(BLEMISH_TYPES[type].interaction, 'pluck');
    assert.deepEqual(BLEMISH_TYPES[type].tools, type === 'noseHair' ? ['tweezers'] : ['tweezers', 'strip']); // a strip rips brows and beards out
    assert.ok(TOOL_BY_ID.tweezers.targets.includes(type));
    assert.deepEqual(spreadCounts({ [type]: 1 }, 5), [{ type, area, count: 1 }]);
  }
  // all of them beside a packed nose and a full face of pimples
  const all = spreadCounts({ packedNose: 1, noseHair: 1, browHair: 1, beardHair: 1, juicyPimple: 12, whitehead: 8 }, 9);
  assert.equal(all.reduce((n, c) => n + c.count, 0), FREEPLAY_MAX);
});

test('hairs never get into the customers\' rounds, and a random Freeplay mix has at most one of each', () => {
  for (let seed = 1; seed <= 60; seed++) {
    for (const c of randomConditions({ id: 'x', difficulty: 1 + (seed % 5), conditions: [{ type: 'whitehead', count: 12, area: 'nose' }] }, seed)) assert.ok(!HAIRS[c.type], c.type);
    const mix = randomCounts(24, seed);
    for (const type of Object.keys(HAIRS)) assert.ok((mix[type] || 0) <= 1);
    assert.equal(Object.values(mix).reduce((a, n) => a + n, 0), 24);
  }
});

test('a big cyst is a Freeplay case with a tool for each of its three steps', () => {
  const kind = FREEPLAY_KINDS.find((k) => k.type === 'bigCyst');
  assert.ok(kind.max >= 1);
  assert.deepEqual(BLEMISH_TYPES.bigCyst.tools, ['lancet', 'swabs', 'tweezers']);
  for (const id of BLEMISH_TYPES.bigCyst.tools) assert.ok(TOOL_BY_ID[id].targets.includes('bigCyst'), id);
  assert.equal(spreadCounts({ bigCyst: 3 }, 4).reduce((n, c) => n + c.count, 0), 3);
  for (let seed = 1; seed <= 40; seed++) assert.ok(!randomConditions({ id: 'x', difficulty: 5, conditions: [{ type: 'whitehead', count: 12, area: 'nose' }] }, seed).some((c) => c.type === 'bigCyst'));
  for (const id of ['cyst_cut', 'cyst_open', 'sac_slide', 'sac_out']) assert.ok(SOUNDS[id]?.files.length >= 6, id);
});

test('hair sounds are there', () => {
  for (const id of ['hair_tug', 'hair_pluck']) assert.ok(SOUNDS[id]?.files.length >= 10, id);
});

test('the spatula works on pores and the cold cotton closes them', async () => {
  for (const type of ['packedNose', 'blackhead', 'cloggedPore']) {
    assert.ok(BLEMISH_TYPES[type].tools.includes('spatula'), type);
    assert.notEqual(BLEMISH_TYPES[type].tools[0], 'spatula', 'Auto and the Live round keep their usual tool');
    assert.ok(TOOL_BY_ID.spatula.targets.includes(type));
  }
  assert.equal(TOOL_BY_ID.cotton.stage, 'clean');
  for (const id of ['blade_touch', 'scoop_pop', 'cold_dab', 'pore_close', 'skin_snap', 'scrape_bit', 'ice_tick']) assert.ok(SOUNDS[id]?.files.length >= 6, id);
  for (const id of ['scrape_loop', 'cold_loop']) assert.ok(SOUNDS[id]?.files.length === 1, id);
  const { readFile } = await import('node:fs/promises');
  for (const id of ['spatula', 'cotton']) assert.ok((await readFile(new URL(`../../public/assets/icons/tool_${id}.png`, import.meta.url))).length > 2000);
});

test('the picture to keep tells the pores, the longest one and the hairs', async () => {
  const { cardFacts, drawResultCard } = await import('../../src/game/resultCard.js');
  assert.deepEqual(cardFacts({ pores: 1311, longest: 5.93, hairs: 1, stats: { completed: 9 } }).map((f) => `${f.value} ${f.label}`), ['1,311 pores cleared', '5.9 mm the longest one', '1 hair plucked', '9 spots treated']);
  assert.deepEqual(cardFacts({ stats: { completed: 1 } }), [{ value: '1', label: 'spot treated' }]);
  for (const odd of [null, {}, { pores: NaN, longest: 'x', hairs: -3 }]) assert.deepEqual(cardFacts(odd), []);
  // it can be drawn with pictures missing, wide and tall, and every word stays on it
  for (const tall of [false, true]) {
    const words = [];
    const ctx = new Proxy({ measureText: (t) => ({ width: String(t).length * 20 }), createRadialGradient: () => ({ addColorStop() {} }), fillText: (t, x, y) => words.push([t, x, y]) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
    const cv = drawResultCard({ before: null, after: null, result: { pores: 320, longest: 4.2, hairs: 26, completed: 12 }, name: 'A very long name for one card indeed', stars: 3, tall }, (width, height) => ({ width, height, getContext: () => ctx }));
    for (const word of ['Pore Perfect', 'Before', 'After', '320', '4.2 mm', '26', '12']) assert.ok(words.some(([t]) => t === word), word);
    for (const [t, x, y] of words) assert.ok(x > 0 && x < cv.width && y > 0 && y < cv.height, t);
  }
});
