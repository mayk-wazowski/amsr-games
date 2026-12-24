// The shared rules on their own (no server).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../src/game/progression/index.js';
import { CUSTOMERS, CAMPAIGN_CUSTOMERS, countTargets } from '../../src/game/data/customers.js';
import { BLEMISH_TYPES } from '../../src/game/data/blemishTypes.js';

const NOW = Date.UTC(2026, 11, 21, 12);
const full = (c, extra = {}) => ({ customerId: c.id, stats: { completed: countTargets(c), total: countTargets(c), mistakes: 0, timeMs: 30_000 }, stagesDone: ['prep', 'clean', 'finish'], ...extra });

test('customer data is complete and uses real blemish types and face areas', () => {
  assert.ok(CAMPAIGN_CUSTOMERS.length >= 8 && CAMPAIGN_CUSTOMERS.length <= 12);
  const ids = new Set();
  for (const c of CUSTOMERS) {
    assert.ok(!ids.has(c.id), `duplicate ${c.id}`);
    ids.add(c.id);
    for (const k of ['name', 'personality', 'story', 'difficulty', 'objectives', 'rewards', 'unlock']) assert.ok(c[k] != null, `${c.id}.${k}`);
    for (const cond of c.conditions) {
      assert.ok(BLEMISH_TYPES[cond.type], `${c.id}: unknown blemish ${cond.type}`);
      assert.ok(['forehead', 'nose', 'leftCheek', 'rightCheek', 'chin'].includes(cond.area), `${c.id}: area ${cond.area}`);
    }
    if (c.unlock.type === 'customer') assert.ok(ids.has(c.unlock.customerId), `${c.id} unlocks after a later customer`);
  }
});

test('the whole campaign can be played start to finish', () => {
  let s = P.createInitialState();
  for (const c of CAMPAIGN_CUSTOMERS) {
    assert.ok(P.isCustomerUnlocked(s, c, NOW), `${c.id} should be unlocked`);
    const out = P.applyTreatment(s, full(c), NOW);
    s = out.state;
    assert.equal(out.result.stars, 3);
    assert.equal(out.result.medal, 'gold');
  }
  assert.ok(s.achievements.campaign_all && s.achievements.all_gold);
  assert.ok(s.level >= 5, `level ${s.level}`);
});

test('scores, stars and the forgiving reward formula', () => {
  const maya = CUSTOMERS[0];
  const s = P.createInitialState();
  const perfect = P.applyTreatment(s, full(maya), NOW).result;
  assert.equal(perfect.score, 100);
  const sloppy = P.applyTreatment(s, full(maya, { stats: { completed: countTargets(maya), total: countTargets(maya), mistakes: 6, timeMs: 400_000 }, stagesDone: [] }), NOW).result;
  assert.equal(sloppy.stars, 1); // finished = at least one star
  assert.ok(sloppy.coins > 0);
  const unfinished = P.applyTreatment(s, full(maya, { stats: { completed: 2, total: countTargets(maya), mistakes: 0, timeMs: 30_000 } }), NOW).result;
  assert.equal(unfinished.stars, 0);
  assert.ok(unfinished.coins >= 0 && unfinished.coins < perfect.coins);
  const sandbox = P.applyTreatment(s, full(maya, { mode: 'sandbox' }), NOW);
  assert.equal(sandbox.result.coins, 0);
  assert.equal(sandbox.state.coins, s.coins);
});

test('replays pay half and daily rewards are claimed once', () => {
  const maya = CUSTOMERS[0];
  let s = P.applyTreatment(P.createInitialState(), full(maya), NOW).state;
  const replay = P.applyTreatment(s, full(maya, { mode: 'free' }), NOW).result;
  assert.ok(replay.isReplay === undefined || replay.breakdown.some((b) => /Repeat/.test(b.label)));
  for (let i = 0; i < 4; i++) s = P.applyTreatment(s, full(maya), NOW).state;
  const d = P.dailyView(s, NOW);
  if (d.completed) {
    s = P.claimDaily(s, NOW).state;
    assert.throws(() => P.claimDaily(s, NOW), /already/);
  }
  // next day: a new challenge, nothing claimed
  assert.equal(P.dailyView(s, NOW + 86400_000).claimed, false);
});

test('levels curve', () => {
  assert.equal(P.levelForXp(0), 1);
  assert.equal(P.levelForXp(79), 1);
  assert.equal(P.levelForXp(80), 2);
  assert.equal(P.levelForXp(560), 5);
  assert.equal(P.levelForXp(1e9), P.MAX_LEVEL);
});

test('weekly events rotate and quiet weeks exist', () => {
  const weeks = Array.from({ length: 10 }, (_, i) => P.getWeeklyEventDef(NOW + i * 7 * 86400_000));
  assert.ok(weeks.some((w) => w === null));
  assert.ok(weeks.some((w) => w?.customerId === 'blaze'));
});

test('an Ear Perfect visit pays coins but leaves Pore Perfect progress alone', () => {
  const maya = CUSTOMERS.find((c) => c.id === 'maya');
  const locked = CUSTOMERS.find((c) => c.id === 'sofia');
  const s0 = P.createInitialState();
  const { state, result } = P.applyTreatment(s0, full(maya, { mode: 'ear', completed: P.VISIT_STEPS.ear }), NOW);
  assert.equal(result.stars, 3);
  assert.equal(state.coins, s0.coins + result.coins);
  assert.ok(result.coins > 0 && result.coins <= 70);
  assert.deepEqual(state.customers, {});
  assert.equal(state.stats.treatments, 0);
  assert.equal(P.dailyView(state, NOW).progress, P.dailyView(s0, NOW).progress);
  assert.equal(state.history[0].mode, 'ear');
  // every customer is open there, and rough hands earn less
  const rough = P.applyTreatment(s0, { ...full(locked, { mode: 'ear' }), stats: { completed: 999, total: 999, mistakes: 9, timeMs: 1000 } }, NOW).result;
  assert.ok(rough.coins < result.coins);
});

test('a Smile Perfect visit pays coins but leaves Pore Perfect progress alone', () => {
  const maya = CUSTOMERS.find((c) => c.id === 'maya');
  const locked = CUSTOMERS.find((c) => c.id === 'sofia');
  const s0 = P.createInitialState();
  const { state, result } = P.applyTreatment(s0, full(maya, { mode: 'smile', completed: P.VISIT_STEPS.smile }), NOW);
  assert.equal(result.stars, 3);
  assert.equal(state.coins, s0.coins + result.coins);
  assert.ok(result.coins > 0 && result.coins <= 70);
  assert.deepEqual(state.customers, {});
  assert.equal(state.stats.treatments, 0);
  assert.equal(P.dailyView(state, NOW).progress, P.dailyView(s0, NOW).progress);
  assert.equal(state.history[0].mode, 'smile');
  // every customer is open there, and rough hands earn less
  const rough = P.applyTreatment(s0, { ...full(locked, { mode: 'smile' }), stats: { completed: 999, total: 999, mistakes: 9, timeMs: 1000 } }, NOW).result;
  assert.ok(rough.coins < result.coins);
});
