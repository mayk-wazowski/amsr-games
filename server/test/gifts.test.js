// Gifts are paid for: none may get lost, count twice or stop the game (src/live).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GIFT_LEVELS, LIVE_RULES, LiveQueue, byHand, giftLevel, sizeOf, spotFor } from '../../src/live/liveQueue.js';
import { dollarsOf, readMessage } from '../../src/live/chatFeed.js';
import { Goal, cleanGoal, countsAs } from '../../src/live/goal.js';

const gift = (name, size = 'big', more) => ({ kind: 'gift', name, size, platform: 'youtube', ...more });
const spotsOf = (level) => Object.values(LIVE_RULES.gift[level]).reduce((a, n) => a + n, 0);
const memory = () => { const box = new Map(); return { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }; };
/** Plays the line like the round does, with pretend spots that get popped when the face is full. */
function play(q, turns, { pop = true } = {}) {
  const face = [];
  const seen = [];
  for (let i = 0; i < turns; i++) {
    q.settle(face);
    const show = q.takeSpecial();
    if (show) { seen.push(show); q.specialDone(); continue; }
    if (face.filter((b) => !b.done).length >= 18) { if (pop) face.find((b) => !b.done).done = true; continue; }
    const item = q.next(face.filter((b) => !b.done && b.type === 'giantPimple').length);
    if (!item) { if (pop && face.some((b) => !b.done)) face.find((b) => !b.done).done = true; continue; }
    const b = { type: item.type, done: false };
    face.push(b);
    q.landed(item, b);
    seen.push(item);
  }
  return { face, seen };
}

test('every kind of money, and none at all', () => {
  const usd = (hasDonation, donoValue) => Math.round(dollarsOf({ hasDonation, donoValue }) * 100) / 100;
  for (const [label, want] of [
    ['$5.00', 5], ['US$5', 5], ['5 USD', 5], ['$1,250.00', 1250], ['₱300.00', 5], ['PHP 1,200.00', 20], ['1.250,00 €', 1375], ['€2,50', 2.75], ['£4', 5],
    ['CA$10.00', 7], ['A$10', 7], ['SGD 10', 7], ['¥1,500', 10], ['₩14,000', 10], ['₹850.00', 10], ['Rp160.000', 10], ['RM45.00', 10], ['฿340', 10], ['HK$75.00', 9.6], ['NT$150', 4.65], ['R$15,00', 2.7], ['MX$150.00', 8.25],
    ['₫250.000', 10], ['1 coin', 0.01], ['1,000 coins', 10], ['500 Stars', 5], ['250 bits', 2.5], ['99 Jewels', 0.99], ['1 YouTube Gift', 0], ['zł 20,00', 5.4], ['20,00 zz', 0], ['', 0], [undefined, 0], [null, 0], [true, 0], ['free', 0], [{}, 0],
  ]) assert.equal(usd(label), want, String(label));
  assert.equal(usd('₱300.00', 6.2), 6.2, "the app's own number wins");
  assert.equal(usd('$5.00', 0), 5, 'but not when it failed to work it out');
  for (const bad of ['', null, NaN, 'x', -3, Infinity]) assert.equal(usd('$5.00', bad), 5);
});

test('a paid message without an amount is still a gift', () => {
  for (const event of ['superchat', 'supersticker', 'jeweldonation', 'gift', 'cheer', 'donation']) {
    assert.equal(readMessage({ type: 'youtube', event, chatname: 'Mia', chatmessage: 'hi' }).kind, 'gift', event);
  }
  assert.equal(readMessage({ type: 'youtube', event: 'giftpurchase', chatname: 'Mia', chatmessage: 'Sent 5 Pore Perfect gift memberships' }).size, 'wash');
  assert.equal(readMessage({ type: 'youtube', event: 'giftpurchase', chatname: 'Mia', chatmessage: 'Sent 20 gift memberships' }).size, 'party');
  assert.equal(readMessage({ type: 'youtube', event: 'giftpurchase', chatname: 'Mia', chatmessage: 'Sent 1 gift membership' }).kind, 'member');
  assert.equal(readMessage({ type: 'youtube', event: 'giftpurchase', chatname: 'Mia' }).kind, 'member');
});

test('levels follow the one list', () => {
  assert.deepEqual([0, 0.99, 1, 4.99, 5, 9.99, 10, 5000].map(giftLevel), ['small', 'small', 'big', 'big', 'wash', 'wash', 'party', 'party']);
  for (const g of GIFT_LEVELS) assert.ok(LIVE_RULES.gift[g.level], g.level);
});

test('a huge burst: all 600 gifts are seen, each with its name, and none waits for an hour', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 600; i++) assert.ok(!q.push(gift(`Fan${i}`, ['small', 'big', 'small', 'wash', 'small', 'party'][i % 6])).full);
  const names = new Map();
  const { seen } = play(q, 20000);
  for (const i of seen) for (const n of i.names || [i.by]) names.set(n, (names.get(n) || 0) + 1);
  for (let i = 0; i < 600; i++) assert.ok(names.get(`Fan${i}`) >= 1, `Fan${i}`);
  assert.equal(q.length, 0);
  assert.ok(seen.length < 420, `${seen.length} spots and shows for 600 gifts`);
});

test('a few gifts bring everything they promise', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 8; i++) q.push(gift(`Fan${i}`, ['small', 'big'][i % 2]));
  const { seen } = play(q, 20000);
  for (let i = 0; i < 8; i++) assert.equal(seen.filter((x) => x.by === `Fan${i}`).length, spotsOf(['small', 'big'][i % 2]));
});

test('a new gift shows something soon, however long the line is', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 100; i++) q.push(gift(`Old${i}`));
  play(q, 400);
  q.push(gift('New', 'small'));
  const { seen } = play(q, 260);
  assert.ok(seen.findIndex((i) => i.by === 'New') >= 0);
  // and nobody's batch waits for ever while new gifts keep coming
  const q2 = new LiveQueue();
  q2.push(gift('First'));
  let first = 0;
  for (let i = 0; i < 400; i++) { q2.push(gift(`N${i}`, 'small')); for (let k = 0; k < 2; k++) first += q2.next(0)?.by === 'First'; }
  assert.equal(first, 5);
});

test('restart, another face, a crash in the middle: every unpopped gift comes back once', () => {
  const store = memory();
  const q = new LiveQueue(store);
  q.push(gift('Mia'));
  q.push(gift('Wash', 'wash'));
  const { face } = play(q, 6, { pop: false }); // the wash, its giant one and four spots
  assert.equal(face.length, 5);
  face[0].done = true; // popped
  q.settle([]); // a new round: the old face is gone
  assert.equal(q.items.length, 5);
  q.settle([]);
  assert.equal(q.items.length, 5, 'not twice');
  // a reload while a party plays
  q.push(gift('Jun', 'party'));
  const [b] = play(q, 0).face;
  assert.equal(b, undefined);
  assert.equal(q.takeSpecial().by, 'Jun');
  q.save();
  const again = new LiveQueue(store);
  assert.equal(again.length, 6);
  assert.equal(again.takeSpecial().by, 'Jun');
  again.specialDone(true); // cut short: it plays again
  assert.equal(again.takeSpecial().by, 'Jun');
  again.specialDone();
  assert.equal(again.takeSpecial(), null);
  assert.equal(again.length, 5);
});

test('a party cut short starts over without leaving its first spots behind', () => {
  const store = memory();
  const q = new LiveQueue(store);
  q.push(gift('Jun', 'party'));
  const party = q.takeSpecial();
  for (let i = 0; i < 10; i++) q.landed({ type: 'juicyPimple', by: 'Jun', kind: 'gift', free: false, show: party.show }, { done: false });
  q.save();
  assert.equal(new LiveQueue(store).length, 1);
  q.settle([]);
  q.specialDone(true);
  assert.deepEqual(q.items.map((i) => i.type), ['party']);
  // once it is over, its spots are like any others
  const next = q.takeSpecial();
  const b = { done: false };
  q.landed({ type: 'juicyPimple', by: 'Jun', kind: 'gift', free: false, show: next.show }, b);
  q.specialDone();
  q.settle([]);
  assert.deepEqual(q.items.map((i) => i.type), ['juicyPimple']);
});

test('spots that make way for a party go back in line with their names', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 4; i++) q.push({ kind: 'comment', text: 'pimple', name: `C${i}`, who: `@viewer${i}`, platform: 'youtube' });
  const { face } = play(q, 4, { pop: false });
  q.giveBack(face);
  face.forEach((b) => { b.done = true; });
  q.settle(face);
  assert.deepEqual(q.items.map((i) => i.by).sort(), ['C0', 'C1', 'C2', 'C3']);
});

test('the gift list for the admin page', () => {
  const q = new LiveQueue();
  q.push(gift('Tester', 'big', { platform: 'test' }));
  for (let i = 0; i < 30; i++) q.push(gift(`G${i}`, 'small'));
  let log = q.giftLog();
  assert.equal(log.length, 20);
  assert.deepEqual([log[0].name, log[0].level, log[0].state], ['G29', 'small', 'waiting']);
  play(q, 5000);
  log = q.giftLog();
  assert.ok(log.every((g) => g.state === 'done'));
});

test('the team goal counts, is reached once, and starts again', () => {
  const store = memory();
  const g = new Goal(store);
  assert.equal(g.status.on, false, 'off until the streamer turns it on');
  g.set({ on: true, need: 3, prize: 'wash' });
  assert.equal(g.text, '3 more gifts and the whole face gets washed');
  assert.equal(g.add('likes', 5), false);
  assert.equal(g.add('subs', 5), false);
  assert.equal(g.add('gifts'), false);
  assert.equal(g.add('gifts'), false);
  assert.equal(g.text, '1 more gift and the whole face gets washed');
  assert.equal(new Goal(store).have, 2, 'kept through a reload');
  assert.equal(g.add('gifts'), true);
  assert.equal(g.have, 0);
  g.set({ need: 10 });
  assert.equal(g.add('gifts', 257), true);
  assert.equal(g.have, 7);
  assert.equal(g.add('gifts', 9, true), true, 'pretend gifts fill it too');
  assert.equal(g.have, 7, 'and are gone again');
  g.set({ on: false });
  assert.equal(g.add('gifts', 100), false);
  g.set({ on: true });
  assert.equal(g.have, 7);
  for (const bad of [null, {}, { need: -4 }, { need: 'x' }, { kind: '__proto__', need: 1e99, prize: 5 }]) {
    const c = cleanGoal(bad);
    assert.ok(c.need >= 1 && c.need <= 1000 && c.kind === 'gifts' && c.prize === 'strip', JSON.stringify(c));
  }
  for (const kind of ['subs', 'likes']) {
    assert.equal(cleanGoal({ on: true, kind, need: 5 }).on, false, 'no prize for likes or subscribers');
    store.setItem('poreperfect.live.goal', JSON.stringify({ on: true, kind, need: 5, have: 4, prize: 'party' }));
    assert.deepEqual(new Goal(store).status, { on: false, kind: 'gifts', need: 10, prize: 'strip', have: 0 }, 'also one saved by the old version');
  }
  store.setItem('poreperfect.live.goal', '{oops');
  assert.equal(new Goal(store).state.need, 10);
  assert.deepEqual(['follow', 'member', 'gift', 'like', 'comment', undefined].map(countsAs), [null, null, 'gifts', null, null, null]);
});

test('the controls can add a gift by hand, and nonsense does nothing', () => {
  const q = new LiveQueue();
  assert.equal(q.push(byHand({ kind: 'gift', size: 'party', name: 'Mia' })).said, 'sent a pimple party!');
  for (const name of ['Jun', '', '']) assert.equal(q.push(byHand({ kind: 'member', name })).as, 'member', 'also twice without a name');
  for (const bad of [null, undefined, 5, {}, { kind: 'gift' }, { kind: 'gift', size: 'constructor' }, { kind: 'like' }, { kind: 'follow', name: 'Jun' }]) assert.equal(byHand(bad), null);
  assert.equal(byHand({ kind: 'gift', size: 'big' }).name, 'A viewer');
});

test('the bigger the gift, the bigger its giant one, and a tiny gift brings tiny ones', () => {
  const sizes = [1, 2, 5, 10, 20, 50, 100, 5000].map(sizeOf);
  for (let i = 1; i < sizes.length - 1; i++) assert.ok(sizes[i] > sizes[i - 1] || sizes[i] === 1.8, sizes.join());
  assert.deepEqual([sizeOf(0), sizeOf(NaN), sizeOf(1), sizeOf(1e9)], [0.8, 0.8, 0.8, 1.8]);
  const giant = (worth) => { const q = new LiveQueue(); q.push(gift('Mia', giftLevel(worth), { worth })); const w = q.takeSpecial(); if (w) q.specialDone(); return q.items.find((i) => i.type === 'giantPimple')?.size ?? w?.size; };
  assert.ok(giant(1) < giant(4) && giant(4) < giant(5) && giant(5) < giant(9) && giant(9) < giant(10) && giant(10) < giant(50), 'also after a face wash and in a party');
  const q = new LiveQueue();
  const said = q.push(gift('Leo', 'small', { worth: 0.5 }));
  assert.ok(said.mini && q.items.length === 3 && q.items.every((i) => i.mini && !i.size));
  assert.ok(!spotFor(q.items[0])[0].size && spotFor(q.items[0])[0].mini);
  // several people share one wash: one giant one with their names, as big as the biggest of the gifts
  const many = new LiveQueue();
  for (let i = 0; i < 12; i++) many.push(gift(`W${i}`, 'wash', { worth: 5 + i / 3 }));
  many.closed = true;
  const show = many.takeSpecial();
  assert.equal(show.size, sizeOf(5 + 11 / 3));
});

test('with chat commands off only gifts and members bring something', () => {
  const q = new LiveQueue();
  q.commands = false;
  assert.deepEqual(q.push({ kind: 'comment', name: 'Ana', text: 'pimple', who: '@ana', platform: 'youtube' }), { ignored: 'off' });
  assert.equal(q.push({ kind: 'comment', name: 'Ana', text: 'hello', who: '@ana', platform: 'youtube' }), null);
  assert.equal(q.length, 0);
  assert.ok(q.push(gift('Mia')).big && q.push({ kind: 'member', name: 'Max', platform: 'youtube' }).big);
  q.commands = true;
  assert.ok(q.push({ kind: 'comment', name: 'Ana', text: 'pimple', who: '@ana', platform: 'youtube' }).name, 'nobody has to wait for what did not count');
});
