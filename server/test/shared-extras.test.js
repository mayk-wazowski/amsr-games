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
