// Every way a viewer can put a pimple on the face, fed in as Social Stream Ninja sends it
// (socialstream.ninja/docs/event-reference), through the same socket code the stream uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIKE_TAG, LiveQueue, spotFor } from '../../src/live/liveQueue.js';
import { listenToChat, readMessage } from '../../src/live/chatFeed.js';
import { nameOnScreen } from '../../src/live/viewerNames.js';
import { commentOnScreen } from '../../src/live/chatWall.js';
import { placeTags } from '../../src/live/tags.js';

const UC = (n) => `UC${String(n).padStart(22, '0')}`;
/** A pretend chat server: send(message) comes out as spots in the line. */
function stream(t, store) {
  const real = globalThis.WebSocket;
  const links = [];
  globalThis.WebSocket = class { constructor() { links.push(this); } close() {} };
  const q = new LiveQueue(store);
  const said = [];
  const stop = listenToChat('abc', (e) => {
    if (e.kind === 'likesCounted') q.likesCounted.add(e.platform);
    else said.push(q.push(e));
  }, () => {});
  t.after(() => { stop(); globalThis.WebSocket = real; });
  let id = 0;
  const send = (m) => links.at(-1).onmessage({ data: typeof m === 'string' ? m : JSON.stringify({ id: ++id, type: 'youtube', chatbadges: '', chatimg: '', event: false, textonly: true, ...m }) });
  /** What one message put in the line, like "giantPimple 1, noseCongestion 1". */
  const adds = (m) => {
    const before = new Set(q.items);
    send(m);
    const n = {};
    for (const i of q.items) if (!before.has(i)) n[i.type] = (n[i.type] || 0) + 1;
    return Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', ');
  };
  return { q, said, send, adds, restartIds: () => { id = 0; } };
}
const SMALL = 'juicyPimple 2, blackhead 2';
const BIG = 'giantPimple 1, juicyPimple 4, blackhead 4';
const MEMBER = 'giantPimple 1, noseCongestion 1';

test('every YouTube way in', (t) => {
  const { adds, q } = stream(t);
  assert.equal(adds({ chatname: 'Mia', userid: UC(1), chatmessage: 'pimple' }), 'juicyPimple 1');
  assert.equal(adds({ chatname: 'Jun', userid: UC(2), chatmessage: 'BLACKHEADS please 😍' }), 'blackhead 1');
  assert.equal(adds({ chatname: 'Bea', userid: UC(3), chatmessage: 'tigyawat naman' }), 'juicyPimple 1');
  assert.equal(adds({ chatname: 'Kim', userid: UC(4), chatmessage: 'subbed!' }), 'giantPimple 1');
  assert.equal(adds({ event: 'new_follower', chatname: 'Nico', chatmessage: 'Nico has subscribed', meta: { channelId: UC(5), title: 'Nico', subscribedAt: '2026-12-27T00:00:00Z' } }), 'giantPimple 1');
  assert.equal(adds({ event: 'new_follower', chatname: 'A and 4 others', meta: { grouped: true, count: 5, others: 4, subscribers: [6, 7, 8, 9, 5].map((n) => ({ channelId: UC(n), title: n === 5 ? 'Nico' : `Fan${n}` })) } }), 'giantPimple 4');
  assert.equal(adds({ event: 'superchat', chatname: 'Gia', userid: UC(10), chatmessage: 'nice', hasDonation: '₱25.00' }), SMALL);
  assert.equal(adds({ event: 'superchat', chatname: 'Gia', userid: UC(10), chatmessage: 'nice', hasDonation: '₱250.00' }), BIG);
  assert.equal(adds({ event: 'superchat', chatname: 'Eva', userid: UC(11), chatmessage: '', hasDonation: '€5.00' }), 'wash 1');
  assert.equal(adds({ event: 'supersticker', chatname: 'Gus', userid: UC(12), chatmessage: '', contentimg: 'https://img.example/s.png', hasDonation: '$1.99' }), BIG);
  assert.equal(adds({ event: 'jeweldonation', chatname: 'Joy', userid: UC(13), hasDonation: '30 Jewels' }), SMALL);
  assert.equal(adds({ event: 'jeweldonation', chatname: 'Joy', userid: UC(13), hasDonation: '1 YouTube Gift' }), SMALL);
  assert.equal(adds({ event: 'sponsorship', chatname: 'Max', userid: UC(14), membership: 'new_member', chatmessage: 'Welcome!' }), MEMBER);
  assert.equal(adds({ event: 'resub', chatname: 'Max', userid: UC(14), membership: 'renewed_member' }), MEMBER);
  assert.equal(adds({ event: 'giftpurchase', chatname: 'Rey', userid: UC(15), membership: 'gift_giver' }), MEMBER);
  assert.equal(adds({ event: 'membermilestone', chatname: 'Max', userid: UC(14), membership: 'member_milestone', chatmessage: 'pimple for 6 months' }), 'juicyPimple 1');
  // the first total is where we start; after that every new like is a pimple
  assert.equal(adds({ event: 'likes_update', chatname: '', videoid: 'v', meta: 40 }), '');
  assert.equal(adds({ event: 'likes_update', chatname: '', videoid: 'v', meta: 43 }), 'juicyPimple 3');
  assert.equal(q.items.filter((i) => i.by === LIKE_TAG).length, 3);
  assert.equal(adds({ chatname: 'Ana', userid: UC(20), chatmessage: 'liked' }), '', 'the total has it already');
});

test('every TikTok and Facebook way in, and Twitch', (t) => {
  const { adds } = stream(t);
  const tt = { type: 'tiktok' };
  assert.equal(adds({ ...tt, event: 'liked', chatname: 'Mia', userid: '71', meta: { likeCount: 15, messageId: 'l1' } }), 'juicyPimple 1');
  assert.equal(adds({ ...tt, event: 'liked', chatname: 'Mia', userid: '71', meta: { likeCount: 9, messageId: 'l2' } }), '', 'one like each');
  assert.equal(adds({ ...tt, event: 'followed', chatname: 'Mia', userid: '71' }), 'giantPimple 1');
  assert.equal(adds({ ...tt, event: 'subscribe', chatname: 'Mia', userid: '71', membership: 'SUBSCRIBER' }), MEMBER);
  assert.equal(adds({ ...tt, event: 'gift', chatname: 'Jun', userid: '72', hasDonation: '1 coin' }), SMALL);
  assert.equal(adds({ ...tt, event: 'gift', chatname: 'Jun', userid: '72', hasDonation: '500 coins' }), 'wash 1');
  assert.equal(adds({ ...tt, event: 'gift', chatname: 'Jun', userid: '72', hasDonation: '1000 coins' }), 'party 1');
  assert.equal(adds({ ...tt, event: 'gift', chatname: 'Jun', userid: '72', hasDonation: '150 coins' }), BIG);
  const fb = { type: 'facebook' };
  assert.equal(adds({ ...fb, chatname: 'Lola Remy', userid: '9', chatmessage: 'pimple po' }), 'juicyPimple 1');
  assert.equal(adds({ ...fb, chatname: 'Lola Remy', userid: '9', chatmessage: 'liked' }), 'juicyPimple 1');
  assert.equal(adds({ ...fb, chatname: 'Lola Remy', userid: '9', chatmessage: 'followed' }), 'giantPimple 1');
  assert.equal(adds({ ...fb, chatname: 'Tito Boy', userid: '10', chatmessage: 'stars!', hasDonation: '200 Stars' }), BIG);
  assert.equal(adds({ type: 'twitch', event: 'cheer', chatname: 'Kai', userid: '5', chatmessage: 'hi', hasDonation: '150 bits', meta: { bits: 150 } }), BIG);
});

test('a TikTok gift sent many times in a row is one gift that grows, not a new one each time', (t) => {
  const { adds } = stream(t);
  const gift = (coins) => ({ type: 'tiktok', event: 'gift', chatname: 'Jun', userid: '72', hasDonation: `${coins} coins`, meta: { tiktokGiftStreakId: 's1', tiktokGiftCount: coins } });
  assert.equal(adds(gift(1)), SMALL);
  for (let n = 2; n < 100; n++) assert.equal(adds(gift(n)), '');
  assert.equal(adds(gift(100)), BIG, 'it became a big one');
  assert.equal(adds(gift(101)), '');
  assert.equal(adds(gift(500)), 'wash 1');
  assert.equal(adds(gift(700)), '');
  assert.equal(adds(gift(1000)), 'party 1');
  for (let n = 1001; n < 1100; n++) assert.equal(adds(gift(n)), '');
});

test('the chat app starting again, and counting from 1 again, loses nobody', (t) => {
  const { adds, send, restartIds } = stream(t);
  for (let i = 0; i < 20; i++) send({ chatname: `Early${i}`, userid: UC(i), chatmessage: 'hello' });
  restartIds();
  for (let i = 0; i < 20; i++) assert.equal(adds({ chatname: `Late${i}`, userid: UC(100 + i), chatmessage: 'pimple' }), 'juicyPimple 1');
  // the very same message a second time still counts once
  const same = { id: 777, chatname: 'Twice', userid: UC(200), event: 'superchat', hasDonation: '$2.00' };
  assert.equal(adds(same), BIG);
  assert.equal(adds(same), '');
});

test('what is not a viewer asking adds nothing and breaks nothing', (t) => {
  const { adds, q } = stream(t);
  for (const m of [
    '', 'not json', '[]', 'null', '5', '{}', '{"chatname":null}', '{"event":{},"chatname":"x"}',
    { event: 'viewer_update', meta: 120 }, { event: 'subscriber_update', meta: 1500 }, { event: 'view_update', meta: 9 },
    { event: 'likes_update', meta: 'many' }, { event: 'likes_update', meta: -4 }, { event: 'reaction', chatname: '' },
    { event: 'giftredemption', chatname: 'Lucky', userid: UC(1) }, { event: 'joined', chatname: 'Al', chatmessage: 'pimple joined' },
    { type: 'twitch', bot: true, chatname: 'Nightbot', chatmessage: 'type pimple to add one' }, { chatname: 'Bo', chatmessage: '' },
    { chatname: 'Bo', userid: UC(2), chatmessage: 'dimple' }, { event: 'user_banned', meta: {} }, { event: true, chatname: 'Sys', chatmessage: 'pimple' },
  ]) assert.equal(adds(m), '', JSON.stringify(m));
  assert.equal(q.length, 0);
});

test('one person spamming gets one turn, and a giant on the fifth', () => {
  const q = new LiveQueue();
  const say = (now) => q.push({ kind: 'comment', text: 'pimple', name: 'Spam', platform: 'youtube' }, now);
  for (let i = 0; i < 500; i++) say(1000 + i);
  assert.equal(q.items.length, 1);
  for (let turn = 1; turn < 5; turn++) say(1000 + turn * 30001);
  assert.deepEqual(q.items.map((i) => i.type), ['juicyPimple', 'juicyPimple', 'juicyPimple', 'juicyPimple', 'giantPimple']);
});

test('nobody waits behind a pile: gifts share the line, and comments get turns between likes and gifts', () => {
  const q = new LiveQueue();
  q.push({ kind: 'like', counted: true, count: 300, name: 'A YouTube viewer', platform: 'youtube' });
  for (let i = 0; i < 6; i++) q.push({ kind: 'gift', size: 'big', name: `Rich${i}`, platform: 'youtube' });
  q.push({ kind: 'comment', text: 'pimple', name: 'Mia', platform: 'youtube' });
  const first = Array.from({ length: 24 }, () => q.next(0).by);
  assert.ok(first.indexOf('Mia') < 4, first.join());
  for (let i = 0; i < 6; i++) assert.ok(first.includes(`Rich${i}`), `Rich${i} saw nothing in 24 spots: ${first}`);
  assert.ok(first.filter((n) => n === LIKE_TAG).length <= 6);
  let left = 0;
  while (q.next(0)) left += 1;
  assert.equal(left + 24, 300 + 54 + 1, 'and everyone gets every spot in the end');
});

test('a reload in the middle of a stream keeps the line, a new stream or a test does not', () => {
  const box = new Map();
  const store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const q = new LiveQueue(store);
  q.push({ kind: 'follow', name: 'Test', platform: 'test' });
  q.push({ kind: 'follow', name: 'Nico', platform: 'youtube' });
  assert.deepEqual(q.items.map((i) => i.by), ['Nico'], 'the first real viewer clears the pretend ones');
  q.push({ kind: 'like', counted: true, count: 250, name: 'A YouTube viewer', platform: 'youtube' });
  q.push({ kind: 'follow', name: 'Late test', platform: 'test' });
  q.save();
  const again = new LiveQueue(store);
  assert.equal(again.length, 251);
  assert.equal(again.next(0).by, 'Nico');
  again.newStream();
  assert.equal(new LiveQueue(store).length, 0);
  store.setItem('poreperfect.live.line', '{"at":9e15,"items":[{"by":3},null,{"type":"giantPimple"}],"owed":"x"}');
  assert.equal(new LiveQueue(store).length, 0);
  box.set('poreperfect.live.line', '{broken');
  assert.equal(new LiveQueue(store).length, 0);
});

test('odd names: whole emoji, no hidden tricks, short', () => {
  assert.equal(nameOnScreen('👨‍👩‍👧‍👦 fam 👩🏽‍🚀'), '👨‍👩‍👧‍👦 fam 👩🏽‍🚀');
  assert.equal(nameOnScreen('Ang Dakilang Mahilig Sa Pimple'), 'Ang Dakilang Mahi…');
  assert.equal(nameOnScreen('\u202eevil'), 'evil');
  assert.equal(nameOnScreen('fu\u200bck you'), 'A viewer');
  assert.equal(nameOnScreen('fu\u200dck you'), 'A viewer');
  assert.ok(nameOnScreen('Z̸̢̛͖̗̈́̓a̷͇͒l̴g̷o').length < 14);
  assert.equal(nameOnScreen('m'.repeat(100000)).length, 18);
  assert.equal(commentOnScreen('love it 👩‍❤️‍👨'), 'love it 👩‍❤️‍👨');
  assert.equal(commentOnScreen('fu\u200bck this'), '');
});

test('a name or comment of a whole page never holds up the stream', () => {
  const from = performance.now();
  for (const c of ['m', 'a.', '9', '\u200b', '😀', '&amp;', '<', 'http://', 'pi', 'nag ', 'e\u0301', 'Ab', '09 ']) {
    const long = c.repeat(100000);
    nameOnScreen(long);
    commentOnScreen(long);
    const links = readMessage({ type: 'youtube', chatname: long, chatmessage: long, hasDonation: long, event: long, userid: long, meta: long });
    for (const e of [links].flat()) if (e) new LiveQueue().push(e);
  }
  assert.ok(performance.now() - from < 4000, `${performance.now() - from} ms`);
});

test('new spots go where the camera looks, unless there was no room there', () => {
  const seen = (area) => area === 'nose';
  let nose = 0;
  for (let i = 0; i < 300; i++) nose += spotFor({ type: 'blackhead' }, seen)[0].area === 'nose';
  assert.ok(nose > 285, `${nose}`);
  let free = 0;
  for (let i = 0; i < 300; i++) free += spotFor({ type: 'blackhead', tries: 1 }, seen)[0].area === 'nose';
  assert.ok(free < 220, `${free}`);
});

test('names never cover each other or leave the picture, however close the spots are', () => {
  const view = { left: 6, right: 399, top: 118, bottom: 636 };
  for (let round = 0; round < 400; round++) {
    const x = 60 + Math.random() * 280;
    const y = 160 + Math.random() * 400;
    const tags = Array.from({ length: 8 }, (_, id) => ({ id, x: x + Math.random() * 70, y: y + Math.random() * 70, r: 6 + Math.random() * 30, w: 40 + Math.random() * 170, h: 22 }));
    for (let again = 0; again < 2; again++) placeTags(tags, view);
    const shown = tags.filter((t) => t.slot >= 0);
    assert.equal(tags[0].slot >= 0, true, 'the most important name always shows');
    for (const a of shown) {
      assert.ok(a.cx - a.w / 2 >= 5.9 && a.cx + a.w / 2 <= 399.1 && a.cy - 11 >= 118 && a.cy + 11 <= 636);
      for (const b of shown) if (a !== b) assert.ok(Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 || Math.abs(a.cy - b.cy) >= 22);
    }
  }
});
