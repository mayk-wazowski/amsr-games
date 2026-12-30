// The Live round's rules (src/live): who gets a spot, who gets a thank you, and what waits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Inbox, LiveQueue, LIVE_RULES } from '../../src/live/liveQueue.js';
import { listenToChat, readMessage } from '../../src/live/chatFeed.js';
import { isRude, nameOnScreen } from '../../src/live/viewerNames.js';

const UC = `UC${'a'.repeat(22)}`;
const UC2 = `UC${'b'.repeat(22)}`;
const typed = (chatname, chatmessage, userid) => readMessage({ type: 'youtube', chatname, chatmessage, userid });
const size = (give) => Object.values(give).reduce((a, n) => a + n, 0);

test('every spot promised on screen is really in the line', () => {
  const q = new LiveQueue();
  let thanked = 0;
  for (let i = 0; i < 3200; i++) {
    const kind = ['gift', 'member'][i % 2];
    const said = q.push({ kind, name: `Fan${i}`, platform: 'youtube', size: 'big' });
    if (said.full) {
      thanked += 1;
      assert.match(said.said, /Thank you/);
      assert.doesNotMatch(said.said, /pimple|batch|cluster/);
    } else if (/batch|cluster/.test(said.said)) assert.equal(q.items.filter((x) => x.by === `Fan${i}`).length, size(kind === 'gift' ? LIVE_RULES.gift.big : LIVE_RULES[kind]));
    else assert.ok(q.items.some((x) => x.by === said.name), 'in a rush it is a thank you and one spot');
  }
  assert.ok(thanked > 0);
});

test('New stream forgets everything about the last one', () => {
  const q = new LiveQueue();
  q.push(typed('Mia', 'pimple', UC));
  q.push({ kind: 'gift', size: 'big', name: 'Gia', platform: 'youtube' });
  q.newStream();
  assert.equal(q.length, 0);
  assert.equal(q.asked.size, 0);
  assert.ok(q.push(typed('Mia', 'giant', UC)).said);
  assert.ok(q.push(typed('Ana', 'pimple', UC2)).said);
});

test('a spot that never fits does not hold up the others', () => {
  const q = new LiveQueue();
  q.push(typed('Stuck', 'giant', UC));
  for (let i = 0; i < 5; i++) q.push(typed(`Fan${i}`, 'pimple', `@fan-${i}`));
  let placed = 0;
  for (let i = 0; i < 40; i++) {
    const item = q.next(0);
    if (!item) continue;
    if (item.type === 'giantPimple') q.putBack(item);
    else placed += 1;
  }
  assert.equal(placed, 5);
  assert.equal(q.items.length, 1); // and it is still waiting for its place
});

test('rude names become "A viewer", ordinary ones stay', () => {
  for (const n of ['Fuck You', 'f.u.c.k', 'F U C K boy', 'fuuuuck', 'sh1t', 'xX_Puta_Xx', 'PutaMadre', 'BigAss', 'ass69', 'TanginaMo', 'Gago ka', 'fück']) {
    assert.equal(nameOnScreen(n), 'A viewer', n);
  }
  for (const n of ['Cassandra', 'Porntip', 'Slutsky', 'Hancock', 'Shital', 'Scunthorpe FC', 'Push It', 'Nigeria Fan', 'Titus', 'Bobo', 'User 455', 'Essex Boy', 'Potato', '한국인']) {
    assert.ok(!isRude(n), n);
  }
  assert.equal(nameOnScreen('  '), 'Someone');
  assert.equal(nameOnScreen('a very long name that goes on'), 'a very long name…');
});

test('a rush comes in a few events at a time, in order, and loses no gift', async () => {
  const seen = [];
  const box = new Inbox((e) => seen.push(e), { perTurn: 20, every: 1, most: 300 });
  for (let i = 0; i < 500; i++) box.add({ kind: i % 2 ? 'comment' : 'gift', i });
  assert.equal(seen.length, 0);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.ok(seen.length % 20 === 0);
  while (box.waiting.length) await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(seen.filter((e) => e.kind === 'gift').length, 250);
  const order = (kind) => seen.filter((e) => e.kind === kind).map((e) => e.i);
  for (const kind of ['gift', 'comment']) assert.deepEqual(order(kind), order(kind).sort((a, b) => a - b));
  assert.ok(seen.slice(0, 250).every((e) => e.kind === 'gift'), 'gifts don’t wait behind comments');
  box.add({ kind: 'comment', i: 1 });
  box.add({ kind: 'gift', i: 2 });
  box.finish();
  assert.deepEqual(seen.slice(-2).map((e) => e.kind), ['gift', 'comment']);
});

test('a gift is saved at once: a crash right after it doesn’t lose it', async () => {
  let saved = null;
  const store = { getItem: () => saved, setItem: (k, v) => { saved = v; } };
  const q = new LiveQueue(store);
  q.push(typed('Ana', 'pimple', UC));
  q.push({ kind: 'gift', name: 'Gio', platform: 'youtube', size: 'big', worth: 2 });
  await new Promise((r) => { setTimeout(r, 120); });
  assert.ok(new LiveQueue(store).items.some((i) => i.by === 'Gio' && i.type === 'giantPimple'));
});

test('a silent chat link is checked with a second one, and only then replaced', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const pass = (ms) => { for (let i = 0; i < ms; i += 500) t.mock.timers.tick(500); }; // half a second at a time
  const links = [];
  class FakeSocket {
    constructor() {
      this.readyState = 0;
      links.push(this);
    }
    opens() {
      this.readyState = 1;
      this.onopen?.();
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
  }
  const real = globalThis.WebSocket;
  globalThis.WebSocket = FakeSocket;
  try {
    const events = [];
    const states = [];
    const stop = listenToChat('abc', (e) => events.push(e), (s) => states.push(s));
    links[0].opens();
    assert.deepEqual(states, ['connecting', 'on']);
    pass(120000);
    assert.equal(links.length, 2);
    // still listening on the first one meanwhile
    links[0].onmessage({ data: JSON.stringify({ type: 'youtube', chatname: 'Mia', chatmessage: 'pimple' }) });
    assert.equal(events.length, 1);
    links[1].opens();
    assert.equal(links[0].readyState, 3);
    links[1].onmessage({ data: JSON.stringify({ type: 'youtube', chatname: 'Ana', chatmessage: 'pimple' }) });
    assert.equal(events.length, 2);
    assert.deepEqual(states, ['connecting', 'on']); // the screen never flickered
    // the next silence ends in a dead connection: now it says so and tries again
    pass(120000);
    assert.equal(links.length, 3);
    pass(15000);
    assert.equal(states.at(-1), 'retry');
    pass(3000);
    links.at(-1).opens();
    assert.equal(states.at(-1), 'on');
    // new subscribers that come as one big message all count
    const subscribers = Array.from({ length: 45 }, (_, i) => ({ title: `Fan${i}`, channelId: `UC${String(i).padStart(22, '0')}` }));
    links.at(-1).onmessage({ data: JSON.stringify({ type: 'youtube', event: 'new_follower', chatname: 'Fan0', meta: { grouped: true, subscribers } }) });
    assert.equal(events.filter((e) => e.kind === 'follow').length, 45);
    stop();
    const n = links.length;
    pass(600000);
    assert.equal(links.length, n);
  } finally {
    globalThis.WebSocket = real;
  }
});
