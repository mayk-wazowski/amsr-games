// Playing in front of viewers: what must never stay stuck in the hand or on the face. (The game's own files need Vite, so it loads them here.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { Mesh, Vector3 } from 'three';
import { startSpecial } from '../../src/live/specials.js';

const vite = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
test.after(() => vite.close());
const { TreatmentController } = await vite.ssrLoadModule('/src/game/treatment/TreatmentController.js');

/** A controller with its tools in hand and no picture. */
function hands(t) {
  const c = new TreatmentController();
  globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) }) };
  c.attach({ root: null, camera: {}, gl: null, size: { width: 400, height: 700 } });
  t.after(() => c.dispose());
  c.el = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 700, width: 400, height: 700 }) };
  c.free = true;
  c.autoTool = true;
  return c;
}
const spot = (x, tools, more) => ({ pos: new Vector3(x, 0, 0), r: 0.004, done: false, def: { id: 'spot', tools }, dispose() {}, ...more });
/** A press at x: does a tool take it, and which one? */
function press(c, x) {
  c.hit = { point: new Vector3(x, 0, 0) };
  c.hover = c.blemishes.find((b) => !b.done && b.pos.distanceTo(c.hit.point) < b.r * 2) || null;
  c.camera = { position: new Vector3(0, 0, 0.6), fov: 30 };
  return c.shouldEngage() ? c.tool : null;
}

test('a used towel or the clay in hand: a press on a pimple still takes the right tool', (t) => {
  const c = hands(t);
  c.blemishes = [spot(0, ['swabs'])];
  c.tool = 'mask';
  assert.equal(press(c, 0), 'swabs');
  c.tool = 'towel';
  assert.equal(press(c, 0), 'towel', 'the first press lays it on the face');
  c.tools.towel.done = true;
  assert.equal(press(c, 0), 'swabs');
  c.tool = 'towel';
  assert.equal(press(c, 0.2), null, 'bare skin still turns the head');
});

test('a strip left on the nose comes off with the next press on it, whatever is in hand', (t) => {
  const c = hands(t);
  c.scale = 1;
  c.blemishes = [spot(0, ['extractor', 'vacuum', 'strip'], { field: {}, done: true }), spot(0.018, ['swabs'])];
  Object.assign(c.tools.strip, { sheet: { dispose() {} }, centre: new Vector3(), size: 0.02, phase: 'ready' });
  c.tool = 'extractor';
  assert.equal(press(c, 0), 'strip');
  c.tool = 'extractor';
  assert.equal(press(c, 0.018), 'swabs', 'a pimple beside it can still be popped');
});

test('a mouse button that came up unheard: the tool lets go when the mouse comes back', (t) => {
  const c = hands(t);
  let ups = 0;
  c.stroke = { id: 1, tool: { up: () => (ups += 1), move() {} } };
  c.pointer.id = 1;
  const move = (buttons) => c.onPointerMove({ pointerId: 1, pointerType: 'mouse', target: c.el, buttons, clientX: 100, clientY: 100, timeStamp: 1 });
  move(1);
  assert.ok(c.stroke);
  move(0);
  assert.equal(c.stroke, null);
  assert.equal(ups, 1);
});

test('another face starts clean: no strip, patch, foam or stroke of the last one', (t) => {
  const c = hands(t);
  const off = [];
  const sheet = (name) => ({ dispose: () => off.push(name) });
  Object.assign(c.tools.strip, { sheet: sheet('strip'), phase: 'peeling', peel: 0.6, targets: [spot(0, ['strip'])] });
  c.tools.patch.on.set(spot(0, ['patch']), { sheet: sheet('patch'), t: 1 });
  c.tools.swabs.t = spot(0, ['swabs']);
  c.tools.cleanser.done = true;
  c.zones = [{ samples: [] }];
  c.stroke = { id: 1, tool: c.tools.strip };
  c.setRoot(null);
  assert.deepEqual(off, ['strip', 'patch']);
  assert.deepEqual([c.stroke, c.tools.strip.sheet, c.tools.strip.phase, c.tools.strip.targets.length, c.tools.patch.on.size, c.tools.swabs.t], [null, null, 'none', 0, 0, null]);
  assert.equal(c.tools.cleanser.done, false);
  assert.equal(c.zones.length, 0);
});

test('a gift show on a face that was changed is noticed, so it starts over on the new one', () => {
  const c = { ready: true, faceMesh: new Mesh(), blemishes: [], areas: {}, scale: 1, blobs: [], sensitive: [], fx: { sparkle() {} }, sfx: { play() {}, loop() {} }, makeRoom: () => true };
  for (const type of ['wash', 'party']) {
    const show = startSpecial({ type, by: 'Mia' }, c, () => {});
    assert.equal(show.canGoOn(), true);
    c.faceMesh = new Mesh();
    assert.equal(show.canGoOn(), false);
  }
});

test('F on the stream page makes the whole page bigger, not the game alone', async (t) => {
  const real = [globalThis.window, globalThis.document];
  t.after(() => ([globalThis.window, globalThis.document] = real));
  const open = async (search) => {
    globalThis.window = { location: { search }, parent: { document: 'the stream page' } };
    globalThis.document = 'the game';
    return (await import(`../../src/live/onStage.js?${search}`)).wholePage();
  };
  assert.equal(await open('?screen=live&stage=1'), 'the stream page');
  assert.equal(await open('?screen=live'), 'the game');
});

test('close-ups: spots land everywhere, not only where the camera is, and the one in work shows its name', async () => {
  const { areaInView, tagsOn } = await import('../../src/live/tags.js');
  const { Vector3, PerspectiveCamera } = await import('three');
  const camera = new PerspectiveCamera(30, 1, 0.01, 30);
  camera.position.set(0.05, 0, 0.2);
  camera.lookAt(0.05, 0, 0.1);
  camera.updateMatrixWorld();
  const areas = { near: { point: new Vector3(0.05, 0, 0.1), normal: new Vector3(0, 0, 1) }, far: { point: new Vector3(-0.05, 0, 0.1), normal: new Vector3(0, 0, 1) }, side: { point: new Vector3(-0.08, 0, 0), normal: new Vector3(-1, 0, 0.1) } };
  const b = { id: 'b1', by: 'Mia', typeId: 'juicyPimple', born: 0, done: false, r: 0.003, pos: areas.near.point, normal: areas.near.normal };
  const c = { spots: { areas }, camera, facingCamera: (p, n) => n.z, blemishes: [b], time: 60, ready: true, el: { clientWidth: 400, clientHeight: 400 }, worldPerPx: () => 0.0002, lastNext: 'b1' };
  assert.equal(areaInView(c, 'far'), false);
  assert.equal(tagsOn(c).length, 0); // it landed long ago
  c.auto = {};
  assert.equal(areaInView(c, 'far'), true);
  assert.equal(areaInView(c, 'side'), false);
  assert.deepEqual(tagsOn(c).map((t) => t.by), ['Mia']);
  c.closeUps = false;
  assert.equal(areaInView(c, 'far'), false);
});
