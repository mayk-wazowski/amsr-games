// What Social Stream Ninja really sends for YouTube, fed through the same link the stream uses. The shapes follow its
// own code, read on 27 December 2026: socialstream.ninja/sources/youtube.js (the open chat page) and
// socialstream.ninja/docs/event-reference (its YouTube API mode). Nothing here talks to a real stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveQueue, accountOf } from '../../src/live/liveQueue.js';
import { listenToChat, readMessage } from '../../src/live/chatFeed.js';
import { ChatWall } from '../../src/live/chatWall.js';

const T = 1_800_000_000_000;
const UC = (n) => `UC${String(n).padStart(22, '0')}`;
/** The open chat page: no userid and no donoValue ever; the app gives every message a number of its own on the way. */
let count = 0;
const page = (chatname, more) => ({ chatname, nameColor: '', chatbadges: '', backgroundColor: '', textColor: '', chatmessage: '', chatimg: 'https://yt4.example/a=s64', hasDonation: '', membership: '', subtitle: '', textonly: false, type: 'youtube', videoid: 'abcdefghijk', sourceName: 'My channel', id: ++count, meta: { messageId: `ChwKGkNL${++count}` }, ...more });
const api = (chatname, n, more) => ({ ...page(chatname, { userid: UC(n), ...more }), meta: { messageId: `LCC.${++count}`, youtubeApi: true, ...more?.meta } });
const emoji = (alt) => `<img class="regular-emote" src="https://fonts.gstatic.com/s/e/notoemoji/15.1/1f602/72.png" alt="${alt}" title="${alt}">`;

/** The whole way in: link, line and the comments beside the game, as in LiveLayer.jsx. */
function stream(t) {
  const real = globalThis.WebSocket;
  const links = [];
  globalThis.WebSocket = class { constructor(url) { this.url = url; links.push(this); } close() {} };
  const q = new LiveQueue();
  const wall = new ChatWall();
  const now = { at: T };
  const said = [];
  const stop = listenToChat('abc', (e) => {
    const s = q.push(e, now.at);
    said.push(s);
    if (s?.ignored !== 'cooldown') wall.add(e);
  }, () => {});
  t.after(() => { stop(); globalThis.WebSocket = real; });
  const send = (m) => links.at(-1).onmessage({ data: typeof m === 'string' ? m : JSON.stringify(m) });
  /** What one message put in the line. */
  const adds = (m) => {
    const before = new Set(q.items);
    send(m);
    const n = {};
    for (const i of q.items) if (!before.has(i)) n[i.type] = (n[i.type] || 0) + 1;
    return Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', ');
  };
  const shown = () => { for (let i = 0; i < 60; i++) wall.tick(); return wall.show(); };
  return { q, wall, now, said, send, adds, shown, links };
}
const SMALL = 'juicyPimple 2, blackhead 2';
const BIG = 'giantPimple 1, juicyPimple 4, blackhead 4';
const MEMBER = 'giantPimple 1, noseCongestion 1';

test('older handles that begin with a line or a dot are accounts too, like the real @_vector_', (t) => {
  const { adds, said } = stream(t);
  for (const name of ['@_vector_', '@-jun-', '@.kim', '@·bea', '@__99']) {
    assert.equal(adds(page(name, { chatmessage: 'pimple' })), 'juicyPimple 1', name);
    adds(page(name.toUpperCase(), { chatmessage: 'pimple' }));
    assert.equal(said.at(-1).ignored, 'cooldown', `${name} waits like anyone`);
  }
  for (const name of ['@', '@_', '@--', '@._.', '_vector_', '@_ vector']) assert.equal(accountOf({ platform: 'youtube', name }).handle, '', name);
});

test('gifted memberships: the app’s own number counts, not a number in the giver’s name', (t) => {
  const { adds } = stream(t);
  const gave = (name, giftCount, chatmessage, more) => page(name, { event: 'giftpurchase', membership: 'gift_giver', giftCount, chatmessage, subtitle: `${giftCount} Membership${giftCount > 1 ? 's' : ''}`, ...more });
  assert.equal(adds(gave('@mia-99', 1, '@mia-99 gifted 1 membership')), MEMBER, 'one is one, not 99');
  assert.equal(adds(gave('@jun.10', 5, '@jun.10 gifted 5 memberships')), 'wash 1');
  assert.equal(adds(gave('@bea', 20, 'Sent 20 My channel gift memberships')), 'party 1');
  assert.equal(adds(gave('@bea', 1, 'Sent 1 My channel gift membership')), MEMBER);
  assert.equal(adds(api('@kim', 4, { event: 'giftpurchase', membership: 'gift_giver', giftCount: 10, chatmessage: '', subtitle: 'Level 3' })), 'party 1', 'the API mode, whose message can be empty');
});

test('a gift bomb of 50 memberships is one gift: those who get one add nothing', (t) => {
  const { adds, q, shown } = stream(t);
  assert.equal(adds(page('@rich', { event: 'giftpurchase', membership: 'gift_giver', giftCount: 50, chatmessage: 'Sent 50 My channel gift memberships', subtitle: '50 Memberships' })), 'party 1');
  for (let i = 0; i < 50; i++) assert.equal(adds(page(`@lucky${i}`, { event: 'giftredemption', membership: 'MEMBERSHIP', chatmessage: 'was gifted a membership by @rich', subtitle: 'Gifted by @rich' })), '');
  assert.equal(q.gifts.length, 1);
  assert.deepEqual(shown().likers.map((x) => x.name), ['@rich']);
});

test('a member’s milestone message is a comment, whatever the app calls it', (t) => {
  const { adds, shown } = stream(t);
  assert.equal(adds(page('@max', { event: 'membershiprenewal', membership: 'MEMBERSHIP', subtitle: '6 months', chatmessage: 'six months of popping' })), '');
  assert.equal(adds(page('@ana', { event: 'membermilestone', membership: 'MEMBERSHIP', subtitle: '6 months', chatmessage: 'pimple' })), 'juicyPimple 1');
  assert.equal(adds(page('@eva', { event: 'membershiprenewal', membership: 'MEMBERSHIP', chatmessage: 'giant' })), 'giantPimple 1');
  assert.ok(shown().comments.some((c) => c.name === '@max' && c.text === 'six months of popping'));
});

test('emoji come as pictures: they show beside the game and don’t spoil a command', (t) => {
  const { adds, shown } = stream(t);
  assert.equal(adds(page('@mia', { chatmessage: `pimple ${emoji('😍')}${emoji('👩🏽‍🚀')}` })), 'juicyPimple 1');
  assert.equal(adds(page('@jun', { chatmessage: `blackhead${emoji('😂').repeat(80)}` })), 'blackhead 1', 'also with a whole row of them');
  adds(page('@bea', { chatmessage: `so good ${emoji('❤️')}` }));
  adds(page('@kim', { chatmessage: emoji('😂').repeat(3) }));
  adds(page('@ana', { chatmessage: `hi ${emoji(':_channelwave:')}${emoji('fuck')} all` })); // a channel's own emoji has only a code
  const text = Object.fromEntries(shown().comments.map((c) => [c.name, c.text]));
  assert.equal(text['@bea'], 'so good ❤️');
  assert.equal(text['@kim'].replace(/\s/g, ''), '😂😂😂');
  assert.equal(text['@ana'], 'hi all');
});

test('every other thing the open chat page sends', (t) => {
  const { adds } = stream(t);
  assert.equal(adds(page('@gia', { event: 'superchat', chatmessage: 'love this', hasDonation: '₱250.00' })), BIG);
  assert.equal(adds(page('@gia', { event: 'superchat', hasDonation: 'PHP\u00a01,200.00' })), 'party 1');
  assert.equal(adds(page('@gia', { event: 'superchat', hasDonation: 'DONATION' })), SMALL, 'the app found no amount');
  assert.equal(adds(page('@gus', { event: 'supersticker', contentimg: 'https://x.example/s.png', hasDonation: '₱25.00' })), SMALL);
  assert.equal(adds(page('@joy', { event: 'jeweldonation', hasDonation: '300 Jewels', subtitle: 'Heart', meta: { messageId: 'j1', youtubeGift: { jewelsAmount: 300 } } })), BIG);
  assert.equal(adds(page('@joy', { event: 'jeweldonation', hasDonation: '1 YouTube Gift', meta: { youtubeGift: {} } })), SMALL);
  assert.equal(adds(page('@new', { event: 'sponsorship', membership: 'MEMBERSHIP', chatmessage: 'Welcome to My channel!' })), MEMBER);
  assert.equal(adds(page('@up', { event: 'resub', membership: 'MEMBERSHIP', chatmessage: 'Upgraded membership to Gold' })), MEMBER);
  assert.equal(adds(page('@short', { type: 'youtubeshorts', chatmessage: 'GIANT!' })), 'giantPimple 1');
  assert.equal(adds(page('@mod', { mod: true, member: true, membership: 'MEMBERSHIP', chatmessage: 'pimple' })), 'juicyPimple 1');
  for (const m of [
    page('raider', { event: 'redirect', chatmessage: 'and their viewers just joined' }), page('', { event: 'viewer_update', meta: 12 }), page('', { event: 'reaction', chatmessage: '❤' }),
    { delete: { type: 'youtube', meta: { messageId: 'x' } } }, { delete: { type: 'youtube', chatname: '@mia', id: 4 } }, { action: 'clear' }, { callback: { get: '1', result: true } }, { pin: 3 }, { queue: 2 }, { mid: 4 }, { deleteMessage: 7 },
  ]) assert.equal(adds(m), '', JSON.stringify(m));
});

test('YouTube Studio and the pop-out chat open together: one message, one pimple, one gift', (t) => {
  const { adds, shown } = stream(t);
  for (const more of [{ chatmessage: 'pimple' }, { event: 'superchat', chatmessage: 'hi', hasDonation: '₱250.00' }, { event: 'giftpurchase', giftCount: 5, chatmessage: 'Sent 5 My channel gift memberships' }]) {
    const one = page('@mia', more);
    assert.notEqual(adds(one), '');
    assert.equal(adds({ ...one, id: one.id + 1000, chatimg: 'https://other.example/a' }), '', 'YouTube’s own message ID is the same in both');
  }
  assert.equal(shown().comments.length, 1);
});

test('nonsense in any field stops nothing, and the next viewer still gets a pimple', (t) => {
  const { send, adds, wall, q } = stream(t);
  const odd = [null, 0, -1, 5, 1e308, true, '', ' ', [], [1, [2]], {}, { a: 1 }, '__proto__', 'constructor', 'toString', '\u202e\u200b\u2066', 'أهلا @mia', '💥'.repeat(3000), 'x'.repeat(200000), '<'.repeat(20000), '<img alt="'.repeat(2000)];
  const from = performance.now();
  for (const field of ['chatname', 'chatmessage', 'userid', 'username', 'type', 'event', 'hasDonation', 'donoValue', 'membership', 'subtitle', 'giftCount', 'meta', 'id', 'bot', 'videoid', 'sourceName', 'textonly']) {
    for (const value of odd) for (const event of ['', 'superchat', 'giftpurchase', 'new_follower', 'likes_update']) send({ ...page('@odd', { event, chatmessage: 'pimple' }), [field]: value });
  }
  for (const key of ['messageId', 'channelId', 'giftCount', 'count', 'subscribers', 'tiktokGiftStreakId']) for (const value of [...odd, [null, 5, {}, { title: 5 }]]) for (const event of ['', 'giftpurchase', 'new_follower']) send(page('@odd', { event, chatmessage: 'pimple', meta: { [key]: value } }));
  for (const raw of ['[[]]', '"pimple"', 'true', '[{"chatname":"@a","chatmessage":"pimple"}]', '\u0000', '{"__proto__":{"chatname":"@evil"}}', '{'.repeat(50000)]) send(raw);
  assert.ok(performance.now() - from < 8000, `${performance.now() - from} ms`);
  for (let i = 0; i < 50; i++) wall.tick();
  assert.ok(wall.show().comments.every((c) => typeof c.text === 'string' && c.name.length <= 20));
  assert.equal({}.chatname, undefined);
  q.newStream();
  assert.equal(adds(page('@after', { chatmessage: 'pimple' })), 'juicyPimple 1');
  for (const name of ['__proto__', 'constructor', '@constructor', '@__proto__']) adds(page(name, { event: 'superchat', hasDonation: '$1.00' }));
  assert.equal(q.gifts.length, 4);
});

test('2,000 new members at once: every spot promised is there, and it is quick', (t) => {
  const { send, said, q } = stream(t);
  const from = performance.now();
  for (let i = 0; i < 2000; i++) send(page(`@fan-${i}`, { event: 'sponsorship', membership: 'MEMBERSHIP', chatmessage: 'Welcome to My channel!' }));
  assert.ok(performance.now() - from < 3000, `${performance.now() - from} ms`);
  assert.equal(q.length, 2 * said.filter((s) => !s.full).length);
  assert.equal(said.length, 2000);
});
