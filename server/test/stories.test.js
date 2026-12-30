// The customers with a story (src/game/data/stories.js) and the light files that phones load.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { CUSTOMERS } from '../../src/game/data/customers.js';
import { BLEMISH_TYPES } from '../../src/game/data/blemishTypes.js';
import { FREEPLAY_KINDS, spreadCounts } from '../../src/game/data/caseMix.js';
import { STORIES, clockText, dailyStory } from '../../src/game/data/stories.js';

const PUBLIC = new URL('../../public', import.meta.url).pathname;
const read = (p) => JSON.parse(fs.readFileSync(`${PUBLIC}${p}`, 'utf8'));
const faces = read('/assets/characters/manifest.json');

test('every story has its lines, a clock and its own face', () => {
  assert.ok(STORIES.length >= 6);
  assert.equal(new Set(STORIES.map((s) => s.id)).size, STORIES.length);
  assert.equal(new Set(STORIES.map((s) => s.face)).size, STORIES.length, 'two customers in a row must not look the same');
  for (const s of STORIES) {
    assert.ok(faces.models[s.face]?.url, `${s.id}: no face ${s.face}`);
    assert.ok(s.hello.length >= 1 && s.hello.length <= 2, s.id);
    for (const k of ['first', 'half', 'almost', 'end', 'early']) assert.ok(s[k], `${s.id}: ${k}`);
    for (const line of [...s.hello, s.first, s.half, s.almost, s.nose, s.ouch].filter(Boolean)) assert.ok(line.length <= 62, `too long for a bubble: ${line}`);
    assert.ok(s.end.length <= 100, `${s.id}: end`);
  }
});

test('the skin of every story is a short round of cases that exist', () => {
  const kinds = new Map(FREEPLAY_KINDS.map((k) => [k.type, k]));
  for (const s of STORIES) {
    const conditions = s.where || spreadCounts(s.cases, 7);
    const n = conditions.reduce((a, c) => a + c.count, 0);
    assert.ok(n >= 5 && n <= 9, `${s.id}: ${n} cases`);
    for (const c of conditions) assert.ok(BLEMISH_TYPES[c.type], c.type);
    for (const [type, count] of Object.entries(s.cases || {})) assert.ok(count <= kinds.get(type)?.max, `${s.id}: ${type}`);
  }
});

test('the clock follows the work and nobody is ever late', () => {
  for (const s of STORIES) {
    let last = Infinity;
    for (let f = 0; f < 1; f += 0.05) {
      const min = Number(clockText(s, f).match(/in (\d+) min/)[1]);
      assert.ok(min > 0 && min <= last, `${s.id} at ${f}`);
      last = min;
    }
    assert.match(clockText(s, 1), /just in time/);
  }
});

test('the daily customer is the same for everybody on a day, and another one the next', () => {
  const a = dailyStory(new Date(2027, 0, 5, 0, 1));
  const b = dailyStory(new Date(2027, 0, 5, 23, 59));
  assert.deepEqual([a.story.id, a.seed], [b.story.id, b.seed]);
  const week = Array.from({ length: STORIES.length }, (_, i) => dailyStory(new Date(2027, 0, 1 + i)).story.id);
  assert.equal(new Set(week).size, STORIES.length);
});

test('a story never takes the place of what a campaign customer has', () => {
  // the campaign customers' own `story` is a text; the round keeps the Freeplay one under another name
  assert.equal(typeof CUSTOMERS[0].story, 'string');
  const src = fs.readFileSync(new URL('../../src/app/stories.js', import.meta.url), 'utf8');
  assert.match(src, /tale: story/);
});

test('the light files for phones are there and much smaller', () => {
  const env = read('/assets/environments/manifest.json');
  const size = (u) => fs.statSync(PUBLIC + u).size;
  assert.ok(size(env.room.urlLite) < size(env.room.url) / 2);
  assert.ok(size(env.environmentMap.urlLite) < size(env.environmentMap.url) / 2);
  for (const ev of Object.values(faces.outfits.events)) for (const p of ev.pieces) assert.ok(size(p.url) > 1000, p.url);
  for (const m of Object.values(faces.models)) if (m.urlLite) assert.ok(size(m.urlLite) < size(m.url));
});
