// What the game keeps to because of YouTube's rules (help pages read on Dec 27, 2026). README.md has the links.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOMERS } from '../../src/game/data/customers.js';
import { ChatWall } from '../../src/live/chatWall.js';
import { Goal } from '../../src/live/goal.js';
import { GIFT_LEVELS, LIVE_RULES, LiveQueue } from '../../src/live/liveQueue.js';
import { TESTS, pretend } from '../../src/live/tests.js';
import { nameOnScreen } from '../../src/live/viewerNames.js';

test('every customer is an adult, and nobody was brought by a parent', () => {
  for (const c of CUSTOMERS) {
    assert.ok(c.age >= 18, `${c.name} is ${c.age}`);
    assert.doesNotMatch(`${c.personality} ${c.story} ${c.intro}`, /\b(?:my (?:mom|mum|dad)|parents?|high school|teen\w*|kid)\b/i, c.name);
  }
});

test('a pretend viewer can be told from a real one wherever the name shows', () => {
  for (const t of TESTS.filter((x) => x.id !== 'rude')) {
    for (const e of pretend(t.id, { likes: 0 })) assert.match(nameOnScreen(e.name), /^Test /, t.id);
  }
  // the rude names test the filter: they show as "A viewer"
  for (const e of pretend('rude', {})) assert.equal(nameOnScreen(e.name), 'A viewer');
});

test('pretend likes, names and gifts leave the page, real ones stay', () => {
  const w = new ChatWall();
  const g = new Goal();
  g.set({ on: true, need: 10 });
  w.add({ kind: 'likesCounted', platform: 'youtube', total: 40 });
  w.add({ kind: 'follow', name: 'Bea', platform: 'youtube' });
  w.tick();
  g.add('gifts', 2);
  for (const id of ['likes', 'like', 'follow', 'gift-small', 'hello']) pretend(id, { likes: 0 }).forEach((e) => w.add(e));
  g.add('gifts', 3, true);
  for (let i = 0; i < 5; i++) w.tick();
  assert.equal(w.likes, 66);
  assert.equal(g.have, 5);
  w.dropTests();
  g.dropTest();
  const s = w.show();
  assert.equal(s.likes, 40);
  assert.equal(g.have, 2);
  assert.deepEqual(s.subs.map((x) => x.name), ['Bea']);
  assert.doesNotMatch(JSON.stringify(s), /Test /);
});

test('likes, follows and subscribers bring nothing, and a gift always brings the same thing', () => {
  assert.deepEqual(Object.keys(LIVE_RULES).sort(), ['comment', 'gift', 'member']);
  const q = new LiveQueue();
  for (const kind of ['like', 'follow', 'likesCounted']) assert.equal(q.push({ kind, name: 'Mia', who: 'UC1', platform: 'youtube', total: 5 }), null);
  assert.equal(q.length, 0);
  // no lucky draw: YouTube doesn't allow perks that only some members get at random
  const brings = (evt) => { const one = new LiveQueue(); one.push(evt); return one.items.map((i) => i.type).sort().join(); };
  for (const evt of [{ kind: 'member' }, ...GIFT_LEVELS.map((l) => ({ kind: 'gift', size: l.level }))]) {
    const first = brings({ ...evt, name: 'Mia', platform: 'youtube' });
    assert.ok(first);
    for (let i = 0; i < 20; i++) assert.equal(brings({ ...evt, name: `Fan${i}`, platform: 'youtube' }), first);
  }
});
