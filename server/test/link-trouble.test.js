// Bad moments on a stream: a line that hangs, one message that goes wrong, gifts without a name or in other money.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Inbox, LiveQueue } from '../../src/live/liveQueue.js';
import { Vote } from '../../src/live/vote.js';
import { Ear } from '../../src/live/ear.js';
import { frozen, mainStage } from '../../src/live/checks.js';
import { dollarsOf, listenToChat, readMessage } from '../../src/live/chatFeed.js';

const withSockets = (t, run) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const links = [];
  const real = globalThis.WebSocket;
  const heard = {};
  globalThis.addEventListener = (n, f) => { heard[n] = f; };
  globalThis.removeEventListener = (n) => { delete heard[n]; };
  globalThis.WebSocket = class {
    constructor() { this.readyState = 0; links.push(this); }
    opens() { this.readyState = 1; this.onopen?.(); }
    close() { this.readyState = 3; this.onclose?.(); }
  };
  try {
    run({ links, heard, pass: (ms) => { for (let i = 0; i < ms; i += 500) t.mock.timers.tick(500); } });
  } finally {
    globalThis.WebSocket = real;
    delete globalThis.addEventListener;
    delete globalThis.removeEventListener;
  }
};

test('a link that hangs while it opens is given up after 15 seconds, and never listens beside the next one', (t) => withSockets(t, ({ links, pass }) => {
  const events = [];
  const states = [];
  const stop = listenToChat('abc', (e) => events.push(e), (s) => states.push(s));
  pass(14000);
  assert.equal(links.length, 1);
  pass(4000);
  assert.equal(links.length, 2);
  assert.equal(links[0].readyState, 3);
  assert.equal(links[0].onmessage, null);
  links[1].opens();
  assert.equal(states.at(-1), 'on');
  pass(60000);
  assert.equal(links.length, 2, 'one that opened is left alone');
  stop();
}));

test('when the internet comes back the chat is linked at once', (t) => withSockets(t, ({ links, heard, pass }) => {
  const stop = listenToChat('abc', () => {}, () => {});
  links[0].opens();
  for (let i = 0; i < 8; i++) { links.at(-1).close(); pass(20000); }
  links.at(-1).close();
  const n = links.length;
  heard.online();
  assert.equal(links.length, n + 1);
  links.at(-1).opens();
  pass(30000);
  assert.equal(links.length, n + 1, 'only one');
  stop();
  assert.equal(heard.online, undefined);
}));

test('one message that goes wrong does not take the gifts behind it along', () => {
  const log = console.error;
  console.error = () => {};
  try {
    const got = [];
    const box = new Inbox((e) => { if (e.i === 1) throw new Error('bad'); got.push(e.i); });
    for (let i = 0; i < 5; i++) box.add({ kind: 'gift', i });
    box.finish();
    assert.deepEqual(got, [0, 2, 3, 4]);
  } finally {
    console.error = log;
  }
});

test('a gift without a name still brings its pimple; a comment without one is nothing', () => {
  const e = readMessage({ type: 'youtube', chatname: '', hasDonation: '$5.00', id: 7 });
  assert.equal(e.kind, 'gift');
  const q = new LiveQueue();
  q.push(e);
  assert.equal(q.items[0].by, 'Someone');
  assert.equal(readMessage({ type: 'youtube', event: 'sponsorship' }).kind, 'member');
  assert.equal(readMessage({ type: 'youtube', chatmessage: 'pimple' }), null);
  assert.equal(readMessage({ type: 'youtube', event: 'liked' }), null);
});

test('Super Chats in other money have about the right size', () => {
  const near = (label, usd) => { const got = dollarsOf({ hasDonation: label }); assert.ok(got > usd * 0.6 && got < usd * 1.6, `${label}: ${got}`); };
  for (const [label, usd] of [['CHF 10.00', 12], ['PLN 50.00', 13.5], ['SEK 100.00', 10], ['50 kr', 5], ['CZK 200.00', 9], ['HUF 5,000', 15], ['₪20.00', 5.5], ['AED 50.00', 13.5], ['ZAR 100.00', 5.6], ['CLP 10,000', 10.5], ['PEN 20.00', 5.6], ['₱500.00', 8.5], ['R$25.00', 4.5], ['MX$100.00', 5.5], ['CA$10.00', 7], ['A$10.00', 6.5], ['€5.00', 5.5], ['$20.00', 20], ['₹500.00', 6], ['NT$150.00', 4.7], ['RM20.00', 4.5]]) near(label, usd);
  assert.equal(dollarsOf({ hasDonation: '100 coins' }), 1);
});

test('the page that listens during a restart gives a hanging link up too', (t) => withSockets(t, ({ links, pass }) => {
  const ear = new Ear('abc');
  pass(16000);
  assert.equal(links[0].readyState, 3);
  pass(2500);
  assert.equal(links.length, 2);
  links[1].opens();
  assert.equal(ear.linked, true);
  pass(40000);
  assert.equal(links.length, 2);
  ear.stop();
}));

test('a stream page that hangs does not hide the one opened after it', () => {
  const now = 1e6;
  const hung = { id: 'a', seen: now - 30000, status: { state: 'ok' } };
  const fresh = { id: 'b', seen: now - 1000, status: { state: 'starting' } };
  assert.equal(frozen(hung, now), true);
  assert.equal(mainStage([hung, fresh], now).id, 'b');
  assert.equal(mainStage([hung], now).id, 'a');
});

test('when the storage is nearly full, the gifts are still saved', () => {
  let kept = null;
  const store = { getItem: () => kept, setItem: (k, v) => { if (v.length > 6000) throw new Error('full'); kept = v; } };
  const q = new LiveQueue(store);
  for (let i = 0; i < 10; i++) q.push({ kind: 'comment', platform: 'youtube', name: `@viewer-number-${i}`, text: 'pimple' });
  q.cooldown = { regular: 600, giant: 600 };
  for (let i = 0; i < 300; i++) q.asked.set(`youtube:handle:@v${i}`, { at: Date.now(), want: 'pimple' });
  q.push({ kind: 'gift', platform: 'youtube', name: 'Ana', size: 'big', worth: 5 });
  q.save();
  const again = new LiveQueue(store);
  assert.ok(again.items.some((i) => i.by === 'Ana' && i.type === 'giantPimple'));
});

test('one person whose two votes turn out to be theirs has one vote', () => {
  const v = new Vote();
  v.start('face', [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]);
  v.take(['id:1'], '1');
  v.take(['h:ana'], '2');
  v.take(['id:9'], '2');
  v.take(['id:1', 'h:ana'], '3');
  assert.deepEqual(v.counts, [0, 1, 1]);
  v.take(['h:ana'], '1');
  assert.deepEqual(v.counts, [1, 1, 0]);
});
