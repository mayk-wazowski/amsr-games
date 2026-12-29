// A pimple party on a full face: it never holds the picture up, and every spot it promised still lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Mesh, Vector3 } from 'three';
import { startSpecial } from '../../src/live/specials.js';
import { placeConditions } from '../../src/game/treatment/Surface.js';

const face = () => ({ blemishes: [], fx: { sparkle() {} }, sfx: { play() {} }, makeRoom() { return true; } });

/** Plays a party whose every nth search finds no place. Returns what landed. */
function party(fails) {
  const c = face();
  const landed = [];
  let n = 0;
  const layer = { addLiveSpot: ([{ type }]) => (fails(n++, type) ? false : (c.blemishes.push({ typeId: type, done: false }), true)) };
  const show = startSpecial({ type: 'party', by: 'Mia' }, c, (type) => landed.push(type));
  let steps = 0;
  while (!show.step(0.05, layer)) assert.ok((steps += 1) < 400, 'it ends');
  return landed;
}

test('a place that isn’t found at once is looked for again, so the whole party lands', () => {
  const all = party(() => false);
  assert.equal(all.length, 18);
  assert.equal(party((n) => n % 3 !== 0).length, 18);
});

test('a giant one without room comes as a small one, and a face with no room at all still ends the party', () => {
  const landed = party((_, type) => type === 'giantPimple');
  assert.equal(landed.length, 18);
  assert.ok(!landed.includes('giantPimple'));
  assert.equal(party(() => true).length, 0);
});

test('looking for a place stops when it is told to', () => {
  const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2));
  mesh.updateMatrixWorld(true);
  const areas = { forehead: { point: new Vector3(0, 0, 0.1), normal: new Vector3(0, 0, 1) } };
  const look = (stop) => {
    let asked = 0;
    const got = placeConditions(mesh, areas, [{ type: 'juicyPimple', area: 'forehead', count: 1 }], { radiusOf: () => 0.004, avoid: [{ pos: new Vector3(0, 0, 0.1), r: 1 }], stop: () => stop(asked++) });
    assert.equal(got.length, 0);
    return asked;
  };
  assert.ok(look(() => false) > 60);
  assert.ok(look((n) => n >= 5) <= 8);
});

test('a taken place is passed over without searching the skin there', () => {
  const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2));
  mesh.updateMatrixWorld(true);
  let looks = 0;
  const cast = mesh.raycast;
  mesh.raycast = function count(...a) { looks += 1; return cast.apply(this, a); };
  const areas = { forehead: { point: new Vector3(0, 0, 0.1), normal: new Vector3(0, 0, 1) } };
  const place = (avoid) => placeConditions(mesh, areas, [{ type: 'juicyPimple', area: 'forehead', count: 1 }], { radiusOf: () => 0.004, avoid });
  assert.equal(place([{ pos: new Vector3(0, 0, 0.1), r: 1 }]).length, 0);
  assert.equal(looks, 0);
  assert.equal(place([]).length, 1);
  assert.ok(looks > 0);
});

test('the first giant one of a party is as big as the gift, also when it needs a second look for a place', () => {
  for (const fail of [() => false, (n) => n === 0]) {
    const c = face();
    const sizes = [];
    let n = 0;
    const layer = { addLiveSpot: ([{ type, size }]) => (fail(n++) ? false : (c.blemishes.push({ typeId: type, done: false }), type === 'giantPimple' && sizes.push(size), true)) };
    const show = startSpecial({ type: 'party', by: 'Mia', size: 1.7 }, c, () => {});
    for (let i = 0; i < 400 && !show.step(0.05, layer); i++);
    assert.equal(sizes[0], 1.7);
    assert.ok(sizes.length > 1 && sizes.slice(1).every((x) => !x));
  }
});
