// Tartar pieces, the food stuck between teeth, and the surprises.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, noise3, rng, smooth, clamp } from '../ear/noise.js';

export const LOOKS = {
  crusty: { deep: '#8a5a1c', mid: '#cfa044', light: '#f0d98c', stain: '#c39a3c', rough: 0.78, coat: 0.12, bump: 1 },
  coffee: { deep: '#2a1408', mid: '#5e3517', light: '#94602e', stain: '#6e4119', rough: 0.6, coat: 0.3, bump: 0.9 },
  plaque: { deep: '#b39a62', mid: '#e0d0a0', light: '#f7efd2', stain: '#d8c274', rough: 0.55, coat: 0.45, bump: 0.55 },
  boulder: { deep: '#4a2f12', mid: '#957038', light: '#d6bb80', stain: '#a37b36', rough: 0.85, coat: 0.05, bump: 1.25 },
};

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
      this.mats[kind] = new THREE.MeshPhysicalMaterial({
        vertexColors: true, roughness: look.rough, clearcoat: look.coat, clearcoatRoughness: 0.35, normalMap: grain, normalScale: new THREE.Vector2(0.8, 0.8),
        emissive: new THREE.Color(look.deep), emissiveIntensity: 0.12, envMapIntensity: 0.45,
      });
    });
  }
  make(kind, i, big = false) {
    const m = new THREE.Mesh(big ? this.big[kind] : this.geos[kind][i % 4], this.mats[kind]);
    m.castShadow = m.receiveShadow = true;
    return m;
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
