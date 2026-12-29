// Procedural ghost models for the newer tools (CORE). Same conventions as
// ToolModels.js: the working tip sits at the origin, the skin normal is +Y and
// the handle leans along -Z. Sizes are metres for a head about 0.24 tall.
// ASSETS may replace these with modelled versions later; the ids stay the same.

import * as THREE from 'three';
import { makeNeedle } from './NeedleTool.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeTissue } from './TissueTool.js';
import { fibres, makeCotton, makeLancet, makeSpatula } from './NoseTools.js';
import { assetUrl } from '../../app/assetUrl.js';

const steel = () => new THREE.MeshPhysicalMaterial({ color: '#dfe3e8', metalness: 0.9, roughness: 0.2, clearcoat: 0.5 });
const satin = (c, r = 0.4) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.5, clearcoatRoughness: 0.3 });
const cotton = () => new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 1 });
const UP = new THREE.Vector3(0, 1, 0);

function along(mesh, from, dir, len) {
  const d = dir.clone().normalize();
  mesh.quaternion.setFromUnitVectors(UP, d);
  mesh.position.copy(from).addScaledVector(d, len / 2);
  return mesh;
}

/** One arm of the tweezers: a springy strip of steel with a rounded outside, fine at the tip. +Y runs up the arm, +X is the outside. */
function tweezerArm(side) {
  const L = 0.086;
  const N = 130;
  const ring = 14;
  const pos = [];
  const col = [];
  const idx = [];
  const s = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i <= N; i++) {
    const k = (i / N) ** 1.35;
    const w = 0.0004 + 0.0021 * s(0.02, 0.5, k) - 0.0005 * s(0.6, 1, k); // half the width of the strip
    const t = 0.00034 + 0.00022 * s(0, 0.3, k); // half its thickness
    const out = 0.0062 * Math.sin(Math.PI * Math.min(1, k * 0.98 + 0.02)) ** 0.9 ; // the arms bow away from each other and meet at the top
    const rib = s(0.36, 0.38, k) * (1 - s(0.52, 0.54, k)) * (0.5 + 0.5 * Math.cos(k * 520)); // the ribbed grip
    for (let a = 0; a < ring; a++) {
      const g = (a / ring) * Math.PI * 2;
      const c = Math.cos(g);
      const z = Math.sin(g);
      // flat inside, rounded outside, with soft edges
      const x = c > 0 ? c * (t * 2.5 - rib * 0.00022) : -((-c) ** 0.45) * t * 0.7;
      pos.push(side * (out + x), k * L, Math.sign(z) * Math.abs(z) ** 0.8 * w);
      // steel is never one even grey: darker toward one edge, polished at the tip, dull in the ribs
      const v = (0.5 + 0.38 * (0.5 - 0.5 * z) ** 1.2 + 0.2 * (1 - s(0, 0.14, k)) + 0.05 * Math.sin(k * 21 + z * 1.4)) * (1 - 0.45 * rib);
      col.push(v * 0.98, v, v * 1.03);
    }
  }
  for (let i = 0; i < N; i++) for (let a = 0; a < ring; a++) {
    const p = i * ring + a;
    const q = i * ring + ((a + 1) % ring);
    if (side > 0) idx.push(p, p + ring, q, q, p + ring, q + ring); else idx.push(p, q, p + ring, q, q + ring, p + ring);
  }
  const cap = pos.length / 3; // the end of the tip
  pos.push(side * 0.0002, -0.0002, 0);
  col.push(0.8, 0.8, 0.82);
  for (let a = 0; a < ring; a++) idx.push(...(side > 0 ? [cap, a, (a + 1) % ring] : [cap, (a + 1) % ring, a]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function makeTweezers() {
  const g = new THREE.Group();
  g.name = 'TweezersTool';
  const m = new THREE.MeshPhysicalMaterial({ color: '#b9c1c9', vertexColors: true, metalness: 0.96, roughness: 0.3, clearcoat: 0.08, envMapIntensity: 1.1, emissive: '#6b757d', emissiveIntensity: 0.22, side: THREE.DoubleSide });
  // they draw a little in front of the face, so lips and cheeks never cut through them (as with the loop)
  Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -700000 });
  const body = new THREE.Group();
  body.quaternion.setFromUnitVectors(UP, new THREE.Vector3(0, 0.878, -0.479));
  const turned = new THREE.Group();
  turned.rotation.y = 0.8; // a little from the side, so both arms and their flat faces show
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.add(new THREE.Mesh(tweezerArm(side), m));
    arm.userData.side = side;
    turned.add(arm);
    arms.push(arm);
  }
  body.add(turned);
  g.add(body);
  g.userData.parts = { arms };
  return g;
}

export function makeSwabs() {
  const g = new THREE.Group();
  g.name = 'SwabsTool';
  const stickMat = satin('#f3efe6', 0.6);
  Object.assign(stickMat, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -700000 }); // never cut by a brow or a nose
  const dir = new THREE.Vector3(0, Math.sin(0.75), -Math.cos(0.75));
  const swabs = [];
  const wool = new THREE.MeshPhysicalMaterial({ color: '#fbf8f1', roughness: 1, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff') });
  wool.map = wool.bumpMap = fibres();
  wool.map.wrapS = wool.map.wrapT = THREE.RepeatWrapping;
  wool.map.repeat.set(2, 1);
  wool.bumpScale = 1.1;
  wool.emissive.set('#fff6ea');
  wool.emissiveIntensity = 0.13;
  Object.assign(wool, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -300000 }); // both stay in view where the skin curves
  const bud = new THREE.SphereGeometry(0.0026, 40, 32);
  {
    // wound by hand: thicker in the middle, with a loose uneven surface
    const p = bud.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 0.0026, a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.028 * Math.sin(a * 2 + y * 3) + 0.014 * Math.sin(a * 5 - y * 7) - 0.12 * Math.max(0, -y);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    bud.computeVertexNormals();
  }
  for (const side of [-1, 1]) {
    const s = new THREE.Group();
    const tip = new THREE.Mesh(bud, wool);
    tip.scale.set(1, 1.75, 1);
    tip.position.y = 0.0028;
    const stick = along(new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 0.07, 8), stickMat), new THREE.Vector3(0, 0.004, 0), dir, 0.07);
    s.add(tip, stick);
    s.position.x = side * 0.0075;
    s.rotation.z = -side * 0.25;
    s.userData.side = side;
    g.add(s);
    swabs.push(s);
  }
  g.userData.parts = { swabs };
  return g;
}

export function stripTexture() {
  const s = 256;
  const cv = document.createElement('canvas');
  cv.width = s;
  cv.height = s / 2;
  const c = cv.getContext('2d');
  c.fillStyle = '#f7f3ec';
  c.fillRect(0, 0, s, s / 2);
  // fine fabric weave
  c.globalAlpha = 0.08;
  for (let i = 0; i < s; i += 3) { c.fillStyle = i % 6 ? '#d8d0c4' : '#ffffff'; c.fillRect(i, 0, 1, s / 2); }
  c.globalAlpha = 0.16;
  c.fillStyle = '#a99c8a';
  for (let y = 6; y < s / 2; y += 8) for (let x = 6; x < s; x += 8) c.fillRect(x, y, 1.5, 1.5);
  c.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The dots that a peeled strip shows: little black plugs pulled out of the pores. */
export function stripDotsTexture(seed = 1) {
  const s = 256;
  const cv = document.createElement('canvas');
  cv.width = s;
  cv.height = s / 2;
  const c = cv.getContext('2d');
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 420; i++) {
    const x = s * (0.12 + 0.76 * rnd());
    const y = (s / 2) * (0.15 + 0.7 * rnd());
    const d = Math.hypot((x - s / 2) / (s * 0.38), (y - s / 4) / (s * 0.18));
    if (d > 1 || rnd() < d * 0.6) continue;
    const rad = 0.6 + rnd() * 2.2;
    c.fillStyle = `rgba(${30 + rnd() * 25},${22 + rnd() * 15},${16 + rnd() * 10},${0.75 + rnd() * 0.25})`;
    c.beginPath();
    c.ellipse(x, y, rad, rad * (0.8 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2);
    c.fill();
    if (rad > 1.8) { c.fillStyle = 'rgba(240,226,180,0.6)'; c.fillRect(x - 0.5, y + rad * 0.6, 1, rad * 1.5); }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeStrip() {
  const g = new THREE.Group();
  g.name = 'StripTool';
  const map = stripTexture();
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 });
  // ready to go on: it already bends the way it will lie, both ends toward the skin
  const geo = new THREE.PlaneGeometry(0.0345, 0.0155, 20, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.017;
    const y = p.getY(i) / 0.0077;
    if (Math.abs(x) > 0.93 && Math.abs(y) > 0.9) p.setX(i, p.getX(i) * 0.965); // round corners
    p.setZ(i, 0.0035 - 0.0055 * x * x + 0.0006 * Math.sin(x * 4 + y * 1.5));
  }
  geo.computeVertexNormals();
  const strip = new THREE.Mesh(geo, mat);
  strip.rotation.x = -Math.PI / 2;
  g.add(strip);
  g.userData.parts = { strip };
  return g;
}

export function makeMaskBrush() {
  const g = new THREE.Group();
  g.name = 'MaskTool';
  const dir = new THREE.Vector3(0, Math.sin(0.6), -Math.cos(0.6));
  const bristles = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.009, 0.0026, 4, 4, 1), new THREE.MeshStandardMaterial({ color: '#f1ead9', roughness: 0.9 }));
  const bp = bristles.geometry.attributes.position;
  for (let i = 0; i < bp.count; i++) if (bp.getY(i) < 0) bp.setX(i, bp.getX(i) * 0.86);
  bristles.geometry.computeVertexNormals();
  bristles.position.y = 0.0045;
  const clay = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 16, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), satin('#8fa483', 0.75));
  clay.scale.set(1, 0.45, 0.42);
  clay.position.y = 0.0028;
  const ferrule = new THREE.Mesh(new THREE.BoxGeometry(0.0128, 0.004, 0.003), steel());
  ferrule.position.y = 0.0105;
  const handle = along(new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0015, 0.08, 12), satin('#2f3a40')), new THREE.Vector3(0, 0.0125, 0), dir, 0.08);
  g.add(bristles, clay, ferrule, handle);
  g.userData.parts = { clay };
  return g;
}

export function patchTexture() {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d');
  const grd = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,252,240,0.55)');
  grd.addColorStop(0.85, 'rgba(250,246,236,0.42)');
  grd.addColorStop(1, 'rgba(250,246,236,0)');
  c.fillStyle = grd;
  c.beginPath();
  c.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
  c.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makePatch() {
  const g = new THREE.Group();
  g.name = 'PatchTool';
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0005, 0.016), satin('#e9f1f4', 0.5));
  sheet.position.set(0.006, 0.0035, -0.006);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 32), new THREE.MeshStandardMaterial({ map: patchTexture(), transparent: true, roughness: 0.25, depthWrite: false }));
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.0009;
  g.add(sheet, dot);
  g.userData.parts = { dot };
  return g;
}

export const MORE_TOOL_MODELS = {
  tissue: makeTissue,
  lancet: makeLancet,
  spatula: makeSpatula,
  cotton: makeCotton,
  needle: makeNeedle,
  tweezers: makeTweezers,
  swabs: makeSwabs,
  strip: makeStrip,
  mask: makeMaskBrush,
  patch: makePatch,
};

/* ------------------------------------------------------------------ ASSETS models */
// ASSETS made real models for these tools (public/assets/tools/manifest.json).
// The procedural ghosts above show at once; the models replace them when loaded.


const OWN = new Set(['tweezers', 'swabs', 'strip', 'needle']); // drawn in code: they have to move while they work, and a strip has to look like the one on the nose
const ASSET_IDS = { strip: 'poreStrip', mask: 'clayMask', patch: 'patch' };
let manifestP = null;
const glbCache = {};

export function toolAsset(id) {
  if (!manifestP) {
    manifestP = fetch(assetUrl('assets/tools/manifest.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => Object.fromEntries((m?.tools || []).map((t) => [t.id, t])))
      .catch(() => ({}));
  }
  return manifestP.then((m) => (OWN.has(id) ? null : m[ASSET_IDS[id] || id] || null));
}

function loadGlb(url) {
  if (!glbCache[url]) glbCache[url] = new GLTFLoader().loadAsync(assetUrl(url)).catch(() => null);
  return glbCache[url];
}

/** Swaps the placeholder inside ghost `g` for the ASSETS model once it has loaded. */
export function upgradeGhost(id, g) {
  return toolAsset(id).then(async (a) => {
    if (!a?.url) return;
    const gltf = await loadGlb(a.url);
    if (!gltf || !g.parent) return;
    const model = gltf.scene.clone(true);
    const holder = new THREE.Group();
    holder.name = `${id}-asset`;
    holder.userData.sharedAsset = true; // its materials and textures belong to the cache
    holder.add(model);
    model.updateMatrixWorld(true);
    // tip at the origin
    const tip = a.tipNode && model.getObjectByName(a.tipNode);
    const off = new THREE.Vector3();
    if (tip) tip.getWorldPosition(off);
    model.position.sub(off);
    if (id === 'strip' || id === 'patch') {
      // flat sheets: their face normal is +Z, ours is +Y
      holder.rotation.x = -Math.PI / 2;
      holder.position.y = 0.0015;
    } else {
      holder.rotation.x = -0.5; // lean the handle away from the skin, toward the bottom of the screen
    }
    const keep = g.userData.parts || {};
    const prongs = model.getObjectByName('Prongs');
    // hide the placeholder meshes, keep anything the tool animates
    g.children.slice().forEach((c) => { c.visible = false; });
    g.add(holder);
    g.traverse((o) => { o.frustumCulled = false; o.renderOrder = 2; });
    g.userData.alpha = undefined; // let the layer set see-through on the new materials
    g.userData.parts = { ...keep, prongs, asset: holder };
  });
}

export const SHEET_TEXTURES = {
  patchClean: '/assets/textures/tools/pimple_patch_clean.png',
  patchUsed: '/assets/textures/tools/pimple_patch_used.png',
};

/** Textures ASSETS made for the strip and patch sheets (null until loaded). */
const texCache = {};
export function toolTexture(url) {
  if (!url) return Promise.resolve(null);
  if (!texCache[url]) {
    texCache[url] = new THREE.TextureLoader().loadAsync(assetUrl(url)).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; return t; }).catch(() => null);
  }
  return texCache[url];
}
