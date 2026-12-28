// The cases the game brings by itself in a Live round: hairs, big cysts and other plugs on the nose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTRAS, EXTRA_KINDS, Extras, NOSE_STYLES, cleanExtras } from '../../src/live/extras.js';
import { GIFT_LEVELS, LIVE_RULES, spotFor } from '../../src/live/liveQueue.js';
import { getBlemishType } from '../../src/game/data/blemishTypes.js';
import { cleanPlugs } from '../../src/game/data/plugs.js';

const run = (x, seconds, state) => {
  const out = [];
  for (let t = 0; t < seconds * 1000; t += 450) {
    const type = x.step(450, state(t));
    if (type) { out.push(type); x.done(type, true); }
  }
  return out;
};

test('every kind takes its turn, one at a time', () => {
  const got = run(new Extras(), 200, () => ({ onFace: [], waiting: 0, room: 10 }));
  assert.deepEqual(got.slice(0, 5), ['noseHair', 'browHair', 'beardHair', 'bigCyst', 'noseHair']);
  for (const type of got) assert.ok(getBlemishType(type) && spotFor({ type })[0].area, type);
});

test('viewers go first: nothing comes while many wait, on a full face, or with two of them there', () => {
  assert.equal(run(new Extras(), 600, () => ({ onFace: [], waiting: 9, room: 10 })).length, 0);
  assert.equal(run(new Extras(), 600, () => ({ onFace: [], waiting: 0, room: 1 })).length, 0);
  assert.equal(run(new Extras(), 600, () => ({ onFace: ['noseHair', 'bigCyst'], waiting: 0, room: 9 })).length, 0);
  // never a second one of a kind that is still there
  assert.ok(!run(new Extras(), 600, () => ({ onFace: ['browHair'], waiting: 0, room: 9 })).includes('browHair'));
});

test('switched off means off, and the saved choice is made safe', () => {
  const x = new Extras();
  x.choice = cleanExtras({ noseHair: false, browHair: false, beardHair: false, bigCyst: false, nose: 'usual' });
  assert.equal(run(x, 600, () => ({ onFace: [], waiting: 0, room: 10 })).length, 0);
  assert.equal(x.nosePlugs(), null);
  assert.deepEqual(cleanExtras(null), EXTRAS);
  assert.deepEqual(cleanExtras({ noseHair: 'yes', nose: 'gold', more: 1 }), EXTRAS);
  assert.deepEqual(cleanExtras({ bigCyst: false }, { ...EXTRAS, noseHair: false }), { ...EXTRAS, noseHair: false, bigCyst: false });
});

test('the nose changes its plugs each time it fills up, and stays the same until it does', () => {
  const x = new Extras();
  const seen = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(x.nosePlugs(), x.nosePlugs());
    seen.push(x.nosePlugs());
    x.noseDone();
  }
  assert.equal(new Set(seen).size, 4);
  for (const n of NOSE_STYLES) if (n.plugs) assert.deepEqual(cleanPlugs(n.plugs), n.plugs);
});

test('what viewers type and send never brings one of these', () => {
  const own = new Set(EXTRA_KINDS.map((k) => k.type));
  const all = [...Object.values(LIVE_RULES.comment), ...Object.values(LIVE_RULES.gift), LIVE_RULES.member].flatMap(Object.keys);
  assert.ok(!all.some((t) => own.has(t)));
  assert.deepEqual(GIFT_LEVELS.map((g) => g.from), [0, 1, 5, 10]);
});

test('one that finds no free place tries again a few times, then the next kind gets its turn', () => {
  const x = new Extras();
  const next = () => { for (let i = 0; i < 400; i++) { const t = x.step(450, { onFace: [], waiting: 0, room: 20 }); if (t) return t; } return null; };
  const first = next();
  x.done(first, false);
  assert.equal(next(), first);
  for (let i = 0; i < 4; i++) x.done(first, false);
  assert.notEqual(next(), first);
});
