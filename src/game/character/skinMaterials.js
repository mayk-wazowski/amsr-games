import * as THREE from 'three';
import { matteHair } from './smoothHead.js';

const SKIN_RE = /(skin|face|head|body|ear|neck|scalp|nose|cheek|torso|arm|hand)/i;
const NOT_SKIN_RE = /(eye|cornea|iris|pupil|sclera|teeth|tooth|tongue|gum|hair|brow|lash|beard|cloth|shirt|robe|towel|cap)/i;
const EYE_RE = /(eye|cornea|iris|sclera)/i;
const HAIR_RE = /(hair|brow|lash|beard)/i;

export const isSkinMesh = (mesh, faceMeshName) => {
  if (faceMeshName && (mesh.name === faceMeshName || mesh.parent?.name === faceMeshName)) return true;
  const n = `${mesh.name} ${mesh.material?.name || ''}`;
  return SKIN_RE.test(n) && !NOT_SKIN_RE.test(n);
};

const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap'];

/** Physically based skin: soft sheen (peach fuzz), low specular, faint clearcoat, never plastic-shiny. */
export function makeSkinMaterial(src, quality = 'medium') {
  const params = {
    name: (src?.name || 'skin') + '_pp',
    color: src?.color ? src.color.clone() : new THREE.Color('#e8b9a2'),
    roughness: src?.roughnessMap ? src.roughness ?? 1 : Math.max(src?.roughness ?? 0.55, 0.5),
    metalness: 0,
    transparent: false,
    side: src?.side ?? THREE.FrontSide,
  };
  for (const k of MAP_KEYS) if (src?.[k]) params[k] = src[k];
  if (src?.normalScale) params.normalScale = src.normalScale.clone();
  if (src?.aoMapIntensity != null) params.aoMapIntensity = src.aoMapIntensity;
  if (src?.emissive) params.emissive = src.emissive.clone();
  if (src?.vertexColors) params.vertexColors = true;
  if (src?.skinning) params.skinning = true;

  if (quality === 'low') {
    const m = new THREE.MeshStandardMaterial(params);
    m.envMapIntensity = 0.7;
    return m;
  }
  const m = new THREE.MeshPhysicalMaterial({
    ...params,
    sheen: 0.32,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#ffb7a1'),
    specularIntensity: 0.42,
    specularColor: new THREE.Color('#fff4ee'),
    clearcoat: quality === 'high' ? 0.07 : 0.04,
    clearcoatRoughness: 0.5,
    ior: 1.4,
  });
  m.envMapIntensity = 0.75;
  return m;
}

/** Walk a loaded model and give every material a sensible, realistic setup. */
export function setupCharacterMaterials(root, { faceMeshName, quality = 'medium', shadows = true } = {}) {
  const skinMeshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = shadows;
    o.receiveShadow = shadows;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const name = `${o.name} ${mats.map((m) => m?.name || '').join(' ')}`;
    if (isSkinMesh(o, faceMeshName)) {
      // A model that already ships a physical skin (sheen/specular from glTF extensions) is kept as authored.
      const next = mats.map((m) => {
        if (m?.isMeshPhysicalMaterial && (m.sheen > 0 || m.specularIntensity !== 1) && quality !== 'low') {
          m.envMapIntensity = 0.8;
          m.metalness = 0;
          return m;
        }
        return makeSkinMaterial(m, quality);
      });
      o.material = Array.isArray(o.material) ? next : next[0];
      if (o.geometry.attributes.ppScalp) next.forEach((m) => matteHair(m, '0.86 * vPPScalp', true));
      o.userData.isSkin = true;
      skinMeshes.push(o);
    } else if (EYE_RE.test(name)) {
      mats.forEach((m) => {
        if (!m) return;
        m.roughness = Math.min(m.roughness ?? 0.2, 0.15);
        m.envMapIntensity = 1.2;
      });
    } else if (HAIR_RE.test(name)) {
      mats.forEach((m) => {
        if (!m) return;
        m.side = THREE.DoubleSide;
        if (m.map || m.alphaMap) {
          // lashes are thinner than a pixel of their texture: blend them, or they turn into black blocks
          const lash = /lash/i.test(name);
          m.alphaTest = lash ? 0.02 : Math.max(m.alphaTest || 0, 0.35);
          m.transparent = lash;
          m.depthWrite = !lash;
        }
        m.roughness = Math.max(m.roughness ?? 0.6, 0.55);
        matteHair(m, '0.75');
      });
      o.castShadow = false;
    }
  });
  // Nothing matched by name: treat the largest mesh as the face.
  if (!skinMeshes.length) {
    let best = null;
    let bestCount = -1;
    root.traverse((o) => {
      if (o.isMesh && o.geometry?.attributes?.position?.count > bestCount) {
        best = o;
        bestCount = o.geometry.attributes.position.count;
      }
    });
    if (best) {
      const mats = Array.isArray(best.material) ? best.material : [best.material];
      const next = mats.map((m) => makeSkinMaterial(m, quality));
      best.material = Array.isArray(best.material) ? next : next[0];
      best.userData.isSkin = true;
      skinMeshes.push(best);
    }
  }
  return skinMeshes;
}

let poreTex = null;
/** Tiling micro-normal map: pores and fine skin grain, generated once. */
export function getPoreNormalMap() {
  if (poreTex) return poreTex;
  const size = 512;
  const h = new Float32Array(size * size);
  const rnd = (() => {
    let s = 1337;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  })();
  // pores: small soft pits
  for (let i = 0; i < 2600; i++) {
    const cx = rnd() * size;
    const cy = rnd() * size;
    const r = 1.2 + rnd() * 1.8;
    const d = 0.6 + rnd() * 0.6;
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const px = (Math.floor(cx + x) + size) % size;
        const py = (Math.floor(cy + y) + size) % size;
        const dist = Math.hypot(x, y) / r;
        if (dist < 2) h[py * size + px] -= d * Math.exp(-dist * dist * 1.5);
      }
  }
  // fine grain
  for (let i = 0; i < h.length; i++) h[i] += (rnd() - 0.5) * 0.25;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const img = g.createImageData(size, size);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 0.9;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 0.9;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const i = (y * size + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  poreTex = new THREE.CanvasTexture(cv);
  poreTex.wrapS = poreTex.wrapT = THREE.RepeatWrapping;
  poreTex.repeat.set(6, 6);
  poreTex.colorSpace = THREE.NoColorSpace;
  return poreTex;
}
