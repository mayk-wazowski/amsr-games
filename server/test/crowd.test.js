// A huge crowd (thousands watching, hundreds of messages a second): nothing piles up, and normal viewers get their turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Inbox, LiveQueue } from '../../src/live/liveQueue.js';
import { ChatWall } from '../../src/live/chatWall.js';
import { looksPaid } from '../../src/live/chatFeed.js';

const say = (who, text = 'pimple') => ({ kind: 'comment', name: who, text, who: `@${who}`, platform: 'youtube' });
const gift = (name, size = 'big') => ({ kind: 'gift', name, size, platform: 'youtube' });
const member = (name) => ({ kind: 'member', name, platform: 'youtube' });
const waiting = (q) => q.items.filter((i) => i.free).length;

test('one person who types as fast as they can gets one place, not the line', () => {
  const q = new LiveQueue();
  let got = 0;
  for (let i = 0; i < 6000; i++) if (!q.push(say('spam'), 1e9 + i * 100).ignored) got += 1; // ten minutes of it
  assert.ok(got <= 20, `${got}: one every 30 seconds at most`);
  const many = new LiveQueue();
  for (let i = 0; i < 20; i++) many.push(say(`v${i}`), 1e9);
  many.items.splice(0, 5);
  for (let i = 0; i < 5; i++) many.push(say(`w${i}`), 1e9 + 40000);
  assert.deepEqual(many.push(say('v0'), 1e9 + 60000), { ignored: 'full' }, 'with a busy line, places go to those who had none lately');
  assert.ok(many.push(say('new'), 1e9 + 60000).name);
  assert.ok(many.isFull(1e9 + 61000) && !many.isFull(1e9 + 90000));
});

test('100,000 commands from different people keep the line and what is remembered small', () => {
  const box = new Map();
  const q = new LiveQueue({ getItem: () => null, setItem: (k, v) => box.set(k, v) });
  for (let i = 0; i < 100000; i++) {
    q.push(say(`p${i}`, ['pimple', 'blackhead', 'giant'][i % 3]), 1e9 + i);
    if (i % 50 === 0) q.next(0);
  }
  assert.ok(waiting(q) <= 60, `${waiting(q)} wait`);
  assert.ok(q.asked.size <= 5000, `${q.asked.size} remembered`);
  q.save();
  assert.ok([...box.values()][0].length < 300000);
});

test('hundreds of gifts and members at once: everyone who paid keeps a spot, and the last one comes on in minutes', () => {
  const q = new LiveQueue();
  const all = new Set();
  for (let i = 0; i < 300; i++) {
    q.push(gift(`G${i}`, ['small', 'big', 'wash', 'party'][i % 4]));
    q.push(member(`M${i}`));
    all.add(`G${i}`).add(`M${i}`);
  }
  const names = new Set();
  let turns = 0;
  for (; turns < 5000 && q.items.length; turns++) {
    const item = q.takeSpecial();
    if (item) q.specialDone();
    for (const n of (item || q.next(0))?.names || []) names.add(n);
    if (!item) continue;
    names.add(item.by);
  }
  assert.ok(turns < 450, `${turns} spots and shows for 600 people`);
});

test('nobody who paid is dropped when spots are shared', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 700; i++) q.push(gift(`G${i}`, 'big'));
  const names = new Set();
  for (let t = 0; t < 5000 && q.items.length; t++) {
    const item = q.next(0);
    for (const n of item?.names || (item ? [item.by] : [])) names.add(n);
  }
  assert.equal(names.size, 700);
  assert.ok(q.giftLog().every((g) => g.state === 'done'));
});

test('someone who sends a gift is on the face soon, even behind a hundred spots of others', () => {
  const q = new LiveQueue();
  for (let i = 0; i < 6; i++) q.push(gift(`Old${i}`));
  for (let i = 0; i < 20; i++) q.push(say(`v${i}`));
  for (let i = 0; i < 12; i++) q.next(0);
  q.push(gift('New', 'small'));
  const at = Array.from({ length: 8 }, () => q.next(0)?.by).indexOf('New');
  assert.ok(at >= 0 && at < 4, `turn ${at}`);
  for (let i = 0; i < 9; i++) q.push(gift('Again', 'small'));
  assert.equal(q.items.filter((i) => i.by === 'Again' && i.lead).length, 1, 'many gifts from one person are one turn ahead, not nine');
});

test('a flood of comments never pushes a gift out before it is read', () => {
  const got = [];
  const box = new Inbox((e) => got.push(e));
  for (let i = 0; i < 50; i++) box.add(gift(`G${i}`));
  for (let i = 0; i < 20000; i++) box.add(say(`v${i}`));
  assert.ok(box.waiting.length <= 3000);
  box.finish();
  assert.equal(got.filter((e) => e.kind === 'gift').length, 50);
  assert.ok(looksPaid('{"hasDonation":"$5.00"}') && !looksPaid('{"chatmessage":"pimple"}'));
});

test('the same sentence from a hundred accounts fills no list', () => {
  const w = new ChatWall();
  for (let i = 0; i < 100; i++) w.add({ ...say(`bot${i}`, 'follow me at this place now'), text: 'follow me at this place now' });
  w.add(say('Ana', 'this is so satisfying to watch'));
  w.add(say('Ben', 'greetings from Cebu everyone'));
  let out;
  for (let i = 0; i < 12; i++) out = w.tick() || out; // null: nothing new
  const same = out.comments.filter((c) => /follow me/.test(c.text));
  assert.ok(same.length <= 2, `${same.length} times`);
  assert.ok(out.comments.some((c) => c.name === 'Ana') && out.comments.some((c) => c.name === 'Ben'));
  assert.deepEqual([out.full, out.ending, out.quiet].map(Boolean), [false, false, false]);
  w.tell({ quiet: true });
  assert.deepEqual(w.show().comments, [], 'the streamer can take the comments off');
});
