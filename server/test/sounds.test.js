// The sound list and the files on disk have to agree: a missing take is a silent pop on the stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SOUNDS, CATEGORIES } from '../../src/game/audio/sounds.js';
import { RECORDINGS } from '../../src/game/audio/recordings.js';

const root = new URL('../../public/assets/audio/', import.meta.url);
const there = (file) => ['ogg', 'mp3'].every((ext) => fs.existsSync(new URL(`${file}.${ext}`, root)));

test('every sound has all its files, as OGG and MP3', () => {
  for (const [id, def] of Object.entries(SOUNDS)) {
    assert.ok(CATEGORIES.includes(def.category), `${id}: unknown category`);
    assert.ok(def.files.length, `${id}: no files`);
    for (const f of def.files) assert.ok(there(f), `${id}: ${f} is missing`);
  }
  for (const [id, rec] of Object.entries(RECORDINGS)) {
    assert.ok(SOUNDS[id], `recordings: no sound called ${id}`);
    for (const f of rec.files) assert.ok(there(f), `recordings: ${f} is missing`);
  }
});

test('layers and bits point at short sounds that exist', () => {
  for (const [id, def] of Object.entries(SOUNDS)) {
    for (const l of [...(def.layers || []), ...(def.bits ? [def.bits] : [])]) {
      assert.ok(SOUNDS[l.id], `${id}: no sound called ${l.id}`);
      assert.ok(!SOUNDS[l.id].loop && !SOUNDS[l.id].layers, `${id}: ${l.id} has to be a plain one-shot`);
      for (const r of [l.volume, l.rate, l.delay].filter(Boolean)) assert.ok(r.length === 2 && r[0] <= r[1], `${id}: ${l.id} has a bad range`);
    }
    if (def.bits) assert.ok(def.loop, `${id}: only a loop has bits`);
  }
});

test('sounds heard over and over have enough takes', () => {
  for (const id of ['pop', 'pop_juicy', 'strand_pull', 'pore_suck', 'pore_tick', 'squelch', 'stretch_bit', 'peel_bit']) {
    assert.ok(SOUNDS[id].files.length >= 12, `${id} has only ${SOUNDS[id].files.length}`);
  }
});
