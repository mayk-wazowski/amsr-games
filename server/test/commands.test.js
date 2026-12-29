// The chat commands of the Live round (src/live): who may add a pimple, how often, and what never does anything.
// Every event is made up here; nothing talks to a real stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COOLDOWN, Inbox, LiveQueue, accountOf, cleanCooldown, inWords, readCommand } from '../../src/live/liveQueue.js';
import { likeTotal, listenToChat, readMessage } from '../../src/live/chatFeed.js';
import { ChatWall, commentOnScreen } from '../../src/live/chatWall.js';
import { nameOnScreen } from '../../src/live/viewerNames.js';
import { headline, whoIsWho } from '../../src/live/checks.js';
import { TESTS, pretend } from '../../src/live/tests.js';

const UC = (n) => `UC${String(n).padStart(22, '0')}`;
const T = 1_800_000_000_000;
const say = (text, n = 1, more) => ({ kind: 'comment', text, name: `Viewer ${n}`, who: UC(n), platform: 'youtube', ...more });
const types = (q) => q.items.map((i) => i.type);
const memory = () => { const box = new Map(); return { box, getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }; };

/** A pretend chat server. links: every link the game opened, newest last. */
function chat(t) {
  const real = globalThis.WebSocket;
  const links = [];
  globalThis.WebSocket = class {
    constructor() { this.readyState = 1; links.push(this); }
    close() { this.readyState = 3; this.onclose?.(); }
  };
  t.after(() => { globalThis.WebSocket = real; });
  let id = 0;
  const pack = (m) => JSON.stringify({ id: ++id, type: 'youtube', chatbadges: '', event: false, textonly: true, ...m });
  return { links, pack, send: (m) => links.at(-1).onmessage({ data: typeof m === 'string' ? m : pack(m) }) };
}

test('the three commands, each with the viewer’s name on it', () => {
  const q = new LiveQueue();
  assert.deepEqual(q.push(say('pimple', 1), T), { name: 'Viewer 1', said: 'added a pimple!', big: false, as: 'comment' });
  assert.equal(q.push(say('blackhead', 2), T).said, 'added a blackhead!');
  assert.equal(q.push(say('giant', 3), T).said, 'added a giant pimple!');
  assert.deepEqual(q.items.map((i) => [i.type, i.by]), [['juicyPimple', 'Viewer 1'], ['blackhead', 'Viewer 2'], ['giantPimple', 'Viewer 3']]);
});

test('a command is the word alone; anything else is just a comment', () => {
  for (const [text, want] of [
    ['pimple', 'pimple'], ['Pimple', 'pimple'], ['  GIANT  ', 'giant'], ['!blackhead', 'blackhead'], ['/giant', 'giant'], ['pimple!!!', 'pimple'], ['giant 😍🔥', 'giant'], ['“pimple”', 'pimple'], ['ｐｉｍｐｌｅ', 'pimple'], ['pim\u200bple', 'pimple'],
  ]) assert.equal(readCommand(text), want, text);
  for (const text of [
    '', ' ', null, undefined, 5, {}, 'pimples', 'pimpel', 'blackheads please', 'black head', 'giant pimple', 'pimple pimple pimple', 'pimple giant', 'p.i.m.p.l.e', '1 pimple', 'pimple x100', 'I hate pimples', 'liked', 'subbed', 'subscribe', 'constructor', '__proto__', 'toString', 'pimple '.repeat(5000), '!'.repeat(300) + 'pimple',
  ]) assert.equal(readCommand(text), null, String(text).slice(0, 40));
});

test('rapid repeated commands: only the first counts, whatever the command', () => {
  const q = new LiveQueue();
  assert.ok(q.push(say('pimple'), T).said);
  for (let i = 1; i < 300; i++) assert.deepEqual(q.push(say(['pimple', 'blackhead', 'giant'][i % 3]), T + i * 99), { ignored: 'cooldown' });
  assert.deepEqual(types(q), ['juicyPimple']);
});

test('the cooldown ends on time: 30 seconds after a pimple or blackhead, 60 after a giant', () => {
  assert.deepEqual(COOLDOWN, { regular: 30, giant: 60 });
  const q = new LiveQueue();
  assert.ok(q.push(say('blackhead'), T).said);
  assert.equal(q.push(say('giant'), T + 29_999).ignored, 'cooldown');
  assert.ok(q.push(say('giant'), T + 30_000).said, 'a try during the wait doesn’t make it longer');
  assert.equal(q.push(say('pimple'), T + 60_001).ignored, 'cooldown', 'after a giant it is 60');
  assert.equal(q.push(say('pimple'), T + 89_999).ignored, 'cooldown');
  assert.ok(q.push(say('pimple'), T + 90_000).said);
  assert.deepEqual(types(q), ['blackhead', 'giantPimple', 'juicyPimple']);
});

test('the streamer can change the cooldowns, and nonsense changes nothing', () => {
  const q = new LiveQueue();
  q.cooldown = cleanCooldown({ regular: 15, giant: 120 });
  q.push(say('pimple'), T);
  assert.ok(q.push(say('giant'), T + 15_000).said);
  assert.equal(q.push(say('pimple'), T + 134_999).ignored, 'cooldown');
  assert.ok(q.push(say('pimple'), T + 135_000).said);
  assert.deepEqual(cleanCooldown({ giant: 90 }, { regular: 45, giant: 60 }), { regular: 45, giant: 90 }, 'one at a time');
  for (const bad of [null, undefined, 5, {}, { regular: 0, giant: -4 }, { regular: 'x', giant: NaN }, { regular: null, giant: [] }, { regular: true, giant: {} }]) assert.deepEqual(cleanCooldown(bad), COOLDOWN, JSON.stringify(bad));
  assert.deepEqual(cleanCooldown({ regular: 1, giant: 1e9 }), { regular: 5, giant: 600 });
  assert.deepEqual([30, 60, 90, 120, 300].map(inWords), ['30 seconds', '60 seconds', '90 seconds', '2 minutes', '5 minutes']);
});

test('a computer clock that is set back locks nobody out', () => {
  const q = new LiveQueue();
  q.push(say('pimple'), T);
  assert.ok(q.push(say('pimple'), T - 3600e3).said);
});

test('viewers are told apart by their account, not by their name', () => {
  const q = new LiveQueue();
  assert.ok(q.push(say('pimple', 1, { name: 'Juan' }), T).said);
  assert.ok(q.push(say('pimple', 2, { name: 'Juan' }), T).said, 'another Juan has his own turn');
  assert.equal(q.push(say('pimple', 1, { name: 'New name, same person' }), T + 1000).ignored, 'cooldown');
  assert.ok(q.push(say('pimple', 1, { platform: 'tiktok' }), T).said, 'the same number on another platform is somebody else');
  assert.equal(q.length, 3);
});

test('a plain name is not an account: such a command is left out, unless the streamer lets names in', () => {
  const q = new LiveQueue();
  for (const who of [undefined, null, '', '  ', 'Mia', 'UCshort', UC(1).slice(0, 20)]) assert.deepEqual(q.push(say('pimple', 1, { who, name: 'Mia' }), T), { ignored: 'noid' }, String(who));
  for (const name of ['mia@santos', '@', '@ mia', '@mia santos', '@@mia', '@-', 'mia-santos', '@<b>']) assert.deepEqual(q.push(say('pimple', 1, { who: '', name }), T), { ignored: 'noid' }, name);
  assert.equal(q.length, 0);
  assert.deepEqual(accountOf({ platform: 'tiktok', who: 'mia', name: '@mia' }), { id: 'mia', handle: '' }, 'a handle says something on YouTube only');
  assert.deepEqual(accountOf({ platform: 'facebook', name: '@mia' }), { id: '', handle: '' });
  q.byName = true;
  assert.ok(q.push(say('pimple', 1, { who: '', name: 'Mia Santos' }), T).said);
  assert.equal(q.push(say('giant', 1, { who: '', name: 'mia  santos' }), T + 1).ignored, 'cooldown');
  assert.ok(q.push(say('pimple', 7, { name: 'Mia Santos' }), T).said, 'someone with an ID is never held up by a name');
});

// ---- the two ways Social Stream Ninja reads YouTube, with messages shaped like its own code makes them
/** sources/youtube.js, the open chat page: no userid, the name is the @handle, YouTube's message ID in meta. */
const pageMode = (chatname, chatmessage, messageId, more) => ({ chatname, nameColor: '', chatbadges: '', backgroundColor: '', textColor: '', chatmessage, chatimg: 'https://yt4.example/a.jpg', hasDonation: '', membership: '', contentimg: '', textonly: false, type: 'youtube', videoid: 'abcdefghijk', event: '', meta: { messageId }, ...more });
/** sources/websocket/youtube.html, the YouTube API mode: the channel ID as userid. */
const apiMode = (chatname, userid, chatmessage, messageId, more) => ({ chatname, userid, chatmessage, chatimg: 'https://yt4.example/a.jpg', chatbadges: '', hasDonation: '', membership: '', textonly: false, type: 'youtube', videoid: 'abcdefghijk', event: '', meta: { messageId, youtubeApi: true, plainText: chatmessage }, ...more });
function live(t) {
  const { send } = chat(t);
  const q = new LiveQueue();
  const now = { at: T };
  const said = [];
  t.after(listenToChat('abc', (e) => said.push(q.push(e, now.at)), () => {}));
  return { q, now, said, send };
}

test('the usual way, the open chat page: the @handle is the account', (t) => {
  const { q, now, said, send } = live(t);
  send(pageMode('@mia-santos', 'pimple', 'ChwKGkNL1'));
  assert.equal(said.at(-1).said, 'added a pimple!');
  send(pageMode('@mia-santos', 'pimple', 'ChwKGkNL1'));
  assert.equal(said.length, 1, 'the same message again never gets as far as the line');
  send(pageMode('@Mia-Santos', 'giant', 'ChwKGkNL2'));
  assert.equal(said.at(-1).ignored, 'cooldown', 'capital letters make no other handle');
  for (const [i, other] of ['@mia_santos', '@miasantos', '@mia.santos', '@mia-santos1', '@ミア', '@миа', '@jo'].entries()) {
    send(pageMode(other, 'blackhead', `other-${i}`));
    assert.ok(said.at(-1).said, `${other} is somebody else`);
  }
  now.at += 30_000;
  send(pageMode('@mia-santos', 'giant', 'ChwKGkNL3', { type: 'youtubeshorts' }));
  assert.ok(said.at(-1).said);
  now.at += 59_999;
  send(pageMode('@mia-santos', 'pimple', 'ChwKGkNL4'));
  assert.equal(said.at(-1).ignored, 'cooldown');
  now.at += 1;
  send(pageMode('@mia-santos', 'pimple', 'ChwKGkNL5'));
  assert.ok(said.at(-1).said);
  now.at += 3600e3;
  send(pageMode('@mia-santos', 'pimple', 'ChwKGkNL5'));
  assert.equal(q.length, 10, 'an old message that comes again after a reload adds nothing');
  send(pageMode('Mia Santos', 'pimple', 'ChwKGkNL6'));
  assert.equal(said.at(-1).ignored, 'noid');
});

test('the YouTube API mode: the channel ID is the account, whatever the name', (t) => {
  const { q, now, said, send } = live(t);
  send(apiMode('Mia Santos', UC(1), 'giant', 'LCC.1'));
  assert.ok(said.at(-1).said);
  send(apiMode('Mia Santos', UC(1), 'giant', 'LCC.1'));
  assert.equal(said.length, 1);
  send(apiMode('Mia renamed', UC(1), 'pimple', 'LCC.2'));
  assert.equal(said.at(-1).ignored, 'cooldown');
  send(apiMode('Mia Santos', UC(2), 'pimple', 'LCC.3'));
  assert.ok(said.at(-1).said, 'another channel with the same name');
  now.at += 60_000;
  send(apiMode('Mia Santos', UC(1), 'pimple', 'LCC.4'));
  assert.ok(said.at(-1).said);
  assert.equal(q.length, 3);
});

test('one viewer seen both ways gets one turn, in either order', (t) => {
  for (const order of ['page', 'api']) {
    const { q, now, said, send } = live(t);
    const two = [() => send(pageMode('@mia', 'pimple', `p-${order}`)), () => send(apiMode('@Mia', UC(1), 'pimple', `a-${order}`))];
    if (order === 'api') two.reverse();
    two.forEach((go) => go());
    assert.deepEqual([q.length, said.at(-1).ignored], [1, 'cooldown'], order);
    // from now on they are one viewer: also when a later turn starts on the other side
    now.at += 30_000;
    two.reverse();
    send(order === 'api' ? pageMode('@mia', 'giant', 'p2') : apiMode('@mia', UC(1), 'giant', 'a2'));
    assert.equal(q.length, 2);
    now.at += 59_000;
    send(order === 'api' ? apiMode('@mia', UC(1), 'pimple', 'a3') : pageMode('@mia', 'pimple', 'p3'));
    assert.equal(said.at(-1).ignored, 'cooldown');
  }
});

test('a username with the handle in it links the two as well, and a copied @name can’t hold up another channel', () => {
  const q = new LiveQueue();
  assert.ok(q.push(readMessage(apiMode('Mia Santos', UC(1), 'pimple', 'a', { username: '@mia' })), T).said);
  assert.equal(q.push(readMessage(pageMode('@mia', 'pimple', 'b')), T + 1).ignored, 'cooldown');
  assert.ok(q.push(readMessage(apiMode('@mia', UC(2), 'pimple', 'c')), T + 2).said, 'another channel ID is another viewer');
  assert.equal(q.push(readMessage(apiMode('@mia', UC(1), 'pimple', 'd')), T + 3).ignored, 'cooldown');
});

test('the cooldown by handle and the link between the two survive a restart', () => {
  const store = memory();
  const now = Date.now();
  const q = new LiveQueue(store);
  q.push(readMessage(apiMode('@mia', UC(1), 'giant', 'a')), now);
  q.save();
  const again = new LiveQueue(store);
  assert.equal(again.push(readMessage(pageMode('@mia', 'pimple', 'b')), now + 1000).ignored, 'cooldown');
  assert.ok(again.push(readMessage(apiMode('@mia', UC(2), 'pimple', 'c')), now + 1000).said);
  clearTimeout(q.saving);
  clearTimeout(again.saving);
});

test('a burst from the open chat page: 5,000 handles, and the line keeps its cap', (t) => {
  const { q, said, send } = live(t);
  for (let i = 0; i < 5000; i++) send(pageMode(`@fan-${i % 2500}`, 'pimple', `m${i}`));
  assert.equal(q.length, 30);
  assert.equal(said.filter((x) => x.said).length, 30);
  assert.equal(said.filter((x) => x.ignored === 'noid').length, 0);
});


test('the controls say how viewers are told apart, and warn only when nothing tells', () => {
  const none = { id: 0, handle: 0, other: 0, none: 0 };
  const st = (told, more) => ({ state: 'ok', fps: 60, sound: 'on', linked: true, chat: 'on', heard: 1, told: { ...none, ...told }, ...more });
  const at = (s) => headline({ relay: 'on', stages: [{ id: 'a', seen: 0, status: s }] });
  assert.match(at(st({ none: 1 })).title, /without an account/);
  assert.equal(whoIsWho(st({ none: 1 })).tone, 'bad');
  for (const fine of [{}, { id: 3 }, { handle: 3 }, { other: 2 }, { handle: 5, none: 1 }]) assert.equal(at(st(fine)).tone, 'ok', JSON.stringify(fine));
  assert.equal(at(st({ none: 9 }, { byName: true })).tone, 'ok');
  assert.match(whoIsWho(st({ id: 3 })).text, /channel ID/);
  assert.match(whoIsWho(st({ handle: 3, none: 1 })).text, /@handle. That works/);
  assert.match(whoIsWho(st({ id: 3, handle: 1 })).text, /two ways at once/);
  assert.match(whoIsWho(st({ none: 3 }, { byName: true })).text, /By name only/);
  for (const nothing of [null, {}, st({})]) assert.equal(whoIsWho(nothing).tone, 'wait');
});


test('duplicate events count once, also after the cooldown and with the app’s own number changed', (t) => {
  const { send, pack } = chat(t);
  const q = new LiveQueue();
  let now = T;
  t.after(listenToChat('abc', (e) => q.push(e, now), () => {}));
  const same = pack({ chatname: 'Mia', userid: UC(1), chatmessage: 'pimple' });
  for (let i = 0; i < 50; i++) send(same);
  assert.equal(q.length, 1);
  now += 3600e3;
  send(same);
  assert.equal(q.length, 1, 'an hour later it is still the same message');
  const native = { chatname: 'Jun', userid: UC(2), chatmessage: 'giant', meta: { messageId: 'yt-1' } };
  send(native);
  now += 3600e3;
  send(native); // pack() gives it a new number, but YouTube's own is the same
  assert.equal(q.length, 2);
  for (let i = 0; i < 2500; i++) send({ chatname: `Fan${i}`, userid: UC(100 + i), chatmessage: 'hello' });
  send(same);
  assert.equal(q.length, 2, 'also with 2,500 other messages in between');
});

test('bots and automatic messages add nothing', (t) => {
  const { send } = chat(t);
  const q = new LiveQueue();
  t.after(listenToChat('abc', (e) => q.push(e, T), () => {}));
  let n = 0;
  const bot = (m) => send({ userid: UC(++n), chatmessage: 'pimple', ...m });
  for (const chatname of ['Nightbot', '@nightbot', 'StreamElements', 'Stream Labs', 'Sery_Bot', 'Moobot']) bot({ chatname });
  bot({ chatname: 'Helper', bot: true });
  bot({ chatname: 'My channel', username: 'streamlabs' });
  bot({ chatname: 'Sys', event: 'joined' });
  bot({ chatname: 'Sys', event: true });
  assert.equal(q.length, 0);
  bot({ chatname: 'Abbot Robot' }); // a person
  assert.equal(q.length, 1);
});

test('likes, subscribers and follows are shown and never do anything in the game', (t) => {
  const { send } = chat(t);
  const q = new LiveQueue();
  const w = new ChatWall();
  t.after(listenToChat('abc', (e) => { w.add(e); assert.equal(q.push(e, T), null, e.kind); }, () => {}));
  send({ event: 'likes_update', chatname: '', videoid: 'v', meta: 40 });
  send({ event: 'likes_update', chatname: '', videoid: 'v', meta: 5000 });
  send({ event: 'new_follower', chatname: 'Nico', meta: { channelId: UC(5), title: 'Nico' } });
  send({ event: 'new_follower', chatname: 'Fan', meta: { grouped: true, subscribers: Array.from({ length: 40 }, (_, i) => ({ channelId: UC(100 + i), title: `Fan${i}` })) } });
  send({ event: 'subscribe', chatname: 'Mia', userid: UC(6) });
  for (let i = 0; i < 20; i++) send({ type: 'tiktok', event: 'liked', chatname: 'Jun', userid: '7' });
  send({ type: 'tiktok', event: 'followed', chatname: 'Jun', userid: '7' });
  for (const text of ['liked', 'subbed', 'followed', 'subscribed!', 'like', 'nag like na']) send({ chatname: 'Bea', userid: UC(8), chatmessage: text });
  assert.equal(q.length, 0);
  for (let i = 0; i < 40; i++) w.tick();
  const { likes, subs, likers } = w.show();
  assert.equal(likes, 5001);
  assert.ok(subs.length && !subs.some((x) => x.name === 'Bea') && !likers.some((x) => x.name === 'Bea'), 'typing it claims nothing');
});

test('staying for many turns gives no extra', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 25; i++) q.push(say('pimple'), T + i * 30_000);
  assert.deepEqual([...new Set(types(q))], ['juicyPimple']);
});

test('a like total is a number or nothing', () => {
  const total = (meta, more) => likeTotal({ type: 'youtube', event: 'likes_update', meta, ...more });
  assert.deepEqual([40, '41', 0].map((n) => total(n)), [40, 41, 0]);
  for (const bad of [-1, 1.5, 'many', null, undefined, '', {}, NaN]) assert.equal(total(bad), null, String(bad));
  assert.equal(total(5, { type: 'tiktok' }), null);
  assert.equal(likeTotal(null), null);
});

test('rude names, look-alike letters and adverts become “A viewer”, and the pimple still lands', () => {
  const rude = ['Fuck You', 'f.u.c.k', 'F U C K', 'fuuuck', 'sh1t', 'fu\u200bck', 'fuсk' /* Cyrillic c */, 'ѕhit', 'рussy', 'dісk', 'ｆｕｃｋ', '𝓯𝓾𝓬𝓴', 'TanginaMo', 'Hurensohn', 'pendejo', 'madarchod', 'сука', 'Bobo mo', 'kill yourself', 'I will kill you', 'go die', 'free-coins.com', 'www.spam.example', 'my site dot com', 'https://x.example'];
  const q = new LiveQueue();
  rude.forEach((name, i) => {
    assert.equal(nameOnScreen(name), 'A viewer', name);
    assert.equal(q.push(say('pimple', i + 1, { name }), T).name, 'A viewer');
  });
  assert.ok(q.items.every((i) => i.by === 'A viewer'));
  for (const name of ['Cassandra', 'Vergara', 'Computer Joe', 'Николай', 'Ελένη', 'José', 'Zoë', 'Bobo', 'J.Me', 'mia.santos', 'Dr. Lee', 'Will Killian', 'Go Diego', '山田', 'Ağa']) assert.equal(nameOnScreen(name), name, name);
  for (const text of ['kill yourself', 'go die', 'ang tanga mo', 'mamatay ka na', 'fuсk this', 'i’ll kill you'.replace('’', "'")]) assert.equal(commentOnScreen(text), '', text);
  for (const text of ['that killed me lol', 'this is to die for', 'go diet', 'pimple']) assert.equal(commentOnScreen(text), text, text);
});

test('names never carry code or hidden characters to the screen', () => {
  const m = readMessage({ type: 'youtube', chatname: '<img src=x onerror=alert(1)>Mia\u202e', userid: UC(1), chatmessage: 'pimple' });
  const q = new LiveQueue();
  q.push(m, T);
  assert.equal(q.items[0].by, 'Mia');
});

test('the chat link drops and comes back: old messages, cooldowns and new viewers are all right', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: T });
  const { links, send, pack } = chat(t);
  const q = new LiveQueue();
  const states = [];
  const stop = listenToChat('abc', (e) => q.push(e), (s) => states.push(s));
  links[0].onopen();
  const first = pack({ chatname: 'Mia', userid: UC(1), chatmessage: 'pimple' });
  send(first);
  links[0].onclose();
  assert.equal(states.at(-1), 'retry');
  t.mock.timers.tick(1500);
  assert.equal(links.length, 2);
  links[1].onopen();
  assert.equal(states.at(-1), 'on');
  send(first); // sent again by the app
  send({ chatname: 'Mia', userid: UC(1), chatmessage: 'giant' }); // two seconds later: still waiting
  send({ chatname: 'Jun', userid: UC(2), chatmessage: 'giant' });
  assert.deepEqual(q.items.map((i) => i.by), ['Mia', 'Jun']);
  t.mock.timers.tick(28_500);
  send({ chatname: 'Mia', userid: UC(1), chatmessage: 'giant' });
  assert.equal(q.length, 3);
  // ten drops in a row leave one link
  for (let i = 0; i < 10; i++) { links.at(-1).onclose(); t.mock.timers.tick(20_000); }
  assert.equal(links.length, 12);
  links.at(-1).onopen();
  send({ chatname: 'Ana', userid: UC(3), chatmessage: 'pimple' });
  assert.equal(q.length, 4);
  stop();
});

test('a restarted game keeps the line and the cooldowns; a new stream forgets both', () => {
  const store = memory();
  const now = Date.now();
  const q = new LiveQueue(store);
  q.push(say('giant', 1), now);
  q.push(say('pimple', 2), now - 31_000);
  q.push(say('pimple', 3, { platform: 'test' }), now);
  q.save();
  const again = new LiveQueue(store);
  assert.equal(again.push(say('pimple', 1), now + 1000).ignored, 'cooldown');
  assert.ok(again.push(say('pimple', 2), now + 1000).said);
  assert.ok(![...again.asked.keys()].some((k) => k.startsWith('test')));
  again.newStream();
  assert.equal(new LiveQueue(store).length, 0);
  assert.ok(new LiveQueue(store).push(say('pimple', 1), now + 2000).said);
  for (const asked of ['x', [null, 5, ['a'], ['a', { at: 'x', want: 'giant' }], ['a', { at: 1, want: 'constructor' }]]]) {
    store.setItem('poreperfect.live.line', JSON.stringify({ at: Date.now(), items: [], asked, gifts: [] }));
    assert.equal(new LiveQueue(store).asked.size, 0);
  }
  clearTimeout(q.saving);
  clearTimeout(again.saving);
});

test('a line saved by the old version loses its like and subscribe spots, and keeps gifts and comments', () => {
  const store = memory();
  const item = (kind, by) => ({ type: 'juicyPimple', by, kind, free: kind === 'comment', due: 0 });
  store.setItem('poreperfect.live.line', JSON.stringify({ at: Date.now(), items: [item('like', '❤️ Like'), item('follow', 'Sub'), item('gift', 'Gia'), item('comment', 'Mia')], owed: [{ name: 'x', n: 900 }], gifts: [] }));
  assert.deepEqual(new LiveQueue(store).items.map((i) => i.by), ['Gia', 'Mia']);
});

test('a burst of 5,000 viewers: the line stays short, giants don’t fill it, and it is quick', () => {
  const q = new LiveQueue();
  const from = performance.now();
  const count = {};
  for (let i = 0; i < 5000; i++) {
    const said = q.push(say(['giant', 'pimple', 'blackhead'][i % 3], i), T + i);
    const key = said.ignored || 'in';
    count[key] = (count[key] || 0) + 1;
  }
  assert.ok(performance.now() - from < 1500, `${performance.now() - from} ms`);
  assert.deepEqual(count, { in: 30, full: 4970 });
  assert.equal(types(q).filter((x) => x === 'giantPimple').length, 6);
  // whoever met a full line didn't use up a turn
  q.next(0);
  assert.ok(q.push(say('pimple', 4999), T + 6000).said);
  // three giants on the face: the rest of the line still moves
  const next = Array.from({ length: 10 }, () => q.next(3)?.type);
  assert.ok(next.every((x) => x && x !== 'giantPimple'), next.join());
});

test('a burst is taken in a few at a time, and gifts are never the ones dropped', async () => {
  const seen = [];
  const box = new Inbox((e) => seen.push(e), { perTurn: 20, every: 1, most: 300 });
  for (let i = 0; i < 2000; i++) box.add({ kind: i % 20 ? ['comment', 'like', 'follow'][i % 3] : 'gift', i });
  assert.equal(box.waiting.length, 300);
  assert.equal(seen.length, 0, 'nothing in the same moment');
  while (box.waiting.length) await new Promise((r) => { setTimeout(r, 2); });
  assert.equal(seen.filter((e) => e.kind === 'gift').length, 100);
});

test('gifts still work as before, with or without an account ID, and commands get turns between them', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 6; i++) assert.ok(q.push({ kind: 'gift', size: 'big', name: `Rich${i}`, platform: 'youtube' }, T).big);
  q.push(say('pimple', 1, { name: 'Mia' }), T);
  const first = Array.from({ length: 12 }, () => q.next(0).by);
  assert.ok(first.includes('Mia') && !first.slice(0, 6).includes('Mia'), `gifts first, and the chat soon after: ${first}`);
});

test('the pretend viewers show the same rules', () => {
  const run = (id) => { const q = new LiveQueue(); const said = pretend(id, { likes: 0 }).map((e) => q.push(e, T)); return { q, said }; };
  assert.equal(run('spam').q.length, 1);
  assert.deepEqual(run('rude').q.items.map((i) => i.by), ['A viewer', 'A viewer', 'A viewer']);
  assert.deepEqual(types(run('giant').q), ['giantPimple']);
  for (const id of ['like', 'likes', 'follow', 'hello']) assert.equal(run(id).q.length, 0, id);
  const { q } = run('crowd');
  assert.equal(q.items.filter((i) => i.kind === 'comment').length, 30);
  assert.equal(pretend('crowd', {}).length, 500);
  assert.ok(!TESTS.some((x) => ['subbed', 'twice', 'five'].includes(x.id)));
});

test('the comments beside the game carry the cooldowns for the instructions', () => {
  const w = new ChatWall();
  assert.deepEqual(w.tick().cooldown, COOLDOWN);
  assert.equal(w.tick(), null);
  w.setCooldown({ regular: 45, giant: 90 });
  assert.deepEqual(w.tick().cooldown, { regular: 45, giant: 90 });
});
