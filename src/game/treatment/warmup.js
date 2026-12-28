// Gets every tool ready before the player needs it, so the first use never freezes.
//
// The first time the graphics card draws a new kind of material, the browser has to build
// a shader for it (100-350 ms each on a first visit) and upload its textures. This makes one
// real copy of each tool, sheet and effect, builds their shaders side by side in the
// background, then draws each once at a size too small to see. The copies are kept (not in
// the scene) because three.js drops a shader as soon as nothing uses it.
//
// Everything comes from the same factories the game uses, so a changed tool stays covered.
// A NEW tool, sheet or effect material needs a line in buildItems().

import * as THREE from 'three';
import { TOOL_MODEL_FACTORY, towelMaterial, setGhostAlpha } from '../tools/ToolModels.js';
import { MORE_TOOL_MODELS, upgradeGhost, stripTexture, patchTexture, toolTexture, SHEET_TEXTURES } from '../tools/MoreToolModels.js';
import { sheetMaterial, sheetTopMaterial } from '../tools/MoreTools.js';
import { FxSystem, CONTENT_MATERIALS } from './Fx.js';
import { domeGeometry, domeMaterial } from './Blemishes.js';
import { beadGeometry, bloodMaterial } from './Blood.js';
import { StrandSet } from './Strands.js';
import { PoreHoles } from './PoreField.js';
import { hairMaterial, tentMaterial } from './HairField.js';
import { cystGeometry, cystMaterial, sacMaterial } from './Cyst.js';
import { haulMaterial, tissueTexture } from './Haul.js';
import { pasteMaterial } from './Paste.js';
import { Cue } from './Cue.js';
import { sfx } from './sfx.js';

const GIVE_UP_MS = 20000; // never hold the player back for longer than this
const nextFrame = () => new Promise((r) => { requestAnimationFrame(() => r()); });

/** One group per tool or effect family, each with every material it can show. Fills `items` as it goes. */
async function buildItems(items, holder, quality, stopped) {
  const add = (o) => { items.push(o); holder.add(o); return o; };

  for (const [id, make] of Object.entries({ ...TOOL_MODEL_FACTORY, ...MORE_TOOL_MODELS })) {
    const g = add(make(quality));
    if (MORE_TOOL_MODELS[id]) await upgradeGhost(id, g);
    setGhostAlpha(g, 0.75);
    await nextFrame();
    if (stopped()) return;
  }

  const sheetGeo = new THREE.PlaneGeometry(1, 1);
  const cloth = towelMaterial();
  cloth.transparent = true;
  add(new THREE.Mesh(sheetGeo, cloth));
  const [stripClean, stripUsed, patchClean, patchUsed] = await Promise.all(
    [SHEET_TEXTURES.stripClean, SHEET_TEXTURES.stripUsed, SHEET_TEXTURES.patchClean, SHEET_TEXTURES.patchUsed].map(toolTexture),
  );
  const sheets = add(new THREE.Group());
  for (const m of [
    sheetMaterial({ map: stripClean || stripTexture(), opacity: 1 }), // a set strip is solid
    sheetMaterial({ map: stripClean || stripTexture(), opacity: 0.82 }), // while it sets, and flying off
    sheetMaterial({ map: patchClean || patchTexture(), round: true }),
    sheetTopMaterial(stripUsed || stripTexture(), THREE.BackSide),
    sheetTopMaterial(patchUsed || patchTexture()),
  ]) sheets.add(new THREE.Mesh(sheetGeo, m));

  const fx = new FxSystem(quality);
  for (const kind of Object.keys(CONTENT_MATERIALS)) fx.strand(kind, 3).mesh.visible = true;
  add(fx.group);

  const dome = add(new THREE.Group());
  const cue = new Cue();
  cue.mesh.visible = true;
  dome.add(new THREE.Mesh(domeGeometry(), domeMaterial()), new THREE.Mesh(beadGeometry(), bloodMaterial()), cue.mesh);

  const one = new THREE.Vector3(0, 0, 0);
  const strands = new StrandSet(1, 'low');
  strands.set(0, one, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 1, 0.2, 1, 0, 0.5, 1, 0.5);
  strands.flush(1);
  const pores = new PoreHoles(1);
  pores.aUp.setXYZ(0, 0, 1, 0);
  pores.aPore.setXYZW(0, 1, 1, 0, 0.5);
  pores.geo.instanceCount = 1;
  add(new THREE.Group()).add(strands.mesh, pores.mesh, new THREE.Mesh(sheetGeo, hairMaterial()), new THREE.Mesh(sheetGeo, tentMaterial()), new THREE.Mesh(cystGeometry(), cystMaterial()), new THREE.Mesh(beadGeometry(), sacMaterial()), new THREE.Mesh(sheetGeo, haulMaterial(tissueTexture())), new THREE.Mesh(beadGeometry(), pasteMaterial()));
}

function texturesOf(root) {
  const out = new Set();
  root.traverse((o) => {
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) out.add(v);
      for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) out.add(u.value);
    }
  });
  return out;
}

/**
 * Warms every tool for this renderer and scene. The lights and environment must already be
 * in the scene, because shaders are built for them. Returns { done: Promise, dispose() }.
 */
export function warmTools({ gl, scene, camera, quality }) {
  const holder = new THREE.Group();
  holder.name = 'ToolWarmup';
  holder.userData.hideInSnapshot = true;
  const items = [];
  let stopped = false; // the scene is going away
  let late = false; // the round has started without waiting: do nothing more that could slow it down
  const over = () => stopped || late;
  /** Every copy, wherever it is at that moment (each one leaves the holder while it waits its turn). */
  const free = () => {
    holder.removeFromParent();
    for (const it of items) {
      it.removeFromParent();
      it.traverse((o) => {
        o.geometry?.dispose?.();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m?.dispose?.());
      });
    }
  };

  const run = async () => {
    performance.mark?.('pp:tools-warm-start');
    sfx.preloadTools();
    await buildItems(items, holder, quality, over);
    if (over()) return;
    holder.traverse((o) => { o.frustumCulled = false; });
    // 1. start all shaders; the browser builds them in parallel without blocking the page
    const waits = [];
    for (const it of items) {
      waits.push(gl.compileAsync(it, camera, scene));
      await nextFrame();
      if (over()) return;
    }
    // the room too: furniture outside the view would otherwise build when the camera first turns
    waits.push(gl.compileAsync(scene, camera));
    await Promise.all(waits);
    if (over()) return;
    // 2. textures, one per frame
    for (const t of texturesOf(holder)) {
      if (over()) return;
      if (t.image) { gl.initTexture(t); await nextFrame(); }
    }
    // 3. draw each one once, far too small to see
    holder.scale.setScalar(1e-7);
    items.forEach((o) => o.removeFromParent());
    scene.add(holder);
    for (const it of items) {
      if (over()) return;
      holder.add(it);
      await nextFrame();
      await nextFrame();
      it.removeFromParent();
    }
    holder.removeFromParent();
    // 4. draw the whole room once, including what is out of view
    const culled = [];
    scene.traverse((o) => { if (o.isMesh && o.frustumCulled) culled.push(o); });
    culled.forEach((o) => { o.frustumCulled = false; });
    await nextFrame();
    await nextFrame();
    culled.forEach((o) => { o.frustumCulled = true; });
    performance.mark?.('pp:tools-warm');
  };

  // whatever was prepared is kept, out of the scene, so its shaders stay
  const work = run()
    .catch((e) => console.warn('[warmup] tools will load on first use', e))
    .then(() => {
      if (stopped) return free();
      holder.removeFromParent();
      items.forEach((o) => holder.add(o));
      return undefined;
    });
  let timer = 0;
  const giveUp = new Promise((r) => {
    timer = setTimeout(() => {
      late = true;
      r();
    }, GIVE_UP_MS);
  });
  work.then(() => clearTimeout(timer));
  const done = Promise.race([work, giveUp]);
  return {
    done,
    dispose() {
      stopped = true;
      clearTimeout(timer);
      free(); // and once more when the work in progress has stopped, for what it was still making
    },
  };
}
