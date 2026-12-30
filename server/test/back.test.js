// The back: another place to pop, made by our own script. It has the same five places as a face, and no hairs of a face.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { AREA_LABELS, BACK_LABELS } from '../../src/game/character/faceAreas.js';
import { Extras } from '../../src/live/extras.js';

const root = new URL('../../public', import.meta.url).pathname;
const { models } = JSON.parse(readFileSync(`${root}/assets/characters/manifest.json`, 'utf8'));

test('the back has its files, its places and its name', () => {
  const b = models.customer_back;
  assert.ok(b.isBack && b.displayName === 'The back');
  for (const f of [b.url, b.urlLite, b.portrait]) assert.ok(existsSync(root + f), f);
  assert.ok(statSync(root + b.urlLite).size < 1.6e6, 'light on phones');
  assert.deepEqual(Object.keys(b.anchors).sort(), Object.keys(AREA_LABELS).sort());
  assert.deepEqual(Object.keys(BACK_LABELS), Object.keys(AREA_LABELS));
  for (const a of Object.values(b.anchors)) assert.ok(a.spread > 0.02 && a.normal[2] > 0.8);
});

test('no brows, beard or nose hair on a back', () => {
  const x = new Extras();
  const seen = new Set();
  for (let i = 0; i < 4000; i++) {
    const t = x.step(1000, { onFace: [], waiting: 0, room: 9, bare: true });
    if (t) { seen.add(t); x.done(t, true); }
  }
  assert.deepEqual([...seen], ['bigCyst']);
});
