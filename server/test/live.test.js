// The Live round's rules (src/live): who gets a spot, who gets a thank you, and what waits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Inbox, LiveQueue, LIVE_RULES } from '../../src/live/liveQueue.js';
import { listenToChat, newLikes, readMessage } from '../../src/live/chatFeed.js';
import { isRude, nameOnScreen } from '../../src/live/viewerNames.js';

const UC = `UC${'a'.repeat(22)}`;
const UC2 = `UC${'b'.repeat(22)}`;
const typed = (chatname, chatmessage, userid) => readMessage({ type: 'youtube', chatname, chatmessage, userid });
const alert = (title, channelId) => readMessage({ type: 'youtube', event: 'new_follower', chatname: title, meta: { channelId, title } });
const giants = (q) => q.items.filter((i) => i.type === 'giantPimple').length;
const size = (give) => Object.values(give).reduce((a, n) => a + n, 0);

test('typing "subbed" and the subscribe alert give one giant pimple, in either order', () => {
  const shapes = [
    [typed('@mia-santos', 'subbed', UC), alert('Mia Santos', UC)],
    [typed('Mia Santos', 'subbed'), alert('Mia Santos', UC)],
    [typed('@mia-santos', 'subbed'), alert('Mia Santos', UC)],
    [readMessage({ type: 'youtube', event: 'subscribe', chatname: 'Mia', userid: UC }), typed('Mia', 'subbed', UC)],
  ];
  for (const pair of shapes) {
    for (const order of [pair, [...pair].reverse()]) {
      const q = new LiveQueue();
      assert.ok(q.push(order[0]).big);
      assert.equal(q.push(order[1]).repeat, true);
      assert.equal(giants(q), 1);
    }
  }
});

test('two accounts with the same name both count', () => {
  const q = new LiveQueue();
  q.push(typed('Juan', 'subbed', UC));
  assert.ok(!q.push(typed('Juan', 'subbed', UC2)).repeat);
  assert.equal(giants(q), 2);
});

test('a paid sub on Twitch uses up the typed "subbed", a YouTube membership does not', () => {
  const q = new LiveQueue();
  q.push(readMessage({ type: 'twitch', event: 'subscribe', chatname: 'Kim', userid: '42' }));
  assert.equal(q.push(readMessage({ type: 'twitch', chatname: 'Kim', userid: '42', chatmessage: 'subbed' })).repeat, true);
  q.push(readMessage({ type: 'youtube', event: 'sponsorship', chatname: 'Mia', userid: UC }));
  assert.ok(!q.push(typed('Mia', 'subbed', UC)).repeat);
});

test('every spot promised on screen is really in the line', () => {
  const q = new LiveQueue();
  let promised = 0;
  let thanked = 0;
  for (let i = 0; i < 400; i++) {
    const kind = ['gift', 'follow', 'member'][i % 3];
    const said = q.push({ kind, name: `Fan${i}`, platform: 'youtube', size: 'big' });
    if (said.full) {
      thanked += 1;
      assert.match(said.said, /Thank you/);
      assert.doesNotMatch(said.said, /pimple|batch|cluster/);
    } else promised += size(kind === 'gift' ? LIVE_RULES.gift.big : LIVE_RULES[kind]);
  }
  assert.ok(thanked > 0);
  assert.equal(q.items.length, promised);
});

test('a subscribe that met a full line can be claimed later', () => {
  const q = new LiveQueue();
  while (!q.push({ kind: 'gift', size: 'big', name: 'Rich' }).full);
  assert.equal(q.push(typed('Mia', 'subbed', UC)).full, true);
  q.items = [];
  assert.match(q.push(typed('Mia', 'subbed', UC)).said, /giant/);
});

test('a jump in the YouTube like total is paid out in full, a line at a time', () => {
  const totals = new Map();
  const m = (meta) => ({ type: 'youtube', event: 'likes_update', videoid: 'v', meta });
  assert.equal(newLikes(m(100), totals), 0);
  assert.equal(newLikes(m(600), totals), 500);
  assert.equal(newLikes(m(590), totals), 0);
  assert.equal(newLikes(m(600), totals), 0);
  const q = new LiveQueue();
  assert.equal(q.push({ kind: 'like', counted: true, count: 500, name: 'A YouTube viewer', platform: 'youtube' }).said, 'liked: 500 pimples!');
  assert.equal(q.length, 500);
  assert.equal(q.items.length, 200);
  let got = 0;
  while (q.next(0)) got += 1;
  assert.equal(got, 500);
});

test('New stream forgets everything about the last one', () => {
  const q = new LiveQueue();
  q.likesCounted.add('youtube');
  q.push(typed('Mia', 'subbed', UC));
  q.push(typed('Mia', 'pimple', UC));
  q.push({ kind: 'like', counted: true, count: 900, name: 'A YouTube viewer', platform: 'youtube' });
  q.newStream();
  assert.equal(q.length, 0);
  assert.equal(q.likesCounted.size, 0);
  assert.equal(q.lastComment.size, 0);
  assert.ok(!q.push(typed('Mia', 'subbed', UC)).repeat);
  assert.ok(q.push(typed('Ana', 'liked', UC2)));
});

test('a spot that never fits does not hold up the others', () => {
  const q = new LiveQueue();
  q.push({ kind: 'follow', name: 'Stuck' });
  for (let i = 0; i < 5; i++) q.push({ kind: 'like', name: `Fan${i}` });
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

test('the used list is kept through a reload and never grows without end', () => {
  const box = new Map();
  const store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const q = new LiveQueue(store);
  q.push(typed('Mia', 'subbed', UC));
  q.used.save();
  assert.equal(new LiveQueue(store).push(alert('Mia', UC)).repeat, true);
  for (let i = 0; i < 30000; i++) q.used.add(`x${i}`);
  assert.equal(q.used.set.size, 20000);
  q.used.save();
});

test('rude names become "A viewer", ordinary ones stay', () => {
  for (const n of ['Fuck You', 'f.u.c.k', 'F U C K boy', 'fuuuuck', 'sh1t', 'xX_Puta_Xx', 'PutaMadre', 'BigAss', 'ass69', 'TanginaMo', 'Gago ka', 'fück']) {
    assert.equal(nameOnScreen(n), 'A viewer', n);
  }
  for (const n of ['Cassandra', 'Porntip', 'Slutsky', 'Hancock', 'Shital', 'Scunthorpe FC', 'Push It', 'Nigeria Fan', 'Titus', 'Bobo', 'User 455', 'Essex Boy', 'Potato', '한국인']) {
    assert.ok(!isRude(n), n);
  }
  assert.equal(nameOnScreen('  '), 'Someone');
  assert.equal(nameOnScreen('a very long name that goes on'), 'a very long name t');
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
  assert.deepEqual(seen.map((e) => e.i), seen.map((e) => e.i).sort((a, b) => a - b));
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
