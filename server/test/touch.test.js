// Ear Perfect and Smile Perfect: every sound they ask for is there, and it follows the hand. The wax comes off when it is scraped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SOUNDS, CATEGORIES } from '../../src/game/audio/sounds.js';
import EAR from '../../src/games/ear/sounds.js';
import SMILE from '../../src/games/smile/sounds.js';
import { Touch } from '../../src/games/touch.js';
import { evenOut } from '../../src/games/fx.js';
import { Film } from '../../src/games/ear/film.js';

const root = new URL('../../', import.meta.url);
const GAMES = { ear: [EAR, 'EarGame.jsx'], smile: [SMILE, 'SmileGame.jsx'] };

for (const [name, [own, page]] of Object.entries(GAMES)) {
  test(`${name}: the sound list and the files on disk agree`, () => {
    const dir = new URL(`public/assets/audio/${name}/`, root);
    const listed = new Set();
    for (const [id, def] of Object.entries(own)) {
      assert.ok(CATEGORIES.includes(def.category), `${id}: unknown category`);
      assert.ok(!SOUNDS[id], `${id} is also a shared sound`);
      assert.ok(def.files.length, `${id}: no files`);
      for (const f of def.files) for (const ext of ['ogg', 'mp3']) listed.add(`${f.split('/')[1]}.${ext}`);
      const all = { ...SOUNDS, ...own };
      if (def.bits) assert.ok(def.loop && all[def.bits.id] && !all[def.bits.id].loop, `${id}: bad bits`);
      for (const l of def.layers || []) assert.ok(all[l.id] && !all[l.id].loop && !all[l.id].layers, `${id}: bad layer`);
    }
    assert.deepEqual(fs.readdirSync(dir).sort(), [...listed].sort());
  });

  test(`${name}: every sound the game plays exists`, () => {
    const all = { ...SOUNDS, ...own };
    let n = 0;
    for (const file of ['engine.js', page]) {
      for (const line of fs.readFileSync(new URL(`src/games/${name}/${file}`, root), 'utf8').split('\n')) {
        const touch = line.includes('touch.play(');
        if (!touch && !line.includes('fx.play(')) continue;
        for (const [, id] of line.matchAll(/'([a-z]+(?:_[a-z0-9]+)+)'/g)) {
          if (/^(music|amb)_/.test(id)) continue;
          n += 1;
          assert.ok(all[id], `no sound called ${id}`);
          assert.equal(!!all[id].loop, touch, `${id}: only a loop follows the hand`);
        }
      }
    }
    assert.ok(n > 25, `only ${n} found`);
  });

  test(`${name}: sounds heard over and over have enough takes`, () => {
    for (const [id, def] of Object.entries(own)) if (/_(crack|crunch|candy)$/.test(id)) assert.ok(def.files.length >= 10, `${id} has only ${def.files.length}`);
  });
}

test('a touch sound rises with the hand, moves with it and lets go when it rests', () => {
  const on = new Map();
  const touch = new Touch({ loop: (key, id, o) => on.set(key, { id, ...o }), stop: (key) => on.delete(key) });
  touch.play('ear_scrape_loop', 0);
  touch.step(1 / 60);
  assert.equal(on.size, 0, 'nothing sounds before the hand moves');
  const hold = (level, sec, pan = 0) => {
    for (let t = 0; t < sec; t += 1 / 60) {
      touch.play('ear_scrape_loop', level, 1, pan);
      touch.step(1 / 60);
    }
  };
  hold(0.3, 0.3);
  const soft = on.get('ear_scrape_loop').volume;
  hold(0.9, 0.3, -0.5);
  const loud = on.get('ear_scrape_loop');
  assert.ok(loud.volume > soft + 0.4 && loud.pan === -0.5 && loud.bits);
  for (let i = 0; i < 30; i++) touch.step(1 / 60);
  assert.ok(on.get('ear_scrape_loop').volume < 0.05, 'fades when the hand rests');
  for (let i = 0; i < 60; i++) touch.step(1 / 60);
  assert.equal(on.size, 0, 'and stops');
  hold(0.5, 0.1);
  touch.stop();
  assert.equal(on.size, 0);
});

test('small pops come with the distance the hand goes, unevenly, and never while it rests', () => {
  const touch = new Touch({ loop() {}, stop() {} });
  let n = 0;
  const gaps = new Set();
  let last = 0;
  for (let i = 0; i < 20000; i++) { touch.step(1 / 60); if (touch.due('x', 0.01, 0.5)) { n += 1; gaps.add(i - last); last = i; } }
  assert.ok(n > 330 && n < 480, `${n}`);
  assert.ok(gaps.size > 15);
  for (let i = 0; i < 1000; i++) assert.ok(!touch.due('y', 0, 0.5) || i === 0);
  // a wild hand gets no more than can be counted
  n = 0;
  for (let i = 0; i < 600; i++) { touch.step(1 / 60); if (touch.due('z', 5, 0.1)) n += 1; }
  assert.ok(n > 80 && n < 200, `${n} in 10 seconds`);
});

test('scraping takes wax off where the pick is, and never makes more', () => {
  const film = new Film();
  film.reset(5);
  const full = film.total(0);
  let at = null;
  for (let y = 0.4; y < 0.7 && !at; y += 0.02) for (let x = 0; x < 1 && !at; x += 0.02) if (film.at({ x, y }) > 0.9) at = { x, y };
  assert.ok(at, 'there is wax');
  let last = full;
  let got = 0;
  for (let i = 0; i < 12; i++) {
    got += film.scrape(at, 0.2, 0.3);
    const now = film.total(0);
    assert.ok(now <= last + full * 1e-4);
    last = now;
  }
  assert.ok(got > 0.2 && film.at(at) < 0.1);
  assert.ok(last > full * 0.8, 'only there');
  assert.equal(film.scrape(at, 0, 0.3), 0);
  // the seam: just left of 0 is the same wall as just left of 1
  assert.equal(film.at({ x: -0.01, y: 0.5 }), film.at({ x: 0.99, y: 0.5 }));
  film.mark();
  assert.equal(film.start, film.total(0));
});

test('many sounds at once step back, a single one does not', () => {
  const even = evenOut();
  assert.ok(even(1, 0) === 1);
  let v = 1;
  for (let t = 10; t < 1000; t += 30) v = even(1, t);
  assert.ok(v < 0.6 && v > 0.1, `${v}`);
  assert.ok(even(1, 9000) > 0.99);
});
