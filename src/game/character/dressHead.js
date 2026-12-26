// The same face as in Pore Perfect for games that show it with plain three.js (Ear and Smile Perfect):
// rounder, with real eyelids, pores, an oily shine and soft red light. CharacterModel.jsx does this for Pore Perfect.
import * as THREE from 'three';
import { fastRaycast } from '../treatment/fastRaycast.js';
import { setupCharacterMaterials } from './skinMaterials.js';
import { computeFaceAreas } from './faceAreas.js';
import { smoothHead } from './smoothHead.js';
import { fitEyelids } from './eyelids.js';
import { setSkinZones } from './skinDetail.js';

/** Dresses a freshly loaded head and puts it in the middle, 24 cm tall. Returns its skin meshes. Add it to the scene first. */
export function dressHead(obj, entry, { quality = 'medium', shadows = true } = {}) {
  try {
    smoothHead(obj, entry);
    const face = obj.getObjectByName(entry.faceMeshName);
    if (face) fitEyelids(face, obj.getObjectByName('Hair'));
  } catch (e) {
    console.warn('[head] shown without its finer shape', e);
  }
  if (entry.scale == null) {
    const box = new THREE.Box3().setFromObject(obj);
    obj.scale.setScalar(0.24 / (box.getSize(new THREE.Vector3()).y || 1));
    obj.updateMatrixWorld(true);
    obj.position.sub(box.setFromObject(obj).getCenter(new THREE.Vector3()));
  }
  obj.updateMatrixWorld(true);
  const skins = setupCharacterMaterials(obj, { faceMeshName: entry.faceMeshName, quality, shadows });
  const face = skins.find((m) => m.name === entry.faceMeshName) || skins[0];
  if (!face) return skins;
  try {
    fastRaycast(face);
    const { areas, box } = computeFaceAreas(obj, [face], entry.areas || {});
    // points measured on the real surface win over the guesses
    for (const [name, a] of Object.entries(entry.anchors || {})) if (a?.point) areas[name] = { point: obj.localToWorld(new THREE.Vector3(...a.point)) };
    const long = areas.forehead && areas.chin ? (areas.forehead.point.y - areas.chin.point.y) / 0.62 : 0;
    const height = entry.headHeight || (long > 0.12 && long < 0.4 ? long : Math.min(box.max.y - box.min.y, 0.26));
    for (const m of skins) setSkinZones(m, areas, height, !!entry.paleNostrils);
  } catch (e) {
    console.warn('[head] shown with plain skin', e);
  }
  return skins;
}

/** Calms the hair down: seen from the side under a strong light it turns pale and red. */
export function calmHair(obj, k = 0.6) {
  obj.traverse((o) => {
    if (!o.isMesh || !/hair/i.test(`${o.name} ${[].concat(o.material)[0]?.name || ''}`)) return;
    for (const mat of [].concat(o.material)) {
      mat.color?.multiplyScalar(k);
      mat.envMapIntensity = 0.3;
      mat.roughness = Math.max(mat.roughness ?? 0.8, 0.75);
    }
  });
}

/** The clinic's soft light for one head: warm key with a soft shadow, warm fill, a hint of color from behind. */
export function lightHead(scene, { back = '#16302f', edge = '#8ff0da' } = {}) {
  scene.background = new THREE.Color(back);
  scene.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight('#fff0e2', 2.1);
  key.position.set(0.75, 0.85, 1);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -0.24, right: 0.24, top: 0.24, bottom: -0.24, near: 0.1, far: 3 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.006;
  key.shadow.radius = 6;
  const fill = new THREE.DirectionalLight('#ffe0d2', 0.55);
  fill.position.set(-0.9, 0.15, 0.75);
  const soft = new THREE.Color(edge).lerp(new THREE.Color('#ffe9dd'), 0.6);
  const rim = new THREE.DirectionalLight(soft, 1.5);
  rim.position.set(-0.6, 0.6, -1);
  const rim2 = new THREE.DirectionalLight(soft, 0.8);
  rim2.position.set(0.7, 0.1, -0.8);
  scene.add(key, fill, rim, rim2, new THREE.HemisphereLight('#fff4ec', '#a8705c', 0.5));
}
