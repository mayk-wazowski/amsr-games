// Chat votes: one vote for each account, a fair result, and nothing that rewards voting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VOTE_KINDS, VOTE_SPOTS, VOTE_TOOLS, Vote, cleanVoteSettings, readVote, some } from '../../src/live/vote.js';
import { ChatWall } from '../../src/live/chatWall.js';
import { BLEMISH_TYPES } from '../../src/game/data/blemishTypes.js';
import { TOOL_BY_ID } from '../../src/game/data/tools.js';

const THREE = [{ id: 'a', label: 'Nora' }, { id: 'b', label: 'Big cyst' }, { id: 'c', label: 'Kai' }];
const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('what counts as a vote', () => {
  for (const t of ['2', ' 2 ', '!2', '#2', '2!!', '2 2 2', '2️⃣', '２', 'option 2', 'vote 2', 'big cyst', 'BIG CYST!']) assert.equal(readVote(t, THREE), 1, t);
  for (const t of ['0', '4', '22', '12', '1 2', '2 much', 'I like 2', '', null, 'cyst', '1'.repeat(70)]) assert.equal(readVote(t, THREE), -1, String(t));
});

test('one vote for each account, the last one counts, under any of their keys', () => {
  const v = new Vote(null, Date.now, () => 0);
  assert.equal(v.take(['x'], '1'), null, 'no vote is open');
  assert.ok(v.start('face', THREE));
  assert.ok(!v.start('spot', THREE), 'one at a time');
  assert.deepEqual(v.take(['id:1', 'handle:@mia'], '1'), { n: 0 });
  for (let i = 0; i < 50; i++) v.take(['handle:@mia'], '3');
  v.take(['id:2'], '2');
  assert.deepEqual(v.counts, [0, 1, 1]);
  assert.deepEqual(v.take([], '2'), { ignored: 'noid' });
  assert.equal(v.take(['id:3'], 'hello all'), null, 'a comment stays a comment');
  assert.deepEqual(v.shown.options.map((o) => [o.n, o.part, o.ahead]), [[1, 0, false], [2, 50, true], [3, 50, true]]);
});

test('the result: the most votes, a tie by chance, and nothing when nobody voted', () => {
  const run = (votes, random) => {
    const v = new Vote(null, Date.now, random);
    v.start('spot', THREE);
    votes.forEach((n, i) => v.take([`id:${i}`], String(n)));
    let won = null;
    for (let i = 0; i < 200 && !won; i++) won = v.step(450);
    return [won, v];
  };
  const [won, v] = run([2, 2, 1, 3, 2]);
  assert.deepEqual(won, { kind: 'spot', id: 'b', label: 'Big cyst', votes: 5 });
  assert.equal(v.pending.id, 'b');
  assert.equal(v.open, null);
  assert.equal(run([1, 3], () => 0)[0].id, 'a');
  assert.equal(run([1, 3], () => 0.99)[0].id, 'c');
  const [none, w] = run([]);
  assert.ok(none.none);
  assert.equal(w.pending, null);
});

test('a tool is only a wish: nothing is left to do for the game', () => {
  const v = new Vote();
  v.start('tool', VOTE_TOOLS.slice(0, 3));
  v.take(['id:1'], 'vacuum');
  while (v.open) v.step(450);
  assert.equal(v.pending, null);
  assert.equal(v.last.label, 'Vacuum');
});

test('ten thousand votes at once, and a runaway', () => {
  const v = new Vote();
  v.start('face', THREE);
  const t = performance.now();
  for (let i = 0; i < 45000; i++) v.take([`id:${i}`], String((i % 3) + 1));
  assert.ok(performance.now() - t < 1500);
  assert.equal(v.total, 40000);
  v.save();
});

test('a restart in the middle keeps the votes; pretend ones leave with the first real viewer', () => {
  const store = memory();
  let now = 1e12;
  const v = new Vote(store, () => now);
  v.start('face', THREE);
  v.take(['id:1', 'handle:@mia'], '1');
  v.take(['id:2'], '2');
  v.take(['test:id:3'], '2');
  v.step(10000);
  v.save();
  const again = new Vote(store, () => now + 4000);
  assert.deepEqual(again.counts, [1, 1, 0]);
  again.take(['handle:@mia'], '2');
  assert.deepEqual(again.counts, [0, 2, 0]);
  assert.equal(new Vote(store, () => now + 10 * 60e3).open, null, 'not the one of an old stream');
  v.dropTests();
  assert.deepEqual(v.counts, [1, 1, 0]);
  while (again.open) again.step(1000);
  assert.equal(new Vote(store, () => now + 6000).pending.id, 'b', 'what won still comes');
  again.startOver();
  assert.equal(new Vote(store, () => now + 6000).pending, null);
});

test('by themselves: never at first, then the switched-on ones take turns', () => {
  const store = memory();
  const v = new Vote(store);
  assert.equal(v.step(1e9), null);
  assert.equal(v.due(), null);
  v.set({ every: 10 });
  v.step(599e3);
  assert.equal(v.due(), null);
  v.step(1e3);
  assert.equal(v.due(), 'face');
  v.start('face', THREE);
  v.step(1e6);
  v.arrived();
  v.step(600e3);
  assert.equal(v.due(), 'spot');
  v.start('spot', THREE);
  v.set({ on: false });
  assert.equal(v.open, null, 'the switch closes an open one');
  v.step(1e9);
  assert.equal(v.due(), null);
  assert.deepEqual(new Vote(store).settings, { on: false, every: 10, face: true, spot: true, tool: false });
  assert.deepEqual(cleanVoteSettings({ on: 'yes', every: 7, tool: true }), { on: true, every: 0, face: true, spot: true, tool: true });
});

test('every choice is something the game has', () => {
  for (const s of VOTE_SPOTS) assert.ok(BLEMISH_TYPES[s.id], s.id);
  for (const t of VOTE_TOOLS) assert.ok(TOOL_BY_ID[t.id], t.id);
  assert.equal(VOTE_KINDS.length, 3);
  assert.equal(new Set(some(VOTE_SPOTS, 3)).size, 3);
  assert.equal(some([1], 3).length, 1);
});

test('the page shows the vote, and votes don’t push out what people say', () => {
  const w = new ChatWall();
  let now = 1e6;
  w.tellVote({ title: 'x', options: [] });
  assert.ok(w.tick(now).vote);
  w.tellVote({ title: 'x', options: [] });
  assert.equal(w.tick(now), null, 'the same again changes nothing');
  w.add({ kind: 'comment', name: 'Mia', text: 'hello', platform: 'youtube' }, now);
  w.tick(now);
  for (let i = 0; i < 20; i++) { w.add({ kind: 'comment', name: `Fan${i}`, text: '2', vote: true, platform: 'youtube' }, now); w.tick((now += 1100)); }
  assert.equal(w.show().comments.length, 5);
  assert.equal(w.show().comments[0].name, 'Mia');
});
