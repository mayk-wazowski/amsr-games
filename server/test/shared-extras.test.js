// The extras shared by all four games (src/extras).
import test from 'node:test';
import assert from 'node:assert/strict';

const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };

test('play next: a game not played yet first, then the one that waited longest, never the same one', async () => {
  const { nextGame, notePlayed } = await import('../../src/extras/played.js');
  assert.equal(nextGame('pore-perfect', {}).id, 'ear-perfect');
  assert.equal(nextGame('pop-perfect', {}).id, 'pore-perfect');
  assert.equal(nextGame('pore-perfect', { 'pore-perfect': 9, 'ear-perfect': 5 }).id, 'smile-perfect');
  assert.equal(nextGame('pore-perfect', { 'pore-perfect': 9, 'ear-perfect': 5, 'smile-perfect': 3, 'pop-perfect': 7 }).id, 'smile-perfect');
  for (const g of ['pore-perfect', 'ear-perfect', 'smile-perfect', 'pop-perfect']) assert.notEqual(nextGame(g, { [g]: 0, 'ear-perfect': 'odd' }).id, g);
  notePlayed('ear-perfect', 50);
  assert.equal(nextGame('pore-perfect').id, 'smile-perfect');
  box.set('asmrgames.played.v1', '{broken');
  assert.equal(nextGame('pore-perfect').id, 'ear-perfect');
});

test('the picture to keep: every game, on a phone and on a computer', async () => {
  const { drawResultCard } = await import('../../src/game/resultCard.js');
  const seen = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'measureText' ? (t) => ({ width: String(t).length * 20 }) : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'fillText' ? (t) => seen.push(t) : () => {}), set: () => true });
  const make = (width, height) => ({ width, height, getContext: () => ctx });
  const pic = { width: 800, height: 800 };
  const stack = drawResultCard({ before: pic, after: pic, game: 'Ear Perfect', square: true, tall: true, facts: [{ value: '19 mm', label: 'bubblegum wax' }], note: 'A made-up ear' }, make);
  assert.deepEqual([stack.width, stack.height], [1080, 1920]);
  const wide = drawResultCard({ before: pic, after: null, game: 'Pop Perfect', whole: true, facts: [] }, make);
  assert.deepEqual([wide.width, wide.height], [1600, 900]);
  for (const t of ['Ear Perfect', 'Pop Perfect', 'Before', 'After', '19 mm', 'A made-up ear']) assert.ok(seen.includes(t), t);
});

test('today’s special: the same for everybody that day, another one the next day, remembered when done', async () => {
  const { DAILY_NAMES, dailyDone, dailySeed, dayNumber, markDaily } = await import('../../src/extras/daily.js');
  assert.equal(dayNumber(new Date(2026, 11, 31, 0, 5)), dayNumber(new Date(2026, 11, 31, 23, 55)));
  assert.equal(dayNumber(new Date(2027, 0, 1)) - dayNumber(new Date(2026, 11, 31)), 1);
  const { makeVisit: ears } = await import('../../src/games/ear/cases.js');
  const { makeVisit: smile } = await import('../../src/games/smile/cases.js');
  const kinds = new Set();
  for (let day = 20000; day < 20030; day++) {
    for (const g of Object.keys(DAILY_NAMES)) assert.ok(Number.isInteger(dailySeed(g, day)) && dailySeed(g, day) >= 0);
    assert.notEqual(dailySeed('ear-perfect', day), dailySeed('smile-perfect', day));
    const seed = dailySeed('ear-perfect', day);
    assert.deepEqual(ears(seed), ears(seed));
    assert.deepEqual(smile(seed), smile(seed));
    kinds.add(`${ears(seed)[0].kind} ${smile(dailySeed('smile-perfect', day)).kind}`);
  }
  assert.ok(kinds.size > 8, 'the days differ');
  assert.equal(dailyDone('ear-perfect', 5), false);
  markDaily('ear-perfect', 5);
  markDaily('pop-perfect', 5);
  assert.equal(dailyDone('ear-perfect', 5), true);
  assert.equal(dailyDone('ear-perfect', 6), false);
});

test('today’s sheet: the same colours and gifts from the same seed, on every screen size', async () => {
  const { dailySheet, hideGifts } = await import('../../src/games/pop/sheets.js');
  const { rng } = await import('../../src/games/ear/noise.js');
  const looks = new Set();
  for (let seed = 1; seed < 25; seed++) {
    const make = (w, h) => {
      const r = rng(seed);
      const s = dailySheet(r);
      const { bubbles } = s.layout(w, h);
      hideGifts(bubbles, '🦆', r);
      return { s, bubbles };
    };
    const a = make(370, 700);
    const b = make(370, 700);
    assert.deepEqual(a.bubbles, b.bubbles);
    assert.ok(a.bubbles.every((x) => /^#/.test(x.color)), 'every bubble has a colour');
    assert.equal(a.bubbles.filter((x) => x.gift?.type === 'toy').length, 1);
    assert.equal(make(1300, 640).s.theme, a.s.theme);
    looks.add(a.s.theme + a.bubbles.map((x) => x.color).join());
  }
  assert.ok(looks.size > 20);
});
