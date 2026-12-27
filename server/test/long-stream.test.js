// Hours of streaming: what the game keeps in memory must not grow with every face, round or viewer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FaceShelf } from '../../src/game/character/faceShelf.js';
import { COMING, needsPicture, roomIsStill } from '../../src/game/scene/roomState.js';
import { Strand } from '../../src/game/treatment/Fx.js';
import { createServer } from 'vite';

/** Loads a file of the game that only the build tool understands. */
async function load(file) {
  const vite = await createServer({ root: new URL('../..', import.meta.url).pathname, configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    return await vite.ssrLoadModule(file);
  } finally {
    await vite.close();
  }
}

/** A loader like useGLTF: it hands out the same face until it has to forget it, and counts what is still held. */
function loader() {
  const cache = new Map();
  const held = new Set();
  const track = (x) => {
    held.add(x);
    x.addEventListener('dispose', () => held.delete(x));
    return x;
  };
  const load = (url) => {
    if (cache.has(url)) return cache.get(url);
    const picture = { open: true, close() { this.open = false; } };
    const map = track(new THREE.Texture(picture));
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(track(new THREE.BufferGeometry()), new THREE.MeshStandardMaterial({ map, normalMap: track(new THREE.Texture()) })));
    cache.set(url, { scene, picture, map });
    return cache.get(url);
  };
  const shelf = new FaceShelf((url) => cache.delete(url));
  /** Shows a face the way CharacterModel.jsx does; returns { gltf, leave }. */
  const show = (url) => {
    shelf.want(url);
    const gltf = load(url);
    const model = gltf.scene.clone(true);
    model.children[0].geometry = track(new THREE.BufferGeometry()); // the rounder copy smoothHead.js makes
    return { gltf, leave: shelf.put(url, [gltf.scene, model]) };
  };
  return { cache, held, shelf, show };
}

test('changing faces for hours keeps only the face on screen in memory', () => {
  const { cache, held, shelf, show } = loader();
  let now = show('a');
  shelf.tidy('a');
  const one = held.size;
  for (let round = 0; round < 3; round++) {
    for (const url of ['b', 'c', 'd', 'a']) {
      const old = now;
      old.leave();
      now = show(url);
      assert.equal(old.gltf.picture.open, true, 'nothing goes before the new face was drawn');
      shelf.tidy(url);
      assert.equal(old.gltf.picture.open, false);
      assert.equal(now.gltf.picture.open, true, 'a face that is picked again comes back whole');
      assert.equal(held.size, one);
      assert.deepEqual([...cache.keys()], [url]);
    }
  }
});

test('the face on screen is never taken away while another one is loading, or when it is picked again quickly', () => {
  const { held, shelf, show } = loader();
  const a = show('a');
  a.leave();
  a.leave = shelf.put('a', []); // React's strict mode runs effects twice
  shelf.tidy('a');
  shelf.want('b'); // on its way
  shelf.tidy('a');
  a.leave();
  const again = show('a'); // back before b was there
  assert.equal(again.gltf, a.gltf);
  shelf.tidy('b'); // too late, nobody wants it
  shelf.tidy('a');
  assert.equal(again.gltf.picture.open, true);
  assert.ok(held.has(again.gltf.map));
});

test('the tools get ready only when the room is all there and out of focus, or every shader is built again mid-round', () => {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  room.name = 'Room';
  scene.add(room);
  const piece = (color) => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color }));
  const coming = new THREE.Group();
  coming.name = COMING;
  room.add(coming);
  const s = { meshes: -1, count: 0 };
  assert.equal(needsPicture(room, s), false, 'nothing to take a picture of yet');
  assert.equal(roomIsStill(scene, true), false);
  room.add(piece(1), piece(2), piece(3));
  assert.equal(needsPicture(room, s), true);
  assert.equal(needsPicture(room, s), false);
  assert.equal(roomIsStill(scene, true), false, 'one piece is still loading');
  assert.equal(roomIsStill(scene, false), false);
  coming.removeFromParent();
  const cart = piece(4);
  room.add(cart);
  assert.equal(needsPicture(room, s), true);
  assert.equal(roomIsStill(scene, true), false, 'only once it was looked at without a change');
  assert.equal(needsPicture(room, s), false);
  assert.equal(roomIsStill(scene, true), true);

  // a hot computer: the game gets simpler, furniture leaves and comes back. No new picture, that would be a hiccup
  cart.removeFromParent();
  assert.equal(needsPicture(room, s), false);
  room.add(cart);
  assert.equal(needsPicture(room, s), false);
  assert.equal(roomIsStill(scene, true), true);
  room.children[0].material.color.set(9); // another theme is worth one
  assert.equal(needsPicture(room, s), true);
});

test('a popped spot gives back the places of its beads too', async () => {
  const { Blemish } = await load('/src/game/treatment/Blemishes.js');
  const strand = new Strand(5, new THREE.MeshBasicMaterial(), 'low');
  let gone = 0;
  strand.mesh.addEventListener('dispose', () => (gone += 1));
  Blemish.prototype.dispose.call({ strand });
  assert.equal(gone, 1);
});

test('a slow start does not make the picture blurry for the whole stream', () => {
  // (GameCanvas.jsx needs a real page to run, so this reads it)
  const code = readFileSync(new URL('../../src/game/scene/GameCanvas.jsx', import.meta.url), 'utf8');
  const decline = code.slice(code.indexOf('onDecline='), code.indexOf('onIncline='));
  assert.ok(decline.indexOf('toolsReady) return') > 0 && decline.indexOf('toolsReady) return') < decline.indexOf('declines.current += 1'), 'while the game loads nothing is counted');
});

test('every strip and patch gives back the pictures that were drawn for it alone, and never the shared ones', async () => {
  const { SkinSheet, wear } = await load('/src/game/tools/MoreTools.js');
  const gone = [];
  const picture = (name, shared) => {
    const t = new THREE.Texture();
    t.userData.shared = shared;
    t.addEventListener('dispose', () => gone.push(name));
    return t;
  };
  const sheet = () => Object.assign(Object.create(SkinSheet.prototype), {
    mesh: new THREE.Mesh(), geo: new THREE.BufferGeometry(),
    mat: new THREE.MeshBasicMaterial({ map: picture('clean') }), mat2: new THREE.MeshBasicMaterial({ map: picture('used') }),
  });
  const a = sheet();
  wear(a.mat, picture('shared clean', true));
  wear(a.mat2, picture('shared used', true));
  assert.deepEqual(gone, ['clean', 'used']);
  a.dispose();
  assert.deepEqual(gone, ['clean', 'used']);
  gone.length = 0;
  sheet().dispose(); // taken off before the shared pictures came
  assert.deepEqual(gone, ['clean', 'used']);
});
