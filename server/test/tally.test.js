// The count of a stream: a number that only goes up, and the longest one with a viewer's name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Tally } from '../../src/live/tally.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const spot = (by, mm) => ({ type: 'blemishDone', by, mm });

test('pores, hairs and spots add up, also when a nose fills up again', () => {
  const t = new Tally(store());
  for (const out of [3, 10, 40]) t.hear({ type: 'pores', id: 'b1', out, longest: 4 });
  t.hear({ type: 'blemishDone', many: true }); // the nose itself was counted pore by pore
  t.hear(spot(null, 6));
  t.hear({ type: 'hairs', id: 'b2', out: 1 });
  t.hear({ type: 'hairs', id: 'b2', out: 2 });
  assert.equal(t.state.out, 43);
  t.hear({ type: 'pores', id: 'b1', out: 5, longest: 4 }); // the same nose, filled up again
  t.hear({ type: 'pores', id: 'b1', out: 0, longest: 0 });
  t.hear({ type: 'pores', id: 'b1', out: 2, longest: 0 });
  assert.equal(t.state.out, 50);
});

test('the longest one keeps its name, and a message comes only for a real record, not too often', () => {
  let now = 0;
  const news = [];
  const t = new Tally(store(), () => now);
  t.onNews = (name, said) => news.push(`${name} ${said}`);
  for (let i = 0; i < 6; i++) t.hear(spot(`Mia ${i}`, 5 + i));
  assert.deepEqual(news, ['Mia 5 has the longest one: 10 mm!']);
  t.hear(spot('Nico', 12)); // so soon after: it counts, without a message
  assert.equal(t.state.longest.by, 'Nico');
  assert.equal(news.length, 1);
  now += 60000;
  t.hear(spot('Bea', 9));
  t.hear(spot('Test Ana412', 30)); // a pretend viewer holds no record
  assert.equal(t.state.longest.mm, 12);
  t.hear(spot('Bea', 14.26));
  assert.equal(news.at(-1), 'Bea has the longest one: 14.3 mm!');
});

test('round numbers are told once', () => {
  const news = [];
  const t = new Tally(store());
  t.onNews = (name) => news.push(name);
  for (let out = 1; out <= 2600; out++) t.hear({ type: 'pores', id: 'a', out, longest: 0 });
  assert.deepEqual(news, ['100', '250', '500', '1,000', '2,000']);
});

test('a reload goes on with it, a new stream starts from zero, and a broken save does no harm', () => {
  const s = store();
  const t = new Tally(s);
  t.hear(spot('Mia', 8));
  assert.deepEqual(new Tally(s).state, { out: 1, spots: 1, longest: { mm: 8, by: 'Mia' } });
  t.startOver();
  assert.deepEqual(new Tally(s).state, { out: 0, spots: 0, longest: null });
  s.setItem('poreperfect.live.tally', '{"out":-4,"longest":{"mm":"x"}}');
  assert.deepEqual(new Tally(s).state, { out: 0, spots: 0, longest: null });
  s.setItem('poreperfect.live.tally', 'nonsense');
  assert.equal(new Tally(s).state.out, 0);
});
