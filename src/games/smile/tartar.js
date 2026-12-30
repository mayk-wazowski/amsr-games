// Tartar pieces, the food stuck between teeth, and the surprises.
import * as THREE from 'three';
import { cleaner } from '../../extras/prefs.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, noise3, rng, smooth, clamp } from '../ear/noise.js';

export const LOOKS = {
  crusty: { deep: '#8a5a1c', mid: '#cfa044', light: '#f0d98c', stain: '#c39a3c', rough: 0.78, coat: 0.12, bump: 1 },
  coffee: { deep: '#2a1408', mid: '#5e3517', light: '#94602e', stain: '#6e4119', rough: 0.6, coat: 0.3, bump: 0.9 },
  plaque: { deep: '#b39a62', mid: '#e0d0a0', light: '#f7efd2', stain: '#d8c274', rough: 0.55, coat: 0.45, bump: 0.55 },
  boulder: { deep: '#4a2f12', mid: '#957038', light: '#d6bb80', stain: '#a37b36', rough: 0.85, coat: 0.05, bump: 1.25 },
  candy: { deep: '#a8154f', mid: '#ec5590', light: '#ffc0d6', stain: '#d98aa0', rough: 0.16, coat: 1, bump: 0.8 },
  honey: { deep: '#9a4a06', mid: '#e8930f', light: '#ffd75a', stain: '#d3a040', rough: 0.12, coat: 1, bump: 1.05 },
  stone: { deep: '#3c3a36', mid: '#83807a', light: '#c4c0b6', stain: '#9a9078', rough: 0.92, coat: 0, bump: 1.15 },
};
cleaner(LOOKS); // Less gore, when the player has it on

/** Cracks that spread over a piece while it is scraped. Every copy has its own amount, but they share one shader. */
const CRACKS = `
uniform float uCrack; uniform float uChip;
varying vec3 vCrackAt;
vec3 crackHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// x: 0 on the line between two broken faces, more inside a face. y: a number of its own for each face
vec2 crackLine(vec3 x) {
  vec3 n = floor(x), f = x - n, id = vec3(0.0);
  float a = 9.0, b = 9.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 d = g + crackHash(n + g + 40.0) - f;
    float s = dot(d, d);
    if (s < a) { b = a; a = s; id = n + g; } else if (s < b) b = s;
  }
  return vec2(sqrt(b) - sqrt(a), crackHash(id + 11.0).x);
}
float crackWarp(vec3 p) { return sin(p.x * 3.1 + sin(p.y * 4.3)) * sin(p.y * 3.7 + 1.3 * sin(p.z * 5.1)) + 0.5 * sin(p.x * 8.3 + p.y * 7.1 + 2.0 * sin(p.z * 6.0)); }`;
function addCracks(m) {
  m.userData.crack = { value: 0 };
  m.userData.chip = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCrack = m.userData.crack;
    sh.uniforms.uChip = m.userData.chip;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrackAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrackAt = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${CRACKS}`).replace('#include <color_fragment>', `#include <color_fragment>
if (uCrack > 0.01) {
  // they start in the middle and reach the edge as the piece gives way
  float reach = 1.0 - smoothstep(uCrack * 1.7 - 0.35, uCrack * 1.7, length(vCrackAt.xy));
  // bent, so that they wander the way real cracks do
  vec3 at = vCrackAt * 2.4 + 5.0 + 0.24 * vec3(crackWarp(vCrackAt * 1.6), crackWarp(vCrackAt.yzx * 1.6 + 4.0), 0.0);
  vec2 cell = crackLine(at);
  // small flakes drop off one by one, the ones at the edge first
  float edge = smoothstep(0.2, 1.0, length(vCrackAt.xy));
  if (uChip > 0.5 && uCrack > 0.18 + 0.95 * (cell.y * 0.75 + 0.25 * (1.0 - edge))) discard;
  // some lines stay fine and others open up
  float wide = (0.018 + 0.05 * uCrack) * (0.45 + 1.1 * cell.y);
  float line = 1.0 - smoothstep(wide * 0.3, wide, cell.x);
  diffuseColor.rgb *= 1.0 - 0.8 * reach * line;
  // pale powder along the break
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.05, reach * (1.0 - line) * (1.0 - smoothstep(wide, wide * 5.0, cell.x)));
}`);
  };
  m.customProgramCacheKey = () => 'smile-cracks-2';
  return m;
}

/** A crusty lump that sits on a tooth: flat side towards -Z, bent round the tooth. */
function chunkGeometry(kind, seed, detail, long = 1) {
  const look = LOOKS[kind];
  const g = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7));
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const deep = new THREE.Color(look.deep);
  const mid = new THREE.Color(look.mid);
  const light = new THREE.Color(look.light);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    let n = fbm(x * 1.8 * long + seed, y * 1.8, z * 1.8, 4) - 0.5;
    const pits = noise3(x * 6 * long + seed, y * 6, z * 6) - 0.5;
    if (kind !== 'plaque') n = n * 0.75 + (Math.round((n + 0.5) * 6) / 6 - 0.5) * 0.45; // broken, stepped faces
    const k = 1 + (n * 0.85 + pits * 0.2) * look.bump;
    const nx = x * (1 + (k - 1) * 0.7);
    const nz = z * k;
    p.setXYZ(i, nx, y * k, (nz < 0 ? nz * 0.35 : nz) - nx * nx * 0.32 * long);
    c.copy(mid).lerp(light, smooth(0.0, 0.3, n + pits * 0.35)).lerp(deep, smooth(0.02, -0.28, n + pits * 0.3));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export class TartarSet {
  constructor(grain) {
    this.geos = {};
    this.big = {};
    this.crumbs = {}; // small and simple: they fly past in a moment
    this.mats = {};
    Object.entries(LOOKS).forEach(([kind, look], n) => {
      this.geos[kind] = [0, 1, 2, 3].map((i) => chunkGeometry(kind, n * 13 + i * 5.3, 26));
      this.crumbs[kind] = chunkGeometry(kind, n * 13, 10);
      this.big[kind] = chunkGeometry(kind, n * 7 + 2.2, 84, 2.2);
      this.mats[kind] = addCracks(new THREE.MeshPhysicalMaterial({
        vertexColors: true, roughness: look.rough, clearcoat: look.coat, clearcoatRoughness: 0.35, normalMap: grain, normalScale: new THREE.Vector2(0.8, 0.8),
        emissive: new THREE.Color(look.deep), emissiveIntensity: 0.12, envMapIntensity: look.coat === 1 ? 1.1 : 0.45,
      }));
    });
  }
  make(kind, i, big = false) {
    const m = new THREE.Mesh(big ? this.big[kind] : this.geos[kind][i % 4], this.mats[kind]);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  /** How cracked one piece looks, 0 to 1. It gets its own copy of the material the first time. */
  crack(mesh, kind, amount, chip = false) {
    if (mesh.material === this.mats[kind]) mesh.material = addCracks(this.mats[kind].clone());
    mesh.material.userData.crack.value = amount;
    mesh.material.userData.chip.value = chip ? 1 : 0; // small pieces lose flakes, the big one stays whole for its close-up
  }
  /** Lets go of a piece's own material once it is gone. */
  drop(mesh, kind) {
    if (mesh.material !== this.mats[kind]) mesh.material.dispose();
  }
  dispose() {
    for (const k of Object.keys(LOOKS)) {
      this.geos[k].forEach((g) => g.dispose());
      this.big[k].dispose();
      this.crumbs[k].dispose();
      this.mats[k].dispose();
    }
  }
}

const solid = (geo, mat) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
};

function leafGeometry(seed) {
  const g = new THREE.PlaneGeometry(1, 1.5, 22, 30);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) / 1.5 + 0.5;
    const edge = Math.sin(Math.PI * Math.pow(v, 0.75)) * (0.9 + 0.2 * noise3(v * 7, seed, 1));
    const x = p.getX(i) * edge;
    const n = fbm(x * 4 + seed, v * 4, 2, 3) - 0.5;
    p.setXYZ(i, x, p.getY(i), n * 0.6 + x * x * 0.8 + Math.abs(x) * 0.1);
  }
  g.computeVertexNormals();
  return g;
}

function hullGeometry(seed) {
  const g = new THREE.SphereGeometry(0.6, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const n = fbm(p.getX(i) * 3 + seed, p.getY(i) * 3, p.getZ(i) * 3, 3) - 0.5;
    p.setXYZ(i, p.getX(i) * (1 + n * 0.4), (p.getY(i) - 0.4) * 1.3 + n * 0.2, p.getZ(i) * (1 + n * 0.4));
  }
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** The bits of food. Each is about one unit tall and is scaled when it is placed. */
export function makeFood() {
  const leaf = new THREE.MeshPhysicalMaterial({ color: '#2f7a2c', roughness: 0.4, clearcoat: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  const hull = new THREE.MeshPhysicalMaterial({ color: '#c8842c', roughness: 0.25, clearcoat: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.93 });
  const seed = new THREE.MeshPhysicalMaterial({ color: '#efe0b4', roughness: 0.4, clearcoat: 0.4 });
  const berry = new THREE.MeshPhysicalMaterial({ color: '#7d1430', roughness: 0.25, clearcoat: 0.8 });
  const parts = {
    leaf: [leafGeometry(2), leaf, 'a spinach leaf'],
    hull: [hullGeometry(4), hull, 'a popcorn shell'],
    seed: [new THREE.SphereGeometry(0.5, 24, 18).scale(0.6, 1, 0.42), seed, 'a sesame seed'],
    berry: [new THREE.IcosahedronGeometry(0.5, 4), berry, 'a bit of berry'],
  };
  const p = parts.berry[0].attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (fbm(p.getX(i) * 3, p.getY(i) * 3, p.getZ(i) * 3, 3) - 0.5) * 0.7;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  parts.berry[0].computeVertexNormals();
  return {
    make: (id) => solid(parts[id][0], parts[id][1]),
    dispose: () => Object.values(parts).forEach(([g, m]) => (g.dispose(), m.dispose())),
  };
}

/** Food for one visit: always some spinach, then a random mix. */
export function pickFood(seed, withHull) {
  const r = rng(seed + 21);
  const list = ['leaf', 'seed', 'berry', 'leaf', 'seed'].sort(() => r() - 0.5);
  if (withHull) list[2] = 'hull';
  return list;
}

/** The things that can be hiding inside the biggest piece. */
export function makeSurprises() {
  const out = {};
  const add = (id, ...parts) => {
    const g = new THREE.Group();
    parts.forEach((m) => g.add(m));
    g.visible = false;
    out[id] = g;
  };
  // a small cut stone: flat top, wide middle, pointed base
  const cut = new THREE.LatheGeometry([[0, -0.17], [0.17, 0.03], [0.1, 0.1], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 9).toNonIndexed();
  cut.computeVertexNormals();
  add('gem', solid(cut, new THREE.MeshPhysicalMaterial({ color: '#1f9fe8', roughness: 0.05, metalness: 0.45, clearcoat: 1, flatShading: true, side: THREE.DoubleSide, emissive: new THREE.Color('#0a4d9a'), emissiveIntensity: 0.35, envMapIntensity: 2.6 })));
  const green = new THREE.MeshPhysicalMaterial({ color: '#59b83c', roughness: 0.45, clearcoat: 0.3, side: THREE.DoubleSide });
  const stem = solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.03, -0.05, 0.02), new THREE.Vector3(0, 0.08, 0)]), 16, 0.016, 8), green);
  const leaves = [-1, 1].map((sx) => {
    const m = solid(leafGeometry(5), green);
    m.scale.setScalar(0.13);
    m.position.set(sx * 0.075, 0.13, 0);
    m.rotation.z = -sx * 0.95;
    return m;
  });
  const pod = solid(new THREE.SphereGeometry(0.06, 20, 14).scale(1, 0.75, 1), new THREE.MeshStandardMaterial({ color: '#8a5a2c', roughness: 0.7 }));
  pod.position.y = -0.21;
  add('sprout', stem, ...leaves, pod);
  const shiny = (color, extra) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, clearcoat: 1, ...extra });
  const gold = shiny('#f3b52c', { metalness: 0.9, envMapIntensity: 2 });
  add('pearl', solid(new THREE.SphereGeometry(0.16, 40, 28), shiny('#f3e4dc', { metalness: 0.2, iridescence: 0.8, iridescenceIOR: 1.6, envMapIntensity: 1.5 })));
  const puffy = (shape, depth) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 5, curveSegments: 20 });
    g.center();
    return g;
  };
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) star[i ? 'lineTo' : 'moveTo'](Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.085 : 0.19), Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.085 : 0.19));
  add('star', solid(puffy(star, 0.04), gold));
  const heart = new THREE.Shape().moveTo(0, -0.17).bezierCurveTo(-0.3, 0.02, -0.17, 0.24, 0, 0.1).bezierCurveTo(0.17, 0.24, 0.3, 0.02, 0, -0.17);
  add('heart', solid(puffy(heart, 0.06), shiny('#e5203a')));
  const band = solid(new THREE.TorusGeometry(0.14, 0.022, 14, 48), gold);
  const stone = solid(cut.clone().scale(0.42, 0.42, 0.42).translate(0, 0.2, 0), shiny('#ff5f8f', { flatShading: true, side: THREE.DoubleSide, envMapIntensity: 2.4 }));
  add('ring', band, stone);
  const yellow = shiny('#ffd21f', { roughness: 0.35 });
  const orange = shiny('#ff7a1a', { roughness: 0.35 });
  const black = shiny('#1b1613');
  const ball = (r, x, y, z, mat, sx = 1, sy = 1, sz = 1) => solid(new THREE.SphereGeometry(r, 28, 20).scale(sx, sy, sz).translate(x, y, z), mat);
  add('duck', ball(0.15, 0, -0.06, 0, yellow, 0.95, 0.75, 1.2), ball(0.1, 0, 0.1, 0.09, yellow), ball(0.05, 0, 0.085, 0.2, orange, 1.15, 0.4, 1), ball(0.06, 0, 0, -0.19, yellow, 0.8, 0.7, 1.1),
    ...[-1, 1].flatMap((s) => [ball(0.017, s * 0.05, 0.135, 0.17, black), ball(0.075, s * 0.13, -0.04, -0.02, yellow, 0.4, 0.75, 1.2)]));
  return out;
}

/** The small rubber cup and bristles of the polisher, and the scraper. Tip at the origin, handle along +Z. */
export function makeSmileTools(steel) {
  const rod = (r0, r1, z0, z1, mat) => solid(new THREE.CylinderGeometry(r1, r0, z1 - z0, 22).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), mat);
  // scraper: a thin steel hook
  const hook = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, 0.13, 0.07), new THREE.Vector3(0.02, 0.24, 0.24), new THREE.Vector3(0, 0.2, 0.5), new THREE.Vector3(0, 0.05, 0.85), new THREE.Vector3(0, 0, 1.25)]);
  const geo = new THREE.TubeGeometry(hook, 60, 0.045, 12);
  const p = geo.attributes.position;
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 13) / 60;
    hook.getPointAt(Math.min(1, t), c);
    const k = clamp(0.12 + t * 1.8, 0, 1.15);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
  }
  geo.computeVertexNormals();
  const scaler = new THREE.Group();
  const rings = [1.75, 1.87, 1.99, 2.11].map((z) => {
    const m = solid(new THREE.TorusGeometry(0.115, 0.022, 8, 26), steel);
    m.position.z = z;
    return m;
  });
  scaler.add(solid(geo, steel), rod(0.05, 0.11, 1.2, 1.7, steel), rod(0.11, 0.11, 1.7, 8, steel), ...rings);

  // polisher: bristles that spin with mint paste on them
  const polish = new THREE.Group();
  const spin = new THREE.Group();
  const bristle = new THREE.CylinderGeometry(0.011, 0.013, 0.24, 5).rotateX(Math.PI / 2).translate(0, 0, 0.12);
  const all = [];
  for (let ring = 0; ring < 5; ring++) {
    const n = ring ? ring * 7 : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring;
      const g = bristle.clone();
      g.rotateY(Math.cos(a) * ring * 0.05).rotateX(-Math.sin(a) * ring * 0.05);
      g.translate(Math.cos(a) * ring * 0.05, Math.sin(a) * ring * 0.05, 0);
      all.push(g);
    }
  }
  const hair = solid(mergeGeometries(all), new THREE.MeshPhysicalMaterial({ color: '#f4f8f8', roughness: 0.4, clearcoat: 0.3 }));
  all.forEach((g) => g.dispose());
  bristle.dispose();
  const paste = solid(new THREE.SphereGeometry(0.15, 24, 16).scale(1.1, 1.1, 0.35), new THREE.MeshPhysicalMaterial({ color: '#9fe8d0', roughness: 0.25, clearcoat: 0.8 }));
  paste.position.z = 0.07;
  spin.add(hair, paste, rod(0.23, 0.17, 0.2, 0.42, new THREE.MeshStandardMaterial({ color: '#4fb8a8', roughness: 0.5 })));
  const white = new THREE.MeshPhysicalMaterial({ color: '#f3f5f5', roughness: 0.35, clearcoat: 0.5 });
  polish.add(spin, rod(0.1, 0.1, 0.4, 0.7, steel), rod(0.2, 0.17, 0.68, 1.4, white), rod(0.17, 0.2, 1.4, 8, white));
  polish.userData.spin = spin;
  for (const g of [scaler, polish]) g.visible = false;
  return { scaler, polish };
}
