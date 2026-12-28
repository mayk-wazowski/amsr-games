// A long stream gets another face by itself: when, and which one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEW_FACE_EVERY, NewFaces, cleanEvery } from '../../src/live/newFaces.js';

const ALL = ['a', 'b', 'c', 'd'];
/** Runs `minutes` of a stream; state(t) says what goes on. Gives [minute, face] for each change. */
function stream(n, minutes, state = () => ({})) {
  let face = n.face || 'a';
  const got = [];
  for (let t = 0; t < minutes * 60000; t += 250) {
    const id = n.step(250, { face, faces: ALL, working: false, show: false, ...state(t) });
    if (id) { assert.notEqual(id, face); face = id; got.push([t / 60000, id]); }
  }
  return got;
}

test('every 20 minutes another one, each face once before one comes back', () => {
  const got = stream(new NewFaces(), 105);
  assert.equal(got.length, 5);
  got.forEach(([at], i) => assert.ok(Math.abs(at - (i + 1) * 20) < 0.2, `${at}`));
  assert.deepEqual([...new Set(['a', ...got.slice(0, 3).map((x) => x[1])])].sort(), ALL);
  assert.deepEqual(got.slice(3).map((x) => x[1]), ['a', got[0][1]], 'then the one that is longest ago');
});

test('never in the middle of a pop or a gift', () => {
  // two seconds between two pops
  const n = new NewFaces();
  let id = null;
  for (let t = 0; !id; t += 250) {
    const working = t % 9000 < 7000;
    id = n.step(250, { face: 'a', faces: ALL, working, show: false });
    if (id) assert.ok(!working);
    assert.ok(t < 21 * 60000);
  }
  assert.equal(stream(new NewFaces(), 60, () => ({ show: true })).length, 0);
  // no calm moment at all: it still comes in the end
  const [first] = stream(new NewFaces(), 30, () => ({ working: true }));
  assert.ok(first[0] > 20 && first[0] < 22);
});

test('the streamer decides: never, how often, and a face picked by hand starts the time over', () => {
  const off = new NewFaces();
  off.every = 0;
  assert.equal(stream(off, 300).length, 0);
  const n = new NewFaces();
  n.every = 10;
  assert.equal(stream(n, 9).length, 0);
  assert.equal(stream(n, 0.9, () => ({ face: 'c' })).length, 0);
  assert.equal(stream(n, 9, () => ({ face: 'c' })).length, 0);
  assert.equal(cleanEvery(null), NEW_FACE_EVERY);
  assert.equal(cleanEvery('0'), 0);
  assert.equal(cleanEvery('7'), NEW_FACE_EVERY);
  assert.equal(cleanEvery(30, 10), 30);
  assert.equal(cleanEvery('x', 10), 10);
});

test('the hands work faster while many viewers wait, and at the usual pace when few do', async () => {
  const { rushFor } = await import('../../src/live/liveQueue.js');
  assert.equal(rushFor(0), 0);
  assert.equal(rushFor(5), 0);
  assert.ok(rushFor(10) > 0 && rushFor(10) < 1);
  assert.equal(rushFor(20), 1);
  assert.equal(rushFor(400), 1);
});
