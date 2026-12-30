// The comments and names beside the game on the stream page (src/live/chatWall.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatWall, commentOnScreen } from '../../src/live/chatWall.js';
import { listenToChat, paidText, readMessage } from '../../src/live/chatFeed.js';

const say = (text, name = 'Mia', extra = {}) => ({ kind: 'comment', name, text, platform: 'youtube', ...extra });
const ticks = (w, n) => {
  let last = null;
  for (let i = 0; i < n; i++) last = w.tick() || last;
  return last || w.show();
};

test('links, phone numbers and rude words stay off the screen, ordinary comments stay on', () => {
  for (const t of ['go to https://x.example', 'www.free-coins.example', 'win at bit.ly/abc', 'visit mysite.com now', 'mysite dot com', 'mail me a@b.co', 'call 0917 123 4567', 'what the fuck', 'f.u.c.k this', 'sh1t', 'putangina', '', '   ', '...', '\u200b\u202e']) {
    assert.equal(commentOnScreen(t), '', t);
  }
  for (const t of ['hello from Cebu!', 'pimple', '10/10 so good', 'Ang ganda!', '3.5 stars...wow', 'こんにちは', '😂😂', 'Mr. Smith is here', 'I love it. Come back soon', 'it is 2026 already']) {
    assert.equal(commentOnScreen(t), t, t);
  }
});

test('long and odd comments are cut to a short plain line', () => {
  const long = commentOnScreen('so relaxing '.repeat(50));
  assert.ok([...long].length <= 90 && long.endsWith('…'));
  assert.equal(commentOnScreen('wooooooooooooooow'), 'wooooow');
  assert.equal(commentOnScreen('a\n\nb\u202e c'), 'a b c');
  // tags are gone and signs readable, and it is still only text
  assert.equal(readMessage({ chatname: 'M', chatmessage: 'don&#39;t <img src=x onerror=1> stop &lt;3' }).text.replace(/\s+/g, ' '), "don't stop <3");
});

test('a rush keeps short lists, brings in one line at a time and prefers real sentences', () => {
  const w = new ChatWall();
  for (let i = 0; i < 3; i++) w.add(say(`nice pop number ${i}`, `Talker${i}`));
  for (let i = 0; i < 5000; i++) w.add(say('pimple', `Fan${i}`));
  assert.equal(w.waiting.comments.length, 6);
  assert.equal(w.tick().comments.length, 1);
  const { comments } = ticks(w, 50);
  assert.ok(comments.length <= 16);
  for (let i = 0; i < 3; i++) assert.ok(comments.some((c) => c.text === `nice pop number ${i}`));
  assert.equal(w.tick(), null, 'nothing new, nothing sent');
  for (let i = 0; i < 20; i++) { w.add(say('hello', 'Same Person')); w.tick(); }
  assert.equal(w.comments.filter((c) => c.name === 'Same Person').length, 1);
});

test('a like total is a number and never a name; named likes show once', () => {
  const w = new ChatWall();
  w.add({ kind: 'likesCounted', platform: 'youtube', total: 120 });
  let out = ticks(w, 5);
  assert.equal(out.likes, 120);
  assert.deepEqual(out.likers, []);
  for (let i = 0; i < 9; i++) w.add({ kind: 'like', name: 'Jun', who: 'u1', platform: 'tiktok' });
  out = ticks(w, 5);
  assert.equal(out.likes, 121);
  assert.deepEqual(out.likers.map((t) => [t.name, t.what]), [['Jun', 'like']]);
  // typing it is only a comment: nobody can say here that they liked or subscribed when they didn't
  w.add(say('liked!', 'Bea'));
  w.add(say('subbed', 'Kim'));
  w.add({ kind: 'like', name: 'fuckface', platform: 'tiktok' });
  out = ticks(w, 9);
  assert.equal(out.likes, 122);
  assert.deepEqual(out.likers.map((t) => t.name), ['Jun']);
  assert.deepEqual(out.subs, []);
});

test('subscribers have their own short list, each person once, and no total', () => {
  const w = new ChatWall();
  w.add({ kind: 'follow', name: '@mia-santos', platform: 'youtube' });
  w.add({ kind: 'follow', name: 'Mia Santos', platform: 'youtube' });
  w.add({ kind: 'gift', name: 'Gia', size: 'big', platform: 'youtube' });
  w.add({ kind: 'member', name: 'Max', platform: 'youtube' });
  let out = ticks(w, 5);
  assert.deepEqual(out.subs.map((t) => t.name), ['Max', '@mia-santos']);
  assert.deepEqual([out.gifts.map((t) => t.name), out.likers], [['Gia'], []], 'a gift is not a like');
  for (let i = 0; i < 300; i++) w.add({ kind: 'follow', name: `Sub${i}`, platform: 'youtube' });
  out = ticks(w, 30);
  assert.equal(out.subs.length, 4);
  assert.equal(out.subs[0].name, 'Sub299');
  assert.deepEqual(Object.keys(out).sort(), ['boss', 'camera', 'commands', 'comments', 'cooldown', 'ending', 'events', 'full', 'gifts', 'likers', 'likes', 'look', 'payLine', 'popped', 'quiet', 'subs', 'top', 'viewers', 'vote']);
});

test('real viewers sweep the pretend ones away, and New stream clears everything', () => {
  const w = new ChatWall();
  w.add(say('test hello', 'Fake1', { platform: 'test' }));
  w.add({ kind: 'like', name: 'Fake2', platform: 'test' });
  w.add({ kind: 'follow', name: 'Fake3', platform: 'test' });
  w.add({ kind: 'likesCounted', platform: 'test', total: 25 });
  assert.equal(ticks(w, 3).likes, 26);
  w.add(say('a real hello', 'Real'));
  const out = ticks(w, 3);
  assert.deepEqual([out.comments.map((c) => c.name), out.subs, out.likers, out.likes], [['Real'], [], [], 0]);
  w.clear();
  const { comments, subs, likers, likes } = w.tick();
  assert.deepEqual([comments, subs, likers, likes], [[], [], [], 0]);
});

test('the feed passes on the like total the live has now', () => {
  let link;
  const real = globalThis.WebSocket;
  globalThis.WebSocket = class { constructor() { link = this; } close() {} };
  const got = [];
  const stop = listenToChat('abc', (e) => got.push(e), () => {});
  for (const meta of [40, 43, 42]) link.onmessage({ data: JSON.stringify({ event: 'likes_update', type: 'youtube', videoid: 'v', chatname: '', meta }) });
  stop();
  globalThis.WebSocket = real;
  assert.deepEqual(got.filter((e) => e.kind === 'likesCounted').map((e) => e.total), [40, 43, 42]);
  assert.equal(got.length, 3, 'and nothing else');
});

test('names of gifts that an older version kept among the likes do not come back as likes', () => {
  const w = new ChatWall();
  w.unpack({ at: 1000, comments: [], subs: [], likers: [{ name: 'Gia', what: 'gift' }, { name: 'Jun', what: 'like' }], likes: 1 }, 2000);
  assert.deepEqual([w.show().likers.map((x) => x.name), w.show().gifts], [['Jun'], []]);
});

test('subscribers and gifts also stand in one list of events, every gift again, with its amount', () => {
  const w = new ChatWall();
  const gift = (name, dollars, extra = {}) => ({ ...readMessage({ chatname: name, type: 'youtube', hasDonation: `$${dollars}.00`, event: 'superchat', chatmessage: 'hi' }), ...extra });
  w.add({ kind: 'follow', name: 'Ella', platform: 'youtube' });
  w.add({ kind: 'member', name: 'Max', platform: 'youtube' });
  w.add(gift('Gia', 50));
  w.add(gift('Nico', 5));
  w.add(gift('Nico', 5));
  let out = ticks(w, 5);
  assert.deepEqual(out.events.map((e) => [e.name, e.kind, e.paid]).filter((e) => e[1] === 'gift'), [['Nico', 'gift', '$5'], ['Nico', 'gift', '$5'], ['Gia', 'gift', '$50']]);
  assert.deepEqual(out.events.filter((e) => e.kind !== 'gift').map((e) => [e.name, e.kind]).sort(), [['Ella', 'sub'], ['Max', 'member']]);
  assert.deepEqual(out.top, { name: 'Gia', paid: '$50' });
  // a gift added by hand has no amount, so it is never the top one
  w.add({ kind: 'gift', name: 'Byhand', size: 'party', platform: 'youtube' });
  assert.deepEqual(ticks(w, 2).top, { name: 'Gia', paid: '$50' });
  const again = new ChatWall();
  again.unpack(w.pack());
  assert.deepEqual(again.show().events.map((e) => e.name), w.show().events.map((e) => e.name));
  assert.equal(again.show().top.name, 'Gia');
  // pretend ones go when the first real one comes
  const t = new ChatWall();
  t.add(gift('Fake', 500, { platform: 'test' }));
  assert.equal(ticks(t, 2).top.name, 'Fake');
  t.add(say('hello', 'Real'));
  out = ticks(t, 2);
  assert.deepEqual([out.top, out.events], [null, []]);
});

test('an amount is shown only when it is plainly one', () => {
  for (const [a, b] of [['$5.00', '$5'], ['₱1,250.00', '₱1,250'], ['4,99 €', '4,99 €'], ['CA$10.00', 'CA$10'], ['50 coins', '50 coins'], ['¥1,000', '¥1,000'], ['PHP 250.00', 'PHP 250']]) assert.equal(paidText(a), b, a);
  for (const a of ['', null, 'visit x.example', '<b>hi</b>', 'five dollars', '$5 buy followers', '5'.repeat(40)]) assert.equal(paidText(a), '', String(a));
});

test('hits on the boss don’t push out what people say', () => {
  const w = new ChatWall();
  let now = 1e6;
  w.add({ kind: 'comment', name: 'Mia', text: 'hello from Cebu', platform: 'youtube' }, now);
  w.tick(now);
  for (let i = 0; i < 30; i++) { w.add({ kind: 'comment', name: `Fan${i}`, text: 'pop', platform: 'youtube' }, now); w.tick((now += 1100)); }
  assert.deepEqual(w.show().comments.map((c) => c.name), ['Mia', 'Fan26', 'Fan27', 'Fan28', 'Fan29']);
});
