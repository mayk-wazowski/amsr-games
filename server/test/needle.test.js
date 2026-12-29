// The needle: which holes it sews, stitch by stitch, and that nothing of it stays behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { createServer } from 'vite';
import { SurfaceAnchor, castOnto } from '../../src/game/treatment/Surface.js';
import { TOOL_BY_ID } from '../../src/game/data/tools.js';
import { TOOL_UNLOCKS } from '../../src/game/progression/catalog.js';

const vite = await createServer({ root: new URL('../..', import.meta.url).pathname, configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { NeedleTool, canSew, makeNeedle, stitchesFor } = await vite.ssrLoadModule('/src/game/tools/NeedleTool.js');
await vite.close();

function setup(typeId = 'giantPimple', size = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 48, 32), new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  const hit = castOnto(mesh, new THREE.Vector3(0.01, 0.01, 1), new THREE.Vector3(0, 0, -1));
  const b = { typeId, size, r: 0.009, seed: 0.3, healed: 0, residue: 1, anchor: new SurfaceAnchor(mesh, hit), pos: new THREE.Vector3(), normal: new THREE.Vector3(), get open() { return this.healed < 1; } };
  b.anchor.world(b.pos, b.normal);
  const said = [];
  const closed = [];
  const camera = new THREE.PerspectiveCamera();
  camera.position.z = 1;
  camera.updateMatrixWorld(true);
  const ctx = {
    faceMesh: mesh, group: new THREE.Group(), camera, hit: { point: b.pos.clone(), wn: b.normal }, scale: 1, prepBonus: 1, customer: {},
    yard: { items: [], fade() {} }, blood: { wipe() {} }, sfx: { play() {} }, hint: (t) => said.push(t), react() {}, holeClosed: (x, how) => closed.push(how), holeAt: () => (b.open ? b : null),
  };
  const tool = new NeedleTool(ctx);
  const ghost = makeNeedle();
  const run = (s) => { for (let t = 0; t < s; t += 1 / 60) { tool.update(1 / 60); if (b.seam && !b.seam.update(1 / 60)) { b.seam.dispose(); b.seam = null; b.sew = 0; } tool.ride(ghost); } };
  return { b, ctx, tool, run, said, closed };
}

test('the needle is in the tray, free, with its own picture', async () => {
  assert.equal(TOOL_BY_ID.needle.stage, 'clean');
  assert.equal(TOOL_UNLOCKS.needle, 1);
  assert.ok((await readFile(new URL('../../public/assets/icons/tool_needle.png', import.meta.url))).length > 2000);
});

test('only big holes are sewn, and bigger ones get more stitches', () => {
  assert.ok(canSew({ open: true, typeId: 'giantPimple' }) && canSew({ open: true, typeId: 'bigCyst' }));
  assert.ok(!canSew({ open: true, typeId: 'juicyPimple' }) && !canSew({ open: false, typeId: 'giantPimple' }) && !canSew(null));
  const n = [0.8, 1, 1.8].map((size) => stitchesFor({ typeId: 'giantPimple', size }));
  assert.deepEqual(n, [3, 4, 6]);
  const small = setup('juicyPimple');
  assert.equal(small.tool.down(), false);
  assert.equal(small.said.length, 1, 'it says what it is for');
});

test('one press is one stitch, holding on sews it closed, and the thread fades away', () => {
  const { b, ctx, tool, run, closed } = setup();
  assert.ok(tool.down());
  tool.up();
  run(1.4);
  assert.equal(b.residue, 0, 'cleaned out first');
  assert.equal(Math.round(b.seam.sewn), 1);
  assert.equal(tool.phase, '', 'and it waits for the next press');
  const half = b.sew;
  run(2);
  assert.equal(b.sew, half, 'the stitches hold while nobody works on it');
  assert.ok(b.open);
  tool.down();
  run(2.6);
  tool.up();
  assert.ok(!b.open);
  assert.deepEqual(closed, ['stitch']);
  assert.equal(b.sew, 1);
  assert.equal(ctx.group.children.length, 2, 'the seam and the thread in the hand');
  assert.ok(!ctx.group.children.some((o) => o !== b.seam.group && o.visible));
  run(16);
  assert.equal(b.seam, null);
  assert.equal(b.sew, 0);
  tool.dispose();
  assert.equal(ctx.group.children.length, 0);
});

test('letting go of the needle, or the hole closing by itself, leaves nothing hanging', () => {
  const a = setup('bigCyst');
  a.tool.down();
  a.run(0.9);
  a.tool.release(); // another tool was picked in the middle of a stitch
  assert.equal(a.tool.t, null);
  assert.equal(a.b.seam.sewn % 1, 0);
  a.run(1);
  a.b.healed = 1; // the cleanser closed it
  a.run(17);
  assert.equal(a.b.seam, null);
  const c = setup();
  c.tool.down();
  c.run(0.9);
  c.b.gone = true; // taken off the face
  c.run(0.1);
  assert.equal(c.tool.phase, '');
  assert.equal(c.closed.length, 0);
});
