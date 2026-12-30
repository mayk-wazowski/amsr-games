// The boss pimple: a good fight with 1, 2 or 10,000 people, nothing viewers sent gets lost, and it survives a restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Vector3 } from 'three';
import { Boss, cleanBossEvery, giftHit, readHit } from '../../src/live/boss.js';
import { BossFight } from '../../src/live/bossFight.js';
import { LiveQueue, readCommand } from '../../src/live/liveQueue.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
/** A fight in pretend time: each(second) says what comes in. Returns how long it took. */
function fight({ hands = 0, each = () => {}, store = null, cooldown = 30, most = 600 }) {
  let now = 1e6;
  const boss = new Boss(store, () => now);
  boss.start();
  const pop = (who, name = who) => boss.type([`youtube:id:${who}`], name, cooldown);
  for (let i = 0; i < most * 20; i++) {
    if (i % 20 === 0) each(i / 20, pop, boss);
    boss.squeeze(0.05 * hands);
    if (boss.step(0.05) === 'down') return { took: i / 20, boss, pop };
    now += 50;
  }
  return { took: Infinity, boss, pop };
}

test('the word: pop in any dress, and nothing else', () => {
  for (const t of ['pop', 'POP!!', ' Pop pop pop ', 'poooop', 'poppp 💥', 'popop']) assert.ok(readHit(t), t);
  for (const t of ['popcorn', 'pop it please', 'poop', 'pimple', '', null, '💥', 'pop'.repeat(60)]) assert.ok(!readHit(t), String(t));
  assert.equal(readCommand('pop'), null, 'it is no command of its own');
});

test('alone it takes about two minutes, with two viewers less', () => {
  const alone = fight({ hands: 0.9 }).took;
  assert.ok(alone > 90 && alone < 150, `${alone} s`);
  const two = fight({ hands: 0.9, each: (s, pop) => { if (s % 31 === 0) { pop('a'); pop('b'); } } }).took;
  assert.ok(two > 60 && two < alone - 10, `${two} s`);
});

test('from ten people to ten thousand the fight stays a fight', () => {
  for (const people of [10, 200, 10000]) {
    // everybody types as often as counts, spread over the time
    const each = (s, pop) => { for (let k = s % 31; k < people; k += 31) pop(`v${k}`); };
    const { took, boss } = fight({ each });
    assert.ok(took > 45 && took < 150, `${people} people: ${took} s`);
    assert.equal(boss.thanks().all, Math.min(people, boss.thanks().all));
    const together = fight({ each, hands: 0.9 }).took;
    assert.ok(together > 30 && together < 80, `${people} people and the hands: ${together} s`);
  }
});

test('ten thousand at the same moment don’t end it at once', () => {
  const { took } = fight({ each: (s, pop) => { if (s === 1) for (let k = 0; k < 10000; k++) pop(`v${k}`); }, hands: 0.9 });
  assert.ok(took > 60, `${took} s`);
});

test('one viewer counts once per cooldown, under either of their keys, and nobody without an account', () => {
  let now = 1e6;
  const boss = new Boss(null, () => now);
  assert.equal(boss.type(['k'], 'Mia', 30), null, 'no boss, no hit');
  boss.start();
  assert.ok(boss.type(['youtube:id:UC1', 'youtube:handle:@mia'], 'Mia', 30).took > 0);
  now += 5000;
  assert.deepEqual(boss.type(['youtube:handle:@mia'], 'Mia', 30), { ignored: 'cooldown' });
  assert.deepEqual(boss.type([], 'Mia', 30), { ignored: 'noid' });
  now += 26000;
  assert.ok(boss.type(['youtube:handle:@mia'], 'Mia', 30).took > 0);
  assert.equal(boss.thanks().all, 1);
});

test('gifts hit by their worth, a rush of them is still a fight, and they are thanked first', () => {
  assert.deepEqual([0.5, 1, 5, 20, 500].map((w) => Math.round(giftHit(w) * 100)), [3, 5, 11, 22, 35]);
  const { took, boss } = fight({ each: (s, pop, b) => {
    if (s !== 1) return;
    for (let k = 0; k < 30; k++) pop(`v${k}`, `Fan ${k}`);
    for (let k = 0; k < 200; k++) b.give(`g${k}`, k ? `Giver ${k}` : 'sh1t head', giftHit(k === 7 ? 75 : 5));
  } });
  assert.ok(took > 15 && took < 30, `${took} s`);
  const { names, more, all } = boss.thanks();
  assert.equal(names[0], 'Giver 7');
  assert.ok(names.every((n) => n.startsWith('Giver')) && names.length === 6);
  assert.equal(all, 230);
  assert.equal(more, 224);
  assert.ok(![...boss.helpers.values()].some((h) => /sh1t/.test(h.name)), 'names go through the filter');
});

test('a restart in the middle: the same health, helpers and cooldowns', () => {
  const store = memory();
  let now = 1e6;
  const boss = new Boss(store, () => now);
  boss.start();
  boss.type(['youtube:id:a', 'youtube:handle:@ana'], 'Ana', 30);
  boss.type(['test:id:t'], 'Test Jun', 30);
  boss.give('youtube:id:g', 'Gio', 0.2);
  for (let i = 0; i < 200; i++) boss.step(0.05);
  boss.save();
  const again = new Boss(store, () => now + 5000);
  assert.equal(again.on, true);
  assert.equal(again.left, boss.left);
  assert.deepEqual(again.thanks(), { names: ['Gio', 'Ana'], more: 0, all: 2 });
  assert.deepEqual(again.type(['youtube:id:a'], 'Ana', 30), { ignored: 'cooldown' });
  assert.equal(new Boss(store, () => now + 16 * 60e3).on, false, 'not the one of yesterday');
  again.over();
  assert.equal(new Boss(store, () => now + 6000).on, false, 'a popped one doesn’t come back');
});

test('one by itself: never at first, then every so many minutes of play', () => {
  const store = memory();
  const boss = new Boss(store);
  assert.equal(boss.every, 0);
  assert.equal(boss.wait(1e9), false);
  boss.setEvery(10);
  assert.equal(new Boss(store).every, 10);
  assert.equal(boss.wait(599e3), false);
  assert.equal(boss.wait(1e3), true);
  boss.start();
  assert.equal(boss.wait(1e9), false);
  for (const x of ['x', 7, null, '', -1, {}]) assert.equal(cleanBossEvery(x, 15), 15);
});

/** A face without a picture: enough for the fight. */
function face() {
  const c = {
    ready: true, faceMesh: new Mesh(), scale: 1, time: 0, blemishes: [], sfx: { play() {} }, fx: { sparkle() {}, burst() {} }, ripple() {},
    complete(b) { if (b.done || b.boss?.holds) return false; b.state = 'done'; return true; },
    addLiveSpot([{ type, size }]) { c.blemishes.push(spot(type, size)); return true; },
  };
  return c;
}
const spot = (typeId, size = 1) => ({ typeId, size, r: 0.01 * size, restR: 0.01 * size, progress: 0, pos: new Vector3(), normal: new Vector3(0, 0, 1), state: 'active', get done() { return this.state === 'done'; } });

test('on the face: the others make way and wait in front, no tool pops it early, and it goes when its health is gone', () => {
  const c = face();
  const q = new LiveQueue();
  q.push({ kind: 'comment', text: 'pimple', name: 'Mia', who: 'UC' + 'a'.repeat(22), platform: 'youtube' });
  q.push({ kind: 'gift', size: 'big', name: 'Gio', platform: 'youtube' });
  const wanted = q.length;
  c.blemishes = [spot('juicyPimple'), spot('giantPimple')];
  for (const b of c.blemishes) q.landed(q.next(0), b);
  assert.equal(q.length, wanted - 2);
  const boss = new Boss();
  boss.start();
  const f = new BossFight(c, boss, { giveBack: (l) => q.giveBack(l) });
  const said = [];
  const run = (s) => { for (let i = 0; i < s * 20 && said.at(-1) !== 'over'; i++) { const x = f.step(0.05, c); if (x) said.push(x); f.frame(0.05); } };
  run(1);
  const { b } = f;
  assert.ok(b && b.boss === f && b.size > 2.5);
  assert.equal(q.length, wanted, 'nothing got lost');
  q.settle(c.blemishes);
  assert.equal(q.length, wanted, 'and nothing twice');
  c.complete(b);
  assert.equal(b.done, false, 'the face wash or a tool can’t take it');
  const small = b.r;
  b.progress = 0.99;
  f.frame(0.05);
  assert.ok(b.progress < 0.8 && boss.left < 1 && boss.left > 0.99);
  boss.left = 0.3;
  run(2);
  assert.ok(b.r > small, 'it swells');
  boss.left = 0;
  run(8);
  assert.equal(b.done, true);
  assert.deepEqual(said.filter((x) => x !== 'crack'), ['risen', 'down', 'burst', 'over']);
});

test('another face, or sent away: it leaves nothing behind and can rise again', () => {
  const c = face();
  const boss = new Boss();
  boss.start();
  const f = new BossFight(c, boss);
  for (let i = 0; i < 30; i++) f.step(0.05, c);
  assert.ok(f.canGoOn());
  c.faceMesh = new Mesh();
  assert.ok(!f.canGoOn());
  const { b } = f;
  f.stop();
  assert.equal(b.done, true);
  assert.equal(b.boss, null);
  assert.equal(boss.on, true, 'its health is kept');
});

test('the end of the stream: a boss in the middle goes down in a few seconds', () => {
  const boss = new Boss();
  boss.start();
  boss.finish();
  let t = 0;
  while (boss.step(0.05) !== 'down') t += 0.05;
  assert.ok(t < 5, `${t} s`);
});
