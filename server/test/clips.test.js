// The moments for Shorts: what is marked, their times, and that a list is never lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Clips, MOST, asTime, clipLine, clipsText, keepClips, startFrom } from '../../src/live/clips.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('times count from the start of the stream, and follow when it is set later', () => {
  let now = 1e12;
  const c = new Clips(memory(), () => now);
  now += 3725e3;
  assert.ok(c.mark('you'));
  assert.ok(!c.mark('you'), 'a double press is one');
  assert.equal(clipLine(c.list[0], c.start).at, '1:02:05');
  assert.equal(clipLine(c.list[0], c.start).from, '1:01:35');
  c.startedAt(1e12 + 125e3);
  assert.equal(clipLine(c.list[0], c.start).at, '1:00:00');
  assert.deepEqual([0, 65, 3600, -4].map(asTime), ['0:00', '1:05', '1:00:00', '0:00']);
});

test('the game marks the big ones by itself, not every one', () => {
  let now = 1e12;
  const c = new Clips(null, () => now);
  assert.ok(!c.spot({ type: 'giantPimple', size: 1, by: 'Mia' }), 'a giant one from the chat');
  assert.ok(c.spot({ type: 'giantPimple', size: 1.5, by: 'Gio' }));
  assert.ok(!c.spot({ type: 'giantPimple', size: 1.5, by: 'Gio' }), 'right after it');
  assert.ok(!c.spot({ type: 'juicyPimple', mm: 9 }));
  assert.ok(c.spot({ type: 'juicyPimple', mm: 21.4, by: 'Ana' }));
  assert.ok(!c.spot({ type: 'giantPimple', size: 1.8, by: 'Test Mia1', test: true }));
  assert.ok(c.mark('boss', { what: 'Boss popped, 12 helped' }));
  now += 50e3;
  assert.ok(c.spot({ type: 'giantPimple', size: 1.5, by: 'sh1t head' }));
  assert.deepEqual(c.list.map((x) => x.by), ['Gio', 'Ana', '', 'A viewer']);
  const text = clipsText(c.status);
  assert.match(text, /Long one, 21 mm, Ana/);
  assert.match(text, /0:00 to 0:12 {2}Boss popped, 12 helped/);
  assert.ok(!/sh1t/.test(text));
});

test('a restart keeps the list, a new stream starts an empty one, and a full one keeps what the streamer marked', () => {
  const store = memory();
  let now = 1e12;
  const c = new Clips(store, () => now);
  c.mark('you');
  c.startedAt();
  for (let i = 0; i < MOST + 20; i++) { now += 200e3; c.mark('big', { by: `V${i}` }); }
  assert.equal(c.list.length, MOST);
  assert.equal(c.list[0].kind, 'you');
  const again = new Clips(store, () => now);
  assert.deepEqual(again.status, c.status);
  again.remove(again.list[0].id);
  assert.equal(again.list.length, MOST - 1);
  assert.ok(JSON.stringify(c.status).length < 25000, 'it fits in one message to /control');
  again.startOver();
  assert.equal(again.list.length, 0);
  assert.notEqual(again.stream, c.stream);
  assert.deepEqual(new Clips({ getItem: () => '{"list":[{"at":"x"},null,{"at":5,"kind":"nope"}]}' }).list, []);
});

test('/control remembers this stream and the last one', () => {
  const one = { stream: 'a', start: 1, list: [{ id: 1 }] };
  const two = { stream: 'b', start: 2, list: [] };
  let kept = keepClips(null, one);
  assert.deepEqual(kept, { now: one, before: null });
  kept = keepClips(kept, two);
  assert.deepEqual(kept, { now: two, before: one });
  kept = keepClips(kept, { stream: 'c', start: 3, list: [] });
  assert.equal(kept.before.stream, 'a', 'an empty one doesn’t push a list out');
  assert.equal(keepClips(kept, null), kept);
});

test('the start typed as a time of day', () => {
  const now = new Date(2026, 11, 30, 0, 30).getTime();
  assert.equal(startFrom('00:10', now), new Date(2026, 11, 30, 0, 10).getTime());
  assert.equal(startFrom('22:05:30', now), new Date(2026, 11, 29, 22, 5, 30).getTime(), 'past midnight it was yesterday');
  for (const t of ['', '25:00', 'x', '9:75', null]) assert.ok(Number.isNaN(startFrom(t, now)));
});
