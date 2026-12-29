// The end of a stream (src/live/ending.js): it always gets to the goodbye, can turn back, and leaves nothing for the next one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ending, LAST, LAST_PAID, thanksTo } from '../../src/live/ending.js';
import { LiveQueue } from '../../src/live/liveQueue.js';

const memory = () => { const box = new Map(); return { box, getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) }; };
const STEP = 450;
/** Runs until the next phase or the time is up; returns [phase, ms]. */
const run = (e, state, ms) => {
  for (let t = STEP; t <= ms; t += STEP) {
    const next = e.step(STEP, typeof state === 'function' ? state(t) : state);
    if (next) return [next, t];
  }
  return [null, ms];
};
const gift = (name, size = 'big') => ({ kind: 'gift', name, size, platform: 'youtube' });

test('with nothing left it goes on in a moment, with a full line after two minutes, never in the middle of a gift', () => {
  const e = new Ending();
  assert.equal(e.step(STEP, { left: 0, show: false }), null, 'nothing happens before the button is pressed');
  e.go('last');
  const [quick, soon] = run(e, { left: 0, show: false }, 10000);
  assert.ok(quick === 'wash' && soon < 3000);
  e.go(null);
  e.go('last');
  const [full, late] = run(e, { left: 500, show: false }, 10 * 60000);
  assert.ok(full === 'wash' && Math.abs(late - LAST) < 1000, 'however many wait');
  e.go(null);
  e.go('last');
  const [after, at] = run(e, (t) => ({ left: 1, show: t < LAST + 20000 }), 10 * 60000);
  assert.ok(after === 'wash' && at >= LAST + 20000, 'a gift that plays is seen to its end');
});

test('the last face wash always ends in the goodbye, and the goodbye stays', () => {
  const e = new Ending();
  e.go('last');
  e.go('wash');
  assert.equal(run(e, { left: 9, show: true }, 60000)[0], null, 'the wash itself says when it is over');
  assert.equal(run(e, { left: 9, show: false }, 60000)[0], 'bye', 'and if it never came, the goodbye comes anyway');
  e.go('bye');
  assert.equal(run(e, { left: 0, show: false }, 60 * 60000)[0], null);
});

test('pressing twice changes nothing, and turning back gives the full time again', () => {
  const e = new Ending();
  const seen = [];
  const stop = e.onChange((p) => seen.push(p));
  e.go('last');
  run(e, { left: 5, show: false }, 60000);
  e.go('last');
  assert.ok(e.ran > 50000, 'a second press does not start the two minutes over');
  e.go(null);
  e.go('last');
  assert.equal(e.ran, 0);
  assert.deepEqual(seen, ['last', null, 'last']);
  stop();
  e.go('bye');
  assert.equal(seen.length, 3);
});

test('a restart in the middle goes on from there, and a new window after the goodbye starts fresh', () => {
  const here = memory();
  const store = memory();
  const e = new Ending(here, store);
  e.go('last');
  run(e, { left: 5, show: false }, 45000);
  let again = new Ending(here, store);
  assert.ok(again.phase === 'last' && again.ran > 40000 && !again.startsFresh());
  again.go('wash');
  assert.equal(new Ending(here, store).phase, 'last', 'the wash starts over, it is short');
  again.go('bye');
  again = new Ending(here, store);
  assert.ok(again.phase === 'bye' && !again.startsFresh(), 'the goodbye comes back after a reload');
  assert.ok(new Ending(memory(), store).startsFresh(), 'the next stream');
  again.go(null);
  assert.ok(!new Ending(memory(), store).startsFresh(), 'the streamer turned back: nothing is thrown away');
  for (const bad of ['', '{', 'null', '{"phase":"x"}', '{"phase":"last","ran":"abc"}', '[]']) {
    const h = memory();
    h.setItem('poreperfect.live.ending', bad);
    assert.ok([null, 'last'].includes(new Ending(h, memory()).phase), bad);
  }
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  const b = new Ending(broken, broken);
  b.go('last');
  b.go('bye');
  assert.ok(b.phase === 'bye' && !b.startsFresh());
});

test('while it ends no command counts, but a late gift still comes on, and one after the goodbye is thanked for', () => {
  const q = new LiveQueue();
  q.closed = true;
  assert.deepEqual(q.push({ kind: 'comment', name: 'Ana', text: 'pimple', who: '@ana', platform: 'youtube' }), { ignored: 'ending' });
  assert.ok(q.push(gift('Leo')).big && q.items.some((i) => i.by === 'Leo'));
  q.over = true;
  const waiting = q.length;
  const said = q.push(gift('Mia'));
  assert.deepEqual([said.name, said.full, q.length], ['Mia', true, waiting]);
  assert.equal(q.giftLog()[0].name, 'Mia', 'her name is on the goodbye');
  assert.ok(q.push({ kind: 'member', name: 'Max', platform: 'youtube' }).full);
  q.newStream();
  assert.ok(q.push({ kind: 'comment', name: 'Ana', text: 'pimple', who: '@ana', platform: 'youtube' }).name, 'the next stream takes commands');
});

test('with a hundred gifts waiting everyone who paid comes on in the last two minutes, a few names on a spot, before any command', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 15; i++) q.push({ kind: 'comment', name: `V${i}`, text: 'pimple', who: `@v${i}`, platform: 'youtube' });
  for (let i = 0; i < 100; i++) q.push(gift(`G${i}`, ['small', 'big'][i % 2]));
  q.closed = true;
  q.squeeze(LAST_PAID);
  const names = new Set();
  let spots = 0;
  while (q.items.some((i) => !i.free)) {
    const item = q.next(0);
    assert.ok(!item.free, 'gifts first');
    spots += 1;
    for (const n of item.names || [item.by]) names.add(n);
  }
  assert.equal(names.size, 100);
  assert.ok(spots <= 40, `${spots} spots`);
  assert.ok(q.next(0).free, 'then the commands');
});

test('the goodbye names the newest gifts, each person once, and nobody without a name', () => {
  assert.deepEqual(thanksTo(null), []);
  assert.deepEqual(thanksTo([{ name: 'Leo' }, { name: 'A viewer' }, { name: 'Test 1', test: true }, { name: 'Leo' }, { name: 'Mia' }]), ['Leo', 'Mia']);
  const many = thanksTo(Array.from({ length: 20 }, (_, i) => ({ name: `G${i}` })));
  assert.deepEqual([many.length, many[0], many.at(-1)], [9, 'G0', 'and everyone else']);
});
