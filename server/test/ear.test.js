// The stream page listens to the chat while the game is being started again, so no gift is lost then, and none counts twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ear } from '../../src/live/ear.js';
import { listenToChat } from '../../src/live/chatFeed.js';
import { missedTimes } from '../../src/live/checks.js';

function withSockets(t) {
  const links = [];
  const real = globalThis.WebSocket;
  globalThis.WebSocket = class {
    constructor() { links.push(this); }
    close() { this.closed = true; }
  };
  t.after(() => (globalThis.WebSocket = real));
  return links;
}
let n = 0;
const gift = (name) => JSON.stringify({ id: ++n, type: 'youtube', chatname: name, event: 'superchat', hasDonation: '$2.00' });

test('gifts sent while the game starts again reach it once its own link works, each one once', (t) => {
  const links = withSockets(t);
  const ear = new Ear('abc');
  const [page] = links;
  page.onopen();
  page.onmessage({ data: gift('Early') });
  ear.fromNow(); // the old game heard that one and saved it
  page.onmessage({ data: gift('Mia') });
  const got = [];
  const feed = listenToChat('abc', (e) => got.push(e.name), () => {});
  t.after(feed);
  const game = links[1];
  game.onopen();
  const both = gift('Jun');
  page.onmessage({ data: both });
  game.onmessage({ data: both });
  const nameless = JSON.stringify({ type: 'youtube', chatname: 'NoId', event: 'superchat', hasDonation: '$2.00' });
  page.onmessage({ data: nameless });
  game.onmessage({ data: nameless });
  feed.catchUp(ear.kept);
  assert.deepEqual(got.sort(), ['Jun', 'Mia', 'NoId']);
  ear.stop();
  assert.ok(page.closed);
  assert.doesNotThrow(() => feed.catchUp([null, 5, 'not json', '{}']));
});

test('an older like total heard before does not pull the number back', (t) => {
  const links = withSockets(t);
  const totals = [];
  const feed = listenToChat('abc', (e) => e.kind === 'likesCounted' && totals.push(e.total), () => {});
  t.after(feed);
  const likes = (meta) => JSON.stringify({ type: 'youtube', event: 'likes_update', videoid: 'v', meta });
  links[0].onmessage({ data: likes(50) });
  feed.catchUp([likes(45)]);
  assert.deepEqual(totals, [50]);
});

test('the page links again when its link closes, keeps what it was given, and needs a session', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const links = withSockets(t);
  const ear = new Ear('abc', ['a', 7, 'b']);
  assert.deepEqual(ear.kept, ['a', 'b']);
  links[0].onclose();
  assert.equal(ear.linked, false);
  t.mock.timers.tick(2100);
  assert.equal(links.length, 2);
  ear.stop();
  t.mock.timers.tick(9000);
  assert.equal(links.length, 2);
  new Ear('');
  assert.equal(links.length, 2, 'no chat linked: nothing to listen to');
});

test('a restart that missed nothing is not something to look up', () => {
  const s = { linked: true, restarts: 1, at: 5000, gaps: [] };
  assert.equal(missedTimes({ status: { ...s, complete: true } }, 0, 9000).length, 0);
  assert.equal(missedTimes({ status: s }, 0, 9000).length, 1);
});
