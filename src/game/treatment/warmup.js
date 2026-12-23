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
import { Cue } from './Cue.js';
import { sfx } from './sfx.js';

const GIVE_UP_MS = 20000; // never hold the player back for longer than this
const nextFrame = () => new Promise((r) => { requestAnimationFrame(() => r()); });

/** One group per tool or effect family, each with every material it can show. */
async function buildItems(holder, quality) {
  const items = [];
  const add = (o) => { items.push(o); holder.add(o); return o; };

  for (const [id, make] of Object.entries({ ...TOOL_MODEL_FACTORY, ...MORE_TOOL_MODELS })) {
    const g = add(make(quality));
    if (MORE_TOOL_MODELS[id]) await upgradeGhost(id, g);
    setGhostAlpha(g, 0.75);
    await nextFrame();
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
    sheetTopMaterial(stripUsed || stripTexture()),
    sheetTopMaterial(patchUsed || patchTexture()),
  ]) sheets.add(new THREE.Mesh(sheetGeo, m));

  const fx = new FxSystem(quality);
  for (const kind of Object.keys(CONTENT_MATERIALS)) fx.strand(kind, 3).mesh.visible = true;
  add(fx.group);

  const dome = add(new THREE.Group());
  const cue = new Cue();
  cue.mesh.visible = true;
  dome.add(new THREE.Mesh(domeGeometry(), domeMaterial()), cue.mesh);
  return items;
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
  let stopped = false;

  const run = async () => {
    performance.mark?.('pp:tools-warm-start');
    sfx.preloadTools();
    const items = await buildItems(holder, quality);
    if (stopped) return;
    holder.traverse((o) => { o.frustumCulled = false; });
    // 1. start all shaders; the browser builds them in parallel without blocking the page
    const waits = [];
    for (const it of items) {
      waits.push(gl.compileAsync(it, camera, scene));
      await nextFrame();
      if (stopped) return;
    }
    // the room too: furniture outside the view would otherwise build when the camera first turns
    waits.push(gl.compileAsync(scene, camera));
    await Promise.all(waits);
    // 2. textures, one per frame
    for (const t of texturesOf(holder)) {
      if (stopped) return;
      if (t.image) { gl.initTexture(t); await nextFrame(); }
    }
    // 3. draw each one once, far too small to see
    holder.scale.setScalar(1e-7);
    items.forEach((o) => o.removeFromParent());
    scene.add(holder);
    for (const it of items) {
      if (stopped) return;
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
    items.forEach((o) => holder.add(o)); // keep them, so their shaders stay
    performance.mark?.('pp:tools-warm');
  };

  const giveUp = new Promise((r) => { setTimeout(r, GIVE_UP_MS); });
  const done = Promise.race([run().catch((e) => console.warn('[warmup] tools will load on first use', e)), giveUp]);
  return {
    done,
    dispose() {
      stopped = true;
      holder.removeFromParent();
      holder.traverse((o) => {
        o.geometry?.dispose?.();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m?.dispose?.());
      });
    },
  };
}
