// What can go wrong around the game on the stream page: files that can't be read, sound that stops, another face in
// the middle of a gift, and presses on /control that were not meant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Suspense, createElement } from 'react';
import { createServer } from 'vite';
import { startSpecial } from '../../src/live/specials.js';
import { keepSound, soundOf } from '../../src/live/sound.js';
import { headline, once, sessionLooksRight } from '../../src/live/checks.js';
import { LiveQueue, byHand, fromChat } from '../../src/live/liveQueue.js';
import { listenToChat } from '../../src/live/chatFeed.js';

const root = new URL('../../', import.meta.url).pathname;

/** A pretend canvas: enough for the scene to be put together, without drawing it. */
const nothing = () => {};
const gl = () => new Proxy({ coordinateSystem: 2000, domElement: {}, xr: { addEventListener() {}, removeEventListener() {} }, shadowMap: {}, capabilities: {} }, { get: (o, k) => (k in o || k === 'then' ? o[k] : nothing) });
const soon = (ok) => new Promise((done) => {
  const end = Date.now() + 5000;
  (function look() {
    if (ok() || Date.now() > end) done();
    else setTimeout(look, 10);
  })();
});

test('a lighting picture that can’t be read does not take the face away with it', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { default: Lighting } = await vite.ssrLoadModule('/src/game/scene/Lighting.jsx');
    const { themeById } = await vite.ssrLoadModule('/src/game/scene/clinicThemes.js');
    const { createRoot, extend } = await import('@react-three/fiber');
    extend(await import('three'));
    const page = createRoot({ width: 10, height: 10, addEventListener() {}, removeEventListener() {} });
    await page.configure({ gl, frameloop: 'never', size: { width: 10, height: 10, top: 0, left: 0 } });
    let scene = null;
    const store = page.render(createElement('group', null,
      createElement('object3D', { name: 'the face' }),
      createElement(Suspense, { fallback: null }, createElement(Lighting, { theme: themeById(), quality: { shadowMapSize: 512 }, envFile: 'http://localhost/gone.hdr' }))));
    await soon(() => fetch.mock.callCount() && (scene = store.getState().scene).environment);
    assert.equal(fetch.mock.callCount() > 0, true, 'it was asked for');
    assert.ok(scene.getObjectByName('the face'), 'the face is still there');
    assert.ok(scene.environment, 'and the softboxes light it');
    page.unmount();
  } finally {
    await vite.close();
  }
});

test('a party on a face that is gone can’t go on: it starts over on the new one', () => {
  const c = { ready: true, faceMesh: {}, blemishes: [], fx: { sparkle() {} }, sfx: { play() {} }, makeRoom: () => true };
  const show = startSpecial({ type: 'party', by: 'Mia' }, c, () => {});
  assert.ok(show.canGoOn());
  c.faceMesh = {}; // the streamer picked another face; the game's controller stays the same
  assert.ok(!show.canGoOn());
});

test('sound that stops in the middle of a stream is started again, and never called on while it is quiet', () => {
  const audio = { isUnlocked: true, muted: false, ctx: { state: 'running' }, woke: 0, unlock() { this.woke += 1; return Promise.resolve(true); } };
  keepSound(audio, false);
  assert.deepEqual([audio.woke, soundOf(audio)], [0, 'on']);
  for (const state of ['suspended', 'interrupted']) {
    audio.ctx.state = state;
    audio.woke = 0;
    assert.equal(soundOf(audio), 'waiting', state);
    keepSound(audio, true);
    assert.equal(audio.woke, 0, 'a hidden page is quiet on purpose');
    keepSound(audio, false);
    assert.equal(audio.woke, 1);
  }
  audio.muted = true;
  assert.equal(soundOf(audio), 'off');
});

test('a double click is one press: a break doesn’t end at once, and “are you sure?” is really asked', () => {
  let n = 0;
  const press = once(() => { n += 1; });
  press({ detail: 1 });
  press({ detail: 2 });
  assert.equal(n, 1);
  press({ detail: 0 }); // with the keyboard
  assert.equal(n, 2);
});

test('YouTube’s secret stream key is not taken for a session ID', () => {
  assert.ok(!sessionLooksRight('ab12-cd34-ef56-gh78-ij90'));
  assert.ok(sessionLooksRight('ab12-cd34'));
});

const running = { state: 'ok', up: true, fps: 60, sound: 'on', volume: 85, linked: true, chat: 'on', heard: 3, waiting: 0 };
const says = (s) => headline({ relay: 'on', stages: [{ id: 'a', status: { ...running, ...s } }] });

test('a chat that went quiet is not called fine for ever, and no volume is no sound', () => {
  assert.equal(says({ heard: 500 }).tone, 'ok');
  const quiet = says({ heard: 1500 });
  assert.deepEqual([quiet.tone, quiet.title], ['wait', 'Nothing from the chat for 25 minutes']);
  assert.match(quiet.help, /type hello.*Social Stream Ninja/i);
  assert.match(says({ volume: 0 }).title, /sound is off/);
});

test('a gift added by hand doesn’t prove that the chat works', () => {
  assert.ok(!fromChat(byHand({ kind: 'gift', size: 'small', name: 'Mia' })));
  assert.ok(!fromChat({ kind: 'comment', platform: 'test' }));
  assert.ok(fromChat({ kind: 'comment', platform: 'youtube' }));
});

/** A chat link that is fed by hand, on a pretend clock. */
function chat(t, work) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1e12 });
  const links = [];
  const real = globalThis.WebSocket;
  globalThis.WebSocket = class {
    constructor() { this.readyState = 0; links.push(this); }
    close() { this.readyState = 3; }
  };
  const events = [];
  const states = [];
  const stop = listenToChat('abc', (e) => events.push(e), (...s) => states.push(s));
  const opens = (l) => { l.readyState = 1; l.onopen(); };
  opens(links[0]);
  const say = (id, chatname, chatmessage) => links[0].onmessage({ data: JSON.stringify({ id, type: 'youtube', chatname, chatmessage }) });
  try {
    work({ say, events, states, links, opens, pass: (ms) => { for (let i = 0; i < ms; i += 1000) t.mock.timers.tick(1000); } });
  } finally {
    stop();
    globalThis.WebSocket = real;
  }
}

test('after Social Stream Ninja was opened again, its numbers start at 1 and nobody’s comment is dropped for that', (t) => {
  chat(t, ({ say, events, pass, links }) => {
    say(1, '@mia', 'hello');
    say(1, '@mia', 'hello');
    assert.equal(events.length, 1, 'the same one sent twice counts once');
    pass(60e3); // closed and opened again
    say(1, '@mia', 'pimple');
    assert.equal(events.length, 2, 'another comment with the same number');
    links[0].onmessage({ data: JSON.stringify({ id: 2, type: 'youtube', chatname: '@mia', hasDonation: '$5.00' }) });
    assert.equal(events.length, 3);
    for (let i = 0; i < 9; i++) { pass(60e3); links[0].onmessage({ data: '{}' }); }
    say(1, '@mia', 'pimple');
    links[0].onmessage({ data: JSON.stringify({ id: 2, type: 'youtube', chatname: '@mia', hasDonation: '$5.00' }) });
    assert.equal(events.length, 5, 'much later the same words, and a gift, are new ones');
  });
});

test('YouTube’s own message ID never counts again: a chat page that is opened again later doesn’t repeat a gift', (t) => {
  chat(t, ({ events, pass, links }) => {
    const gift = JSON.stringify({ id: 7, type: 'youtube', chatname: '@mia', hasDonation: '$10.00', event: 'superchat', meta: { messageId: 'ChwKGkNN' } });
    links[0].onmessage({ data: gift });
    for (let i = 0; i < 20; i++) { pass(60e3); links[0].onmessage({ data: '{}' }); }
    links[0].onmessage({ data: gift });
    assert.equal(events.length, 1);
  });
});

test('a link that died without a word is told with the time it last worked, so the gap is not too short', (t) => {
  chat(t, ({ states, pass }) => {
    const from = Date.now();
    pass(140e3);
    const lost = states.find(([s]) => s === 'retry');
    assert.ok(Date.now() - from > 120e3);
    assert.equal(lost[1], from);
  });
});

test('a waiting line that is kept during a long break is still there when the page has to be opened again', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  const m = new Map();
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const q = new LiveQueue(store);
  q.push({ kind: 'gift', size: 'small', name: 'Mia', platform: 'youtube' });
  for (let i = 0; i < 12 * 40; i++) { t.mock.timers.tick(5000); q.keep(); } // LiveLayer.jsx does this
  assert.ok(new LiveQueue(store).length > 0);
});
