// The big wax plug, the crumbs left on the walls, and the surprises hidden inside.
import * as THREE from 'three';
import { cleaner } from '../../extras/prefs.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, noise3, rng, clamp, smooth } from './noise.js';

export const LOOKS = {
  sticky: { deep: '#6e2f05', mid: '#bf7418', light: '#edb14c', film: '#d2a052', rough: 0.36, coat: 0.75, glow: '#6b2d00', bump: 0.6 },
  flaky: { deep: '#a87432', mid: '#d6ab60', light: '#f2dca6', film: '#d2b078', rough: 0.86, coat: 0.05, glow: '#4a2c08', bump: 0.7 },
  rock: { deep: '#1c0d05', mid: '#40200d', light: '#6b3a16', film: '#6e3c14', rough: 0.6, coat: 0.15, glow: '#240d02', bump: 0.8 },
  layered: { deep: '#4a1d06', mid: '#a8581a', light: '#f0bd62', film: '#ae7434', rough: 0.5, coat: 0.35, glow: '#4a1c02', bump: 0.5 },
  peel: { deep: '#8e4f22', mid: '#c98847', light: '#e9bd7c', film: '#cfa070', rough: 0.5, coat: 0.4, glow: '#5a2a0a', bump: 0.45 },
  gum: { deep: '#d9508f', mid: '#f58bb8', light: '#ffc4dc', film: '#f2b4cc', rough: 0.24, coat: 0.95, glow: '#7a1c48', bump: 0.25 },
};
cleaner(LOOKS); // Less gore, when the player has it on

function plugGeometry(kind, seed) {
  const g = new THREE.SphereGeometry(1, 96, 72);
  g.rotateX(Math.PI / 2); // poles along the tunnel
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const col = new Float32Array(p.count * 3);
  const look = LOOKS[kind];
  const deep = new THREE.Color(look.deep);
  const mid = new THREE.Color(look.mid);
  const light = new THREE.Color(look.light);
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // fuller than a ball, so it really plugs the tunnel
    const rr = Math.hypot(v.x, v.y);
    const full = rr > 0 ? Math.pow(rr, 0.55) / rr : 1;
    const nx = v.x * full;
    const ny = v.y * full;
    let n = fbm(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7, 4) - 0.5;
    const n2 = fbm(v.x * 5 + seed, v.y * 5, v.z * 5, 3) - 0.5;
    if (kind === 'rock') n = (Math.round((n + 0.5) * 7) / 7 - 0.5) * 0.7 + n * 0.5 - 0.22 * smooth(0.05, 0, Math.abs(noise3(v.x * 2.6 + seed, v.y * 2.6, v.z * 2.6) - 0.5));
    const lump = 1 + n * (kind === 'rock' ? 0.42 : 0.5) + n2 * (kind === 'sticky' || kind === 'gum' ? 0.08 : 0.2);
    const front = v.z > 0 ? 0.62 + n * 1.0 + n2 * 0.3 : 0.75;
    let x = 1;
    let long = 1;
    let shade = 0;
    if (kind === 'layered') {
      // stacked like the pages of a wet book, seen as rings from the front
      const ring = rr * 7 + v.z * 3.2 + n * 3.4;
      const saw = ring - Math.floor(ring);
      x = 1 + (saw - 0.5) * 0.09;
      shade = (saw - 0.5) * 0.75 + (Math.floor(ring) % 2 ? 0.14 : -0.14);
    }
    if (kind === 'peel') {
      // a soft cast of the tunnel: long at the back, wrinkled across
      const back = clamp(-v.z);
      long = 1 + back * 2.4;
      x = (1 - back * 0.25) * (1 + Math.sin(v.z * 26 + n * 14) * 0.035);
      shade = Math.sin(v.z * 26 + n * 14) * 0.2;
    }
    if (kind === 'gum') n *= 0.62;
    p.setXYZ(i, x * nx * (0.9 + n * 0.16 + n2 * 0.05), x * ny * (1.0 + n * 0.16 + n2 * 0.05), v.z * front * lump * x * long);
    uv.setXY(i, nx * 0.42 + v.z * 0.1, ny * 0.42 + v.z * 0.13);
    const k = clamp(0.5 + n * 2.1 + n2 * 0.9 + shade);
    if (k < 0.5) c.copy(deep).lerp(mid, k * 2);
    else c.copy(mid).lerp(light, (k - 0.5) * 2);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function flakeGeometry() {
  const g = new THREE.CircleGeometry(1, 26);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    // a torn edge, curled up like a dry leaf
    const k = 0.55 + noise3(x * 1.7 + 4, y * 1.7, 1) * 0.6 + (noise3(x * 7 + 9, y * 7, 3) - 0.5) * 0.34;
    p.setXYZ(i, x * k, y * k, (x * x - y * 0.3) * 0.42);
  }
  g.computeVertexNormals();
  return g;
}

function crumbGeometry(seed) {
  const raw = new THREE.IcosahedronGeometry(1, 7);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  const uv = new Float32Array(g.attributes.position.count * 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.62 + fbm(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6, 4) * 0.85);
    p.setXYZ(i, v.x, v.y * 0.75, v.z);
    uv[i * 2] = v.x * 0.4 + v.z * 0.13;
    uv[i * 2 + 1] = v.y * 0.4 + v.z * 0.1;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Wax that gives: the rim clings to the walls while the middle is drawn out, and light shines a little way through it. */
function softWax(mat, shape, look) {
  const glow = new THREE.Color(look.light).multiply(new THREE.Color(look.mid));
  const clear = 0.25 + look.coat * 0.75;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uStretch = shape.stretch;
    sh.uniforms.uPinch = shape.pinch;
    sh.uniforms.uGlow = { value: glow };
    sh.uniforms.uClear = { value: clear };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uStretch; uniform float uPinch;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        float r = length(position.xy);
        float a = atan(position.y, position.x);
        // some parts of the rim hold longer than others
        float hold = 0.62 + 0.38 * sin(a * 3.0 + 1.0) * sin(a * 5.0 + 2.0);
        float rim = smoothstep(0.38, 1.0, r) * hold;
        transformed.z -= uStretch * rim * 0.95;
        transformed.xy *= 1.0 + uStretch * (rim * 0.16 - (1.0 - smoothstep(0.0, 0.6, r)) * 0.12);
        // the tweezers pinch up a little peak
        transformed.z += uPinch * exp(-r * r * 9.0) * 0.3 * step(0.0, position.z);
      }`
    );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow; uniform float uClear;').replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // thin edges glow, the way honey does with a lamp near it
      float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
      totalEmissiveRadiance += uGlow * diffuseColor.rgb * uClear * (0.10 + 0.95 * edge * edge);`
    );
  };
  mat.customProgramCacheKey = () => 'soft-wax';
}

/** Shared shapes and one plug per kind, built once while the game loads. */
export class WaxSet {
  constructor(grains) {
    this.group = new THREE.Group();
    this.group.name = 'Plug';
    this.plugs = {};
    this.shape = { stretch: { value: 0 }, pinch: { value: 0 }, wet: { value: 0 } }; // shared: only one plug shows at a time
    for (const kind of Object.keys(LOOKS)) {
      const look = LOOKS[kind];
      const mat = new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: look.rough,
        clearcoat: look.coat,
        clearcoatRoughness: 0.22,
        normalMap: kind === 'sticky' || kind === 'gum' || kind === 'peel' ? grains.soft : grains.rough,
        normalScale: new THREE.Vector2(look.bump, look.bump),
        emissive: new THREE.Color(look.glow),
        emissiveIntensity: 0.35,
        sheen: kind === 'flaky' ? 0.5 : 0.15,
        sheenColor: new THREE.Color('#ffdca0'),
        envMapIntensity: 0.6,
      });
      softWax(mat, this.shape, look);
      const mesh = new THREE.Mesh(plugGeometry(kind, kind.length * 3.7), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.plugs[kind] = mesh;
    }
    const flakeMat = new THREE.MeshStandardMaterial({ color: '#eed3a0', roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.4, transparent: true, opacity: 0.94 });
    this.flakes = new THREE.InstancedMesh(flakeGeometry(), flakeMat, 300);
    this.flakes.castShadow = true;
    this.flakes.receiveShadow = true;
    this.flakes.frustumCulled = false;
    this.flakes.name = 'Flakes';
    this.plugs.flaky.add(this.flakes);
    const r = rng(41);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    const pp = this.plugs.flaky.geometry.attributes.position;
    const pn = this.plugs.flaky.geometry.attributes.normal;
    const n = new THREE.Vector3();
    let placed = 0;
    while (placed < this.flakes.count) {
      const i = Math.floor(r() * pp.count);
      if (pp.getZ(i) < 0.05) continue;
      o.position.fromBufferAttribute(pp, i);
      n.fromBufferAttribute(pn, i);
      o.lookAt(o.position.clone().add(n).add(new THREE.Vector3((r() - 0.5) * 1.1, (r() - 0.5) * 1.1, 0.2)));
      o.rotateZ(r() * 6);
      o.position.addScaledVector(n, 0.015 + r() * 0.03);
      o.scale.setScalar(0.05 + Math.pow(r(), 2.4) * 0.16);
      o.scale.y *= 0.6 + r() * 0.6;
      o.updateMatrix();
      this.flakes.setMatrixAt(placed, o.matrix);
      this.flakes.setColorAt(placed, col.setHSL(0.1 + r() * 0.03, 0.5 + r() * 0.2, 0.68 + r() * 0.2));
      placed++;
    }
    // crumbs on the walls
    this.crumbMats = {};
    for (const kind of Object.keys(LOOKS)) {
      const look = LOOKS[kind];
      this.crumbMats[kind] = new THREE.MeshPhysicalMaterial({ color: look.mid, roughness: look.rough, clearcoat: look.coat, normalMap: grains.rough, normalScale: new THREE.Vector2(0.4, 0.4), emissive: new THREE.Color(look.glow), emissiveIntensity: 0.3, envMapIntensity: 0.5 });
    }
    this.crumbGeos = [1, 2, 3].map((i) => crumbGeometry(i * 7.3));
  }

  show(kind) {
    this.kind = kind;
    for (const [k, m] of Object.entries(this.plugs)) m.visible = k === kind;
    this.setSoft(0);
  }

  /** How far the middle is drawn out while the rim still holds, and whether tweezers pinch it. */
  setStretch(k, pinch, dt) {
    const s = this.shape;
    const f = dt ? 1 - Math.exp(-dt * 12) : 1;
    s.stretch.value += (k - s.stretch.value) * f;
    s.pinch.value += (pinch - s.pinch.value) * f;
  }

  /** 0 = as found, 1 = fully softened: wetter, darker, a little saggy. */
  setSoft(k) {
    const m = this.plugs[this.kind];
    const look = LOOKS[this.kind];
    m.material.clearcoat = look.coat + (1 - look.coat) * k * 0.9;
    m.material.roughness = look.rough + (0.3 - look.rough) * k * 0.7;
    m.material.color.setScalar(1 - k * 0.14);
    m.scale.set(1, 1 - k * 0.03, 1 - k * 0.07);
    this.flakes.material.roughness = 0.8 - k * 0.45;
  }

  makeCrumb(kind, i, size) {
    const m = new THREE.Mesh(this.crumbGeos[i % 3], this.crumbMats[kind]);
    m.scale.set(size, size * 0.8, size * (kind === 'flaky' ? 0.35 : 0.8));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

// ------------------------------------------------------------------ surprises

const std = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.5, envMapIntensity: 0.9, ...o });

function starShape(r1, r2) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

export function makeSurprises() {
  const out = {};
  const group = (id, ...meshes) => {
    const g = new THREE.Group();
    g.name = `Surprise_${id}`;
    meshes.forEach((m) => {
      m.castShadow = true;
      g.add(m);
    });
    g.visible = false;
    out[id] = g;
    return g;
  };
  group('pearl', new THREE.Mesh(new THREE.SphereGeometry(0.3, 48, 32), std('#e6cfc6', { roughness: 0.22, metalness: 0.25, envMapIntensity: 1.6, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.6, sheen: 0.5, sheenColor: new THREE.Color('#ffd9e6') })));

  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(0.36, 0.17), { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4 }), std('#f3b731', { metalness: 0.85, roughness: 0.24 }));
  star.geometry.center();
  group('star', star);

  const studs = [];
  for (const x of [-0.13, 0.13]) for (const z of [-0.13, 0.13]) studs.push(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 24).translate(x, 0.19, z));
  group('brick', new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.52, 0.32, 0.52), ...studs]), std('#e2473b', { roughness: 0.25 })));

  const bud = new THREE.SphereGeometry(0.2, 40, 30);
  const p = bud.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.multiplyScalar(0.92 + fbm(v.x * 14, v.y * 14, v.z * 14, 3) * 0.2);
    p.setXYZ(i, v.x, v.y * 1.55, v.z);
  }
  bud.computeVertexNormals();
  group('cotton', new THREE.Mesh(bud, std('#f7f3ea', { roughness: 1, clearcoat: 0, sheen: 1, sheenColor: new THREE.Color('#ffffff') })), new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 16).translate(0, -0.4, 0), std('#8fc7e8')));

  group(
    'ring',
    new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 16, 60), std('#f0b93a', { metalness: 0.9, roughness: 0.2 })),
    new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0).scale(1, 0.8, 1).translate(0, 0.32, 0), std('#7fd8ff', { roughness: 0.05, clearcoat: 1, envMapIntensity: 2, flatShading: true }))
  );

  const h = new THREE.Shape();
  h.moveTo(0, -0.3);
  h.bezierCurveTo(-0.5, 0.05, -0.32, 0.42, 0, 0.18);
  h.bezierCurveTo(0.32, 0.42, 0.5, 0.05, 0, -0.3);
  const heart = new THREE.Mesh(new THREE.ExtrudeGeometry(h, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 8, curveSegments: 24 }), std('#e8354a', { roughness: 0.14, clearcoat: 1 }));
  heart.geometry.center();
  group('heart', heart);

  const duck = [new THREE.SphereGeometry(0.25, 36, 24).scale(1, 0.78, 1.2), new THREE.SphereGeometry(0.17, 32, 24).translate(0, 0.28, 0.15), new THREE.ConeGeometry(0.1, 0.24, 20).rotateX(-0.9).translate(0, 0.1, -0.3)];
  for (const sx of [-1, 1]) duck.push(new THREE.SphereGeometry(0.13, 20, 14).scale(0.4, 0.75, 1.25).translate(sx * 0.23, 0.03, -0.03));
  const duckEyes = [-1, 1].map((sx) => new THREE.SphereGeometry(0.026, 12, 8).translate(sx * 0.085, 0.33, 0.29));
  group('duck', new THREE.Mesh(mergeGeometries(duck), std('#f0ae14', { roughness: 0.22, clearcoat: 0.9 })), new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14).scale(1.15, 0.45, 1.1).translate(0, 0.25, 0.33), std('#f2802e')), new THREE.Mesh(mergeGeometries(duckEyes), std('#17120f')));

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1.15), std('#d3261c', { roughness: 0.16, clearcoat: 1 }));
  const black = std('#17120f', { roughness: 0.3 });
  const parts = [new THREE.SphereGeometry(0.29, 32, 16).scale(1, 0.32, 1.14), new THREE.SphereGeometry(0.15, 24, 16).translate(0, 0.07, 0.34), new THREE.BoxGeometry(0.012, 0.02, 0.66).translate(0, 0.25, -0.02)];
  for (const [x, z] of [[0.13, 0.1], [0.16, -0.12], [0.08, -0.25]]) for (const sx of [-1, 1]) {
    const y = 0.255 * Math.sqrt(Math.max(0, 1 - (x / 0.3) ** 2 - (z / 0.345) ** 2));
    parts.push(new THREE.SphereGeometry(0.05, 16, 10).scale(1, 0.5, 1).translate(sx * x, y - 0.004, z));
  }
  for (const sx of [-1, 1]) {
    for (const z of [0.16, 0, -0.16]) parts.push(new THREE.CylinderGeometry(0.014, 0.01, 0.2, 6).rotateZ(sx * 1.05).translate(sx * 0.33, -0.05, z));
    parts.push(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6).rotateX(0.9).translate(sx * 0.06, 0.17, 0.46));
  }
  const eyes = new THREE.Mesh(mergeGeometries([-1, 1].map((sx) => new THREE.SphereGeometry(0.035, 12, 8).translate(sx * 0.08, 0.12, 0.45))), std('#fff8ee'));
  group('ladybug', shell, new THREE.Mesh(mergeGeometries(parts), black), eyes);
  return out;
}
