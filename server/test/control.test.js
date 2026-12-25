// The streamer's page (/control), its link to the stream page, and how the stream page keeps the game going.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRelay, fromHere } from '../live/relay.js';
import { Watchdog } from '../../src/live/watchdog.js';
import { checklist, headline, lastTrouble, missedTimes, sessionLooksRight } from '../../src/live/checks.js';
import { LiveQueue } from '../../src/live/liveQueue.js';
import { ChatWall } from '../../src/live/chatWall.js';
import { TESTS, pretend } from '../../src/live/tests.js';
import { allFacts, facts, offer, perform } from '../../src/live/streamer.js';

// ---------------------------------------------------------------- the relay

async function withRelay(work) {
  const relay = createRelay({ every: 50 });
  const server = http.createServer((req, res) => relay(req, res, () => {
    res.statusCode = 404;
    res.end('game');
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const open = [];
  /** Listens like a page does. next() resolves to the next event. */
  const listen = async (as, id) => {
    const stop = new AbortController();
    open.push(stop);
    const res = await fetch(`${base}/live-link/listen?as=${as}&id=${id}`, { signal: stop.signal });
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    let text = '';
    const next = async () => {
      for (;;) {
        const at = text.indexOf('\n\n');
        if (at < 0) {
          const { value, done } = await reader.read();
          if (done) return null;
          text += new TextDecoder().decode(value);
          continue;
        }
        const part = text.slice(0, at);
        text = text.slice(at + 2);
        if (part.startsWith('data: ')) return JSON.parse(part.slice(6));
      }
    };
    return { next, stop: () => stop.abort() };
  };
  const say = async (body, headers = {}) => {
    const res = await fetch(`${base}/live-link/say`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    await work({ base, port, listen, say });
  } finally {
    open.forEach((s) => s.abort());
    relay.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
}

test('a press on the control page reaches the stream page, and its status comes back', async () => {
  await withRelay(async ({ listen, say }) => {
    assert.deepEqual((await say({ as: 'control', cmd: { do: 'next' } })).body, { heard: 0 }, 'nobody there yet');
    const control = await listen('control', 'control-1');
    assert.deepEqual(await control.next(), { stages: [] });
    const stage = await listen('stage', 'stage-1');
    assert.equal((await control.next()).stages.length, 1);
    assert.equal((await say({ as: 'stage', id: 'stage-1', status: { state: 'ok', waiting: 7 } })).status, 200);
    assert.equal((await control.next()).stages[0].status.waiting, 7);
    assert.deepEqual((await say({ as: 'control', cmd: { do: 'test', id: 'gift-big' } })).body, { heard: 1 });
    assert.deepEqual(await stage.next(), { cmd: { do: 'test', id: 'gift-big' } });
    stage.stop();
    assert.deepEqual(await control.next(), { stages: [] }, 'closing the stream page is noticed at once');
  });
});

test('a control page opened later still sees how the stream is, and two stream pages are both listed', async () => {
  await withRelay(async ({ listen, say }) => {
    await listen('stage', 'stage-1');
    await listen('stage', 'stage-2');
    await say({ as: 'stage', id: 'stage-1', status: { state: 'ok' } });
    const { stages } = await (await listen('control', 'control-1')).next();
    assert.deepEqual(stages.map((s) => s.status?.state || null), ['ok', null]);
    // a page that was cut off links again under the same name: it is not a second one
    await listen('stage', 'stage-1');
    const again = await (await listen('control', 'control-2')).next();
    assert.equal(again.stages.length, 2);
    assert.equal(again.stages.find((s) => s.id === 'stage-1').status.state, 'ok');
  });
});

test('the relay answers only pages from this computer, and only proper messages', async () => {
  const ok = { host: 'localhost:4173' };
  assert.ok(fromHere(ok));
  assert.ok(fromHere({ host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173', 'sec-fetch-site': 'same-origin' }));
  assert.ok(!fromHere({ host: 'evil.example' }), 'another name for this computer');
  assert.ok(!fromHere({ host: '192.168.1.5:4173' }), 'another device');
  assert.ok(!fromHere({ ...ok, origin: 'https://evil.example' }));
  assert.ok(!fromHere({ ...ok, origin: 'null' }));
  assert.ok(!fromHere({ ...ok, origin: 'http://localhost:3000' }), 'another program on this computer');
  assert.ok(!fromHere({ ...ok, 'sec-fetch-site': 'cross-site' }));
  await withRelay(async ({ base, say }) => {
    assert.equal((await say({ as: 'control', cmd: { do: 'next' } }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await say({ as: 'control', cmd: { do: 'next' } }, { 'Content-Type': 'text/plain' })).status, 415, 'what a form on another site could send');
    assert.equal((await say('{nope')).status, 400);
    assert.equal((await say({ as: 'control' })).status, 400);
    assert.equal((await say({ as: 'stage', id: 'stage-9', status: {} })).status, 409);
    assert.equal((await say({ as: 'control', cmd: { do: 'x'.repeat(30000) } })).status, 413);
    assert.deepEqual(await (await fetch(`${base}/live-link/ping`)).json(), { relay: true });
    assert.equal((await fetch(`${base}/live-link/listen?as=boss&id=abcd`)).status, 400);
    assert.equal(await (await fetch(`${base}/stream`)).text(), 'game', 'everything else goes on to the game');
  });
});

// ---------------------------------------------------------------- keeping the game going

const good = { up: true };
/** n seconds with a sign of life in each (or none, when `beat` is null). Returns the restarts it asked for. */
const run = (dog, n, beat) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (beat) dog.beat(beat);
    const go = dog.tick();
    if (go) {
      out.push(go);
      dog.begin();
    }
  }
  return out;
};

test('a game that runs is left alone, also while it loads for a minute', () => {
  const dog = new Watchdog();
  assert.deepEqual(run(dog, 60, { up: false }), []);
  assert.equal(dog.state, 'starting', 'the first start is not a breakdown');
  assert.deepEqual(run(dog, 7200, good), []);
  assert.equal(dog.state, 'ok');
  assert.deepEqual(run(dog, 4, null), [], 'a hiccup of a few seconds');
  assert.deepEqual(run(dog, 5, good), []);
});

test('a lost picture, silence, a storm of errors, a game that never opens and a missing face all start it again', () => {
  const after = (beat, secondsBefore = 90) => {
    const dog = new Watchdog();
    run(dog, secondsBefore, good);
    for (let s = 1; s < 200; s++) {
      if (beat) dog.beat(beat);
      const go = dog.tick();
      if (go) return { why: go.why, s, state: dog.state };
    }
    return null;
  };
  assert.deepEqual(after({ up: false, lost: true }), { why: 'graphics', s: 1, state: 'down' });
  assert.deepEqual(after({ up: false, died: true }), { why: 'stopped', s: 1, state: 'down' });
  assert.deepEqual(after(null), { why: 'stopped', s: 5, state: 'down' });
  assert.deepEqual(after({ up: true, errors: 60 }), { why: 'stuck', s: 5, state: 'down' });
  assert.equal(after({ up: true, errors: 3 }), null, 'a few errors are no reason');
  assert.equal(after(null, 0).why, 'start');
  assert.equal(after({ up: false }, 0).why, 'slow');
  assert.equal(after({ up: true, standIn: true }, 0).why, 'face');
});

test('when it keeps failing it waits longer each time, opens the whole page now and then, and never gives up', () => {
  const dog = new Watchdog();
  run(dog, 10, good);
  const at = [];
  const whole = [];
  for (let s = 0; s < 400; s++) {
    dog.beat({ up: false, lost: true });
    const go = dog.tick();
    if (!go) continue;
    at.push(s);
    whole.push(go.whole);
    dog.begin();
  }
  const gaps = at.slice(1).map((x, i) => x - at[i]);
  assert.ok(gaps[0] <= gaps[1] && gaps[1] <= gaps[2] && gaps[2] <= gaps[3], gaps.join());
  assert.ok(Math.max(...gaps) <= 45 && at.length > 8);
  assert.deepEqual(whole.slice(0, 6), [false, false, true, false, false, true]);
  // the whole page opened again knows how often it happened; after a calm minute it is forgotten
  const next = new Watchdog(dog.keep());
  assert.equal(next.state, 'down', 'viewers keep seeing the calm card');
  run(next, 61, good);
  assert.equal(next.state, 'ok');
  assert.equal(next.row, 0);
});

test('a face that won’t load is tried again twice, then the round goes on without it', () => {
  const dog = new Watchdog();
  assert.equal(run(dog, 600, { up: true, standIn: true }).length, 2);
  assert.equal(dog.state, 'ok');
});

test('it is not opened while the server is away, only once it answers', () => {
  const dog = new Watchdog();
  run(dog, 10, good);
  dog.beat({ lost: true });
  assert.ok(dog.tick());
  dog.later();
  assert.equal(dog.tick(), null);
  assert.equal(dog.tick(), null);
  assert.ok(dog.tick());
  assert.equal(dog.count, 1, 'a try that didn’t happen doesn’t count');
});

// ---------------------------------------------------------------- nothing viewers sent gets lost

const spot = (done = false) => ({ done });
const box = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const gift = (name) => ({ kind: 'gift', size: 'big', name, platform: 'youtube' });

test('a new face gives viewers’ unpopped spots back, to the front of the line, and popped ones not', () => {
  const q = new LiveQueue(box());
  q.push(gift('Mia'));
  const total = q.length;
  const spots = [];
  for (let i = 0; i < 4; i++) {
    const b = spot();
    q.landed(q.next(0), b);
    spots.push(b);
  }
  assert.equal(q.settle(spots), 0, 'all of them are still there');
  spots[0].done = true;
  assert.equal(q.settle(spots), 0);
  assert.equal(q.onFace, 3);
  q.push(gift('Jun'));
  const waiting = q.length;
  q.settle([spot(), spot()]); // Restart, or another face
  assert.equal(q.length, waiting + 3);
  assert.equal(q.next(0).by, 'Mia', 'she was first and is first again');
  assert.equal(q.settle([]), 0, 'given back once, not twice');
  assert.equal(total, 9);
  clearTimeout(q.saving);
});

test('a reload in the middle of a stream keeps the line and what was still on the face', () => {
  const store = box();
  const q = new LiveQueue(store);
  q.push(gift('Mia'));
  const b = spot();
  q.landed(q.next(0), b);
  const popped = spot(true);
  q.landed(q.next(0), popped);
  q.push({ ...gift('Test12'), platform: 'test' });
  q.save();
  const after = new LiveQueue(store);
  assert.equal(after.length, 8, 'nine from the gift, one popped, and no pretend ones');
  assert.equal(after.next(0).by, 'Mia');
  clearTimeout(q.saving);
  clearTimeout(after.saving);
});

test('pretend spots don’t come back after a real viewer arrived', () => {
  const q = new LiveQueue();
  q.push({ ...gift('Test12'), platform: 'test' });
  const item = q.next(0);
  q.push(gift('Mia'));
  const n = q.length;
  q.putFront([item]);
  assert.equal(q.length, n);
});

test('clearing the line keeps gifts and subscribes', () => {
  const q = new LiveQueue();
  q.push({ kind: 'comment', text: 'pimple', name: 'A', platform: 'youtube' });
  q.push({ kind: 'like', counted: true, count: 900, name: 'x', platform: 'youtube' });
  q.push(gift('Mia'));
  q.push({ kind: 'follow', name: 'Jun', platform: 'youtube' });
  assert.ok(q.length > 900);
  q.clearFree();
  assert.equal(q.length, 10);
  assert.ok(q.items.every((i) => ['Mia', 'Jun'].includes(i.by)));
});

test('the names and likes beside the game come back after a reload, without the pretend ones', () => {
  const w = new ChatWall();
  w.add({ kind: 'comment', name: 'Mia', text: 'so good', platform: 'youtube' });
  w.add({ kind: 'like', name: 'Jun', platform: 'tiktok' });
  w.add({ kind: 'follow', name: 'Bea', platform: 'youtube' });
  w.add({ kind: 'likesCounted', total: 40, platform: 'youtube' });
  w.tick();
  const saved = JSON.parse(JSON.stringify(w.pack(1000)));
  const after = new ChatWall();
  after.unpack(saved, 2000);
  assert.deepEqual([after.comments[0].text, after.subs[0].name, after.likers[0].name, after.likes], ['so good', 'Bea', 'Jun', 41]);
  after.add({ kind: 'like', name: 'Jun', platform: 'tiktok' });
  assert.equal(after.likes, 41, 'his like still counts once');
  const old = new ChatWall();
  old.unpack(saved, 1000 + 3600e3);
  assert.equal(old.likes, 0, 'another stream starts empty');
  for (const bad of [null, {}, { at: 1000 }, { at: 1000, comments: 'x', liked: 5, total: { youtube: 'a' }, named: -2 }]) assert.doesNotThrow(() => new ChatWall().unpack(bad, 1500));
  const t = new ChatWall();
  t.add({ kind: 'like', name: 'Fan1', platform: 'test' });
  t.tick();
  assert.deepEqual(t.pack().likers, []);
  assert.equal(t.pack().named, 0);
});

// ---------------------------------------------------------------- what the page says

const running = { state: 'ok', up: true, fps: 60, sound: 'on', volume: 85, linked: true, chat: 'on', heard: 3, waiting: 0 };
const page = (status, more = []) => ({ relay: 'on', stages: [{ id: 'a', status }, ...more] });

test('the headline names the most important thing first', () => {
  const says = (s, more) => headline(page({ ...running, ...s }, more));
  assert.deepEqual(says({}), { tone: 'ok', title: 'Everything is running', help: '' });
  assert.match(headline({ relay: 'off', stages: [] }).title, /isn’t answering/);
  assert.match(headline({ relay: 'none', stages: [] }).title, /Start Live/);
  assert.equal(headline({ relay: 'on', stages: [] }).open, true);
  assert.match(says({ state: 'down', why: 'graphics', chat: 'retry' }).help, /lost its picture/);
  assert.match(says({}, [{ id: 'b', status: running }]).title, /twice/);
  assert.match(says({ fps: 0 }).title, /stands still/);
  assert.match(says({ chat: 'retry' }).title, /chat link dropped/);
  assert.match(says({ sound: 'waiting' }).help, /Click once/);
  assert.match(says({ linked: false }).title, /isn’t linked/);
  // the link opens with a wrong session ID too: only a real message proves it
  assert.match(says({ heard: null }).title, /test your chat/);
  assert.equal(says({ heard: null }).tone, 'wait');
});

test('a stream page that hangs is not called fine, and one that is still linking is not called closed', () => {
  const stages = [{ id: 'a', status: running, seen: 1000 }];
  assert.equal(headline({ relay: 'on', stages, now: 8000 }).tone, 'ok');
  assert.match(headline({ relay: 'on', stages, now: 12000 }).title, /hangs/);
  assert.equal(checklist({ relay: 'on', stages, now: 12000 })[1].state, 'bad');
  assert.match(headline({ relay: 'on', stages: [], now: 4000, linkedAt: 1000 }).title, /One moment/);
  assert.match(headline({ relay: 'on', stages: [], now: 9000, linkedAt: 1000 }).title, /isn’t open/);
});

test('a subscribe right before a reload can’t be asked for twice', () => {
  const store = box();
  const q = new LiveQueue(store);
  const sub = { kind: 'follow', name: 'Mia', platform: 'youtube' };
  q.push(sub);
  q.save();
  const after = new LiveQueue(store);
  assert.equal(after.push(sub).repeat, true);
  clearTimeout(after.saving);
});

test('the checklist has the same four lines in every situation', () => {
  for (const x of [page(running), page(null), page({ state: 'down', why: 'stopped' }), page({ state: 'starting' }), { relay: 'off', stages: [] }, { relay: '', stages: [] }, page({ ...running, fps: null, sound: 'waiting', linked: false })]) {
    const list = checklist(x);
    assert.deepEqual(list.map((c) => c.id), ['page', 'game', 'sound', 'chat']);
    assert.ok(list.every((c) => c.text && ['ok', 'wait', 'bad'].includes(c.state)));
  }
  assert.ok(checklist(page(running)).every((c) => c.state === 'ok'));
});

test('it tells when the game was started again by itself', () => {
  assert.equal(lastTrouble({ status: { ...running, restarts: 0 } }), '');
  assert.equal(lastTrouble({ status: { ...running, restarts: 1, why: 'asked', at: 5 } }), '');
  assert.equal(lastTrouble({ status: { ...running, restarts: 1, why: 'graphics', at: 1000 } }, 121000), 'It lost its picture and started again by itself, 2 minutes ago.');
});

test('it says when gifts can have been missed, until the streamer looked', () => {
  const st = (x) => ({ status: { ...running, ...x } });
  assert.deepEqual(missedTimes(st({})), []);
  assert.deepEqual(missedTimes(null), []);
  const gaps = [{ from: 900000, to: 960000 }, { from: 100000, to: 200000 }, { from: 50000, to: 50500 }];
  assert.equal(missedTimes(st({ gaps })).length, 2, 'a blink of the link is not worth a word');
  assert.equal(missedTimes(st({ gaps }), 500000).length, 1);
  const short = missedTimes(st({ gaps: [{ from: 900000, to: 901600 }] }));
  assert.match(short[0]?.text || '', /was down for 2 seconds at /, 'the shortest real drop can cost a gift, so it is told');
  assert.deepEqual(missedTimes(st({ gaps }), 970000), []);
  const open = missedTimes(st({ gaps: [{ from: 900000, to: null }] }), 990000, 1000000);
  assert.ok(open[0].open && /is down since/.test(open[0].text), 'still down: it stays');
  assert.match(missedTimes(st({ restarts: 1, why: 'graphics', at: 700000 }))[0].text, /started again at/);
  assert.deepEqual(missedTimes(st({ linked: false, restarts: 1, at: 700000 })), [], 'no chat, no gifts to miss');
});

test('a session ID or a link with one is taken, other pasted text is not', () => {
  for (const t of ['abCD12efGH', ' abc-12_x ', 'https://socialstream.ninja/dock.html?session=abCD12efGH', 'https://socialstream.ninja/?a=1&s=abCD12efGH&x']) assert.ok(sessionLooksRight(t), t);
  for (const t of ['', '   ', 'abc', 'hello there my friend', 'https://socialstream.ninja/', 'https://youtube.com/live/abcdef', null]) assert.ok(!sessionLooksRight(t), String(t));
});

test('every pretend viewer is one the game understands', () => {
  for (const t of TESTS) {
    const events = pretend(t.id, { likes: 0, wait: 30000 });
    assert.ok(events.length && events.every((e) => e.platform === 'test' && e.kind && e.name), t.id);
    const q = new LiveQueue();
    q.wait = 30000;
    for (const e of events) if (e.kind !== 'likesCounted') assert.doesNotThrow(() => q.push(e, e.at));
    if (t.group === 'gifts') assert.ok(q.length > 0, `${t.id} puts something on the face`);
  }
  const five = pretend('five', { likes: 0, wait: 30000 });
  assert.equal(new Set(five.map((e) => e.name)).size, 1);
  assert.deepEqual(pretend('nope', {}), []);
});

test('a button of a part that isn’t there answers in words, and a broken one doesn’t break the rest', () => {
  assert.match(perform({ do: 'pause' }), /getting ready/);
  assert.match(perform(null), /getting ready/);
  const undo = offer('pause', () => undefined);
  assert.equal(perform({ do: 'pause' }), '');
  undo();
  assert.match(perform({ do: 'pause' }), /getting ready/);
  const log = console.error;
  console.error = () => {};
  const bad = [offer('oops', () => { throw new Error('x'); }), facts('oops', () => { throw new Error('x'); }), facts('fine', () => ({ a: 1 }))];
  assert.match(perform({ do: 'oops' }), /Try it once more/);
  assert.deepEqual(allFacts(), { a: 1 });
  bad.forEach((fn) => fn());
  console.error = log;
});
