// Hours of streaming: what the game keeps in memory must not grow with every face, round or viewer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FaceShelf } from '../../src/game/character/faceShelf.js';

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
