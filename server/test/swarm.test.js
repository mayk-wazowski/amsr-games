// Problems found by going through the live part by part on Dec 30: each one stays fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameOnScreen } from '../../src/live/viewerNames.js';
import { LiveQueue } from '../../src/live/liveQueue.js';
import { dollarsOf } from '../../src/live/chatFeed.js';
import { Clips } from '../../src/live/clips.js';
import { Goal } from '../../src/live/goal.js';
import { Watchdog } from '../../src/live/watchdog.js';

test('rude names with mixed capitals, marks, spaces or odd letters do not show', () => {
  for (const n of ['FuCkYou', 'FuCk', 'BiTch', 'ShIt', 'fu_ck', 'fu.ck', 'kill_yourself', 'putang ina', 'Tang Ina Mo', 'PutangInaMo', 'ꜰᴜᴄᴋ', '🅵🆄🅲🅺', '🅕🅤🅒🅚', 'BigAss']) assert.equal(nameOnScreen(n), 'A viewer', n);
  for (const n of ['McDonald', 'DeShawn', 'MariaSantos', 'Cassandra', 'Raf_UK', 'Miguel_Angel', 'John_Dicky', 'i_love_pimples', 'LeAnn', '@mia-santos', 'Tina Ang', 'JoAnna.Lee']) assert.equal(nameOnScreen(n), n);
});

const gift = (name, size, worth) => ({ kind: 'gift', name, size, worth, platform: 'youtube' });

test('whoever paid for a giant one gets a giant one, also when many share', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 30; i++) q.push(gift(`${i % 2 ? 'Big' : 'Small'}${i}`, i % 2 ? 'big' : 'small', i % 2 ? 4 : 0.5));
  q.closed = true;
  q.squeeze(25);
  const seen = new Set();
  for (let i; (i = q.next(0)); ) {
    for (const n of i.names || [i.by]) {
      seen.add(n);
      if (n.startsWith('Big') && i.names?.length > 1) assert.equal(i.type, 'giantPimple', n);
    }
  }
  assert.equal(seen.size, 30);
});

test('a face wash of the team goal that takes paid ones along still brings their giant one', () => {
  const q = new LiveQueue();
  q.addSpecial('wash', 'Everyone');
  for (let i = 0; i < 4; i++) q.push(gift(`P${i}`, 'wash', 5 + i));
  const s = q.takeSpecial();
  assert.ok(s.size > 1 && s.names.length > 1);
  q.specialDone();
  assert.equal(q.items[0].type, 'giantPimple');
});

test('a count of viewers does not take the pretend gifts away', () => {
  const q = new LiveQueue();
  q.push({ ...gift('Test', 'big', 1), platform: 'test' });
  const n = q.length;
  q.push({ kind: 'viewers', platform: 'youtube', total: 3 });
  assert.equal(q.length, n);
  q.push({ kind: 'comment', platform: 'youtube', name: '@ana', text: 'hi' });
  assert.equal(q.length, 0);
});

test('a storage that says no instead of failing still gets the gifts', () => {
  let kept = null;
  const store = { getItem: () => kept, setItem: (k, v) => (v.length > 3000 ? false : ((kept = v), true)) };
  const q = new LiveQueue(store);
  for (let i = 0; i < 100; i++) q.asked.set(`youtube:handle:@v${i}`, { at: Date.now(), want: 'pimple' });
  q.push(gift('Ana', 'big', 5));
  q.save();
  assert.ok(new LiveQueue(store).items.some((i) => i.by === 'Ana'));
});

test('dinars with three places, and pesos of Uruguay and Argentina', () => {
  assert.ok(Math.abs(dollarsOf({ hasDonation: 'KWD 1.500' }) - 4.8) < 0.01);
  assert.ok(dollarsOf({ hasDonation: 'UY$200' }) < 6);
  assert.ok(dollarsOf({ hasDonation: 'ARS$1000' }) < 2);
  assert.ok(Math.abs(dollarsOf({ hasDonation: 'S$10' }) - 7) < 0.01);
  assert.ok(Math.abs(dollarsOf({ hasDonation: 'A$10' }) - 7) < 0.01);
});

test('the moments of yesterday are not in the list of today, a reload keeps them', () => {
  const kept = {};
  const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  let at = 1.7e12;
  const a = new Clips(store, () => at);
  a.startedAt(at);
  at += 600e3;
  a.mark('boss');
  at += 60e3;
  assert.equal(new Clips(store, () => at).list.length, 1);
  at += 24 * 3600e3;
  const b = new Clips(store, () => at);
  assert.equal(b.list.length, 0);
  assert.equal(b.sure, false);
  assert.notEqual(b.stream, a.stream);
});

test('a goal set again with the same numbers starts from 0, the switch keeps the count', () => {
  const g = new Goal();
  g.set({ on: true, need: 10 });
  g.add('gifts', 7);
  g.set({ on: false });
  g.set({ on: true });
  assert.equal(g.have, 7);
  g.set({ on: true, kind: 'gifts', need: 10, prize: 'strip' });
  assert.equal(g.have, 0);
});

test('a restart the streamer asked for still comes when the server missed it once', () => {
  const dog = new Watchdog();
  dog.beat({ up: true });
  dog.tick();
  dog.count += 1;
  dog.why = 'asked';
  dog.later();
  let go = null;
  for (let i = 0; i < 5 && !go; i++) go = dog.tick();
  assert.equal(go?.whole, false);
  assert.equal(dog.row, 1);
  assert.equal(dog.count, 1);
});
