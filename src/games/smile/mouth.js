// The open mouth: teeth, gums, tongue, cheeks and lips. One unit is about a centimetre.
// The front teeth sit at z = 0 and the throat is towards -z.
import * as THREE from 'three';
import { assetUrl } from '../../app/assetUrl.js';
import { fbm, rng, smooth, clamp } from '../ear/noise.js';

const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;

// ------------------------------------------------------------------ the two arches

const SIZES = {
  // width, crown height, depth, shape; from the middle to the back
  upper: [[0.88, 1.08, 0.72, 'cut'], [0.68, 0.95, 0.64, 'cut'], [0.78, 1.08, 0.8, 'canine'], [0.72, 0.9, 0.92, 'molar'], [0.7, 0.86, 0.94, 'molar'], [1.02, 0.8, 1.1, 'molar'], [0.96, 0.76, 1.08, 'molar']],
  lower: [[0.56, 0.92, 0.6, 'cut'], [0.6, 0.94, 0.62, 'cut'], [0.7, 1.06, 0.76, 'canine'], [0.72, 0.9, 0.8, 'molar'], [0.74, 0.86, 0.86, 'molar'], [1.08, 0.8, 1.04, 'molar'], [1.04, 0.76, 1.02, 'molar']],
};
const ARCH = {
  upper: { a: 2.85, b: 4.7, sign: 1, tip: 1.2, slope: -0.1, z: 0 },
  lower: { a: 2.6, b: 4.4, sign: -1, tip: 1.45, slope: 0.24, z: -0.12 },
};

// arc length along each arch, so teeth can be laid side by side
for (const k of ['upper', 'lower']) {
  const A = ARCH[k];
  const N = 400;
  A.table = [0];
  let px = 0;
  let pz = 0;
  for (let i = 1; i <= N; i++) {
    const q = (i / N) * 1.72;
    const x = A.a * Math.sin(q);
    const z = A.b * Math.cos(q) - A.b;
    A.table.push(A.table[i - 1] + Math.hypot(x - px, z - pz));
    px = x;
    pz = z;
  }
}

/** Middle line of an arch at distance s from the centre (right is +): point, tangent and outward normal. */
export function archAt(which, s) {
  const A = ARCH[which];
  const d = Math.abs(s);
  let lo = 0;
  let hi = A.table.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (A.table[m] < d) lo = m;
    else hi = m;
  }
  const f = clamp((d - A.table[lo]) / (A.table[hi] - A.table[lo]));
  const q = ((lo + f) / (A.table.length - 1)) * 1.72 * Math.sign(s || 1);
  const x = A.a * Math.sin(q);
  const z = A.b * Math.cos(q) - A.b;
  let tx = A.a * Math.cos(q);
  let tz = -A.b * Math.sin(q);
  const l = Math.hypot(tx, tz);
  tx /= l;
  tz /= l;
  return { x, z: z + A.z, tx, tz, nx: -tz, nz: tx };
}

const heightAt = (which, t, z) => ARCH[which].sign * (ARCH[which].tip + t) - z * ARCH[which].slope;

/** All 28 teeth. id is also the tooth's place in the paint texture. */
export function makeTeeth(seed) {
  const r = rng(seed + 11);
  const teeth = [];
  for (const which of ['upper', 'lower'])
    for (const side of [-1, 1]) {
      let s = which === 'upper' ? -0.045 : -0.01; // the two middle teeth touch
      SIZES[which].forEach(([w, h, d, shape], i) => {
        const at = archAt(which, side * (s + w / 2));
        const yaw = (r() - 0.5) * 0.1;
        const c = Math.cos(yaw);
        const n = Math.sin(yaw);
        teeth.push({
          id: teeth.length, which, side, i, w, d, shape, s: side * (s + w / 2),
          h: h * (0.98 + r() * 0.05), push: (r() - 0.5) * 0.06, lift: (r() - 0.5) * 0.05,
          x: at.x, z: at.z, tx: at.tx * c - at.nx * n, tz: at.tz * c - at.nz * n, nx: at.nx * c + at.tx * n, nz: at.nz * c + at.tz * n,
        });
        s += w * 0.985;
      });
    }
  return teeth;
}

const CAP = 0.2; // the part of v that makes the biting edge
const ROOT = 0.4; // how far the tooth goes on under the gum

/** Point on a tooth. u goes round it (0.5 faces out), v from the biting edge (0) to under the gum (1). */
export function toothPoint(t, u, v, out = new THREE.Vector3()) {
  const ang = (u - 0.5) * TAU;
  const cap = v < CAP;
  const lip = 0.13;
  const phi = cap ? (v / CAP) * (Math.PI / 2) : 0;
  const ring = cap ? Math.sin(phi) : 1;
  let k = cap ? lip * (1 - Math.cos(phi)) : lerp(lip, t.h + ROOT, (v - CAP) / (1 - CAP));
  const f = clamp(k / t.h, 0, 1.3);
  // half width: full near the tip, slimmer at the gum
  const hw = (t.w / 2) * (0.95 + 0.055 * Math.sin(clamp(f * 1.6) * Math.PI) - 0.2 * smooth(0.35, 1.15, f));
  // front and back faces
  const D = t.d / 2;
  const front = D * (0.68 + 0.34 * Math.sin(clamp(f * 0.75 + 0.12) * Math.PI));
  const back = t.shape === 'molar' ? -D * (0.74 + 0.28 * Math.sin(clamp(f * 0.8 + 0.1) * Math.PI)) : lerp(front - (t.shape === 'cut' ? 0.2 : 0.3), -D, smooth(0, 0.95, f));
  const p = t.shape === 'molar' ? 0.72 : 0.66;
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  const e = (q) => Math.sign(q) * Math.pow(Math.abs(q), p);
  const a = e(sn) * hw * ring;
  let n = (front + back) / 2 + e(cs) * ((front - back) / 2) * ring;
  const across = a / hw;
  if (t.shape === 'canine') k += Math.abs(across) * 0.26 * (1 - smooth(0.1, 0.8, f));
  else if (t.shape === 'cut') k += Math.pow(Math.abs(across), 5) * 0.1 * (1 - smooth(0.1, 0.5, f));
  else if (cap) k += 0.17 * (1 - ring) + 0.07 * Math.cos(ang * 4) * ring * (1 - ring) * 4 * 0.6 + Math.exp(-across * across * 60) * 0.05;
  // faint lengthwise ridges on the front face
  if (cs > 0) n += Math.cos(across * 7.5) * 0.013 * smooth(0, 0.3, f) * smooth(1, 0.6, f);
  n += t.push;
  k += t.lift;
  const x = t.x + t.tx * a + t.nx * n;
  const z = t.z + t.tz * a + t.nz * n;
  return out.set(x, heightAt(t.which, k, z), z);
}

const nA = new THREE.Vector3();
const nB = new THREE.Vector3();
/** Which way the tooth faces at a point. */
export function toothNormal(t, u, v, out = new THREE.Vector3()) {
  toothPoint(t, u, v, out);
  toothPoint(t, u + 0.01, v, nA).sub(out);
  toothPoint(t, u, v + 0.02, nB).sub(out);
  out.crossVectors(nA, nB).normalize();
  if (out.x * t.nx + out.z * t.nz < 0) out.negate();
  return out;
}

// ------------------------------------------------------------------ paint on the teeth

const CELL = 64;
const COLS = 7;
const ROWS = 4;
const W = CELL * COLS;
const H = CELL * ROWS;
const cellUv = (id, u, v) => [((id % COLS) * CELL + 0.5 + u * (CELL - 1)) / W, (Math.floor(id / COLS) * CELL + 0.5 + v * (CELL - 1)) / H];

/** Paint on every tooth: stain (0), water (1) and polishing foam (2). Brushes work in 3D, so they cross from tooth to tooth. */
export class Paint {
  constructor() {
    this.data = new Uint8Array(W * H * 4);
    this.tex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.pos = new Float32Array(W * H * 3);
    this.count = new Uint8Array(W * H); // 1 where the player can reach
    this.start = 1;
  }

  reset(teeth, amount, seed) {
    this.teeth = teeth;
    const p = new THREE.Vector3();
    for (const t of teeth) {
      const ox = (t.id % COLS) * CELL;
      const oy = Math.floor(t.id / COLS) * CELL;
      const own = fbm(t.id * 3.7, seed % 31, 2, 2);
      for (let y = 0; y < CELL; y++) {
        const v = y / (CELL - 1);
        const k = v < CAP ? 0 : (((v - CAP) / (1 - CAP)) * (t.h + ROOT)) / t.h;
        for (let x = 0; x < CELL; x++) {
          const u = x / (CELL - 1);
          const i = (oy + y) * W + ox + x;
          toothPoint(t, u, v, p);
          this.pos[i * 3] = p.x;
          this.pos[i * 3 + 1] = p.y;
          this.pos[i * 3 + 2] = p.z;
          const out = Math.abs(u - 0.5) < 0.2;
          this.count[i] = t.i < 5 && out && v > 0.1 && k < 0.88 ? 1 : 0;
          const n = fbm(p.x * 2.2 + seed % 17, p.y * 1.5, p.z * 2.2, 4);
          // more towards the gum and in the gaps between teeth
          const edge = 0.35 + 0.55 * smooth(0.25, 1, k) + 0.4 * smooth(0.1, 0.22, Math.abs(u - 0.5));
          this.data[i * 4] = clamp(smooth(0.3, 0.75, n + edge * 0.34 + own * 0.12 - 0.08) * amount * (t.i < 5 ? 1 : 0.45)) * 255;
          this.data[i * 4 + 1] = 40;
          this.data[i * 4 + 2] = 0;
          this.data[i * 4 + 3] = 255;
        }
      }
    }
    this.tex.needsUpdate = true;
    this.start = Math.max(1, this.total(0));
  }

  total(ch) {
    let sum = 0;
    for (let i = 0; i < this.count.length; i++) if (this.count[i]) sum += this.data[i * 4 + ch];
    return sum;
  }

  /** A quick measure of how much is left on one tooth. */
  left(t, ch) {
    let sum = 0;
    const ox = (t.id % COLS) * CELL;
    const oy = Math.floor(t.id / COLS) * CELL;
    for (let y = 4; y < CELL; y += 4)
      for (let x = 0; x < CELL; x += 4) {
        const i = (oy + y) * W + ox + x;
        if (this.count[i]) sum += this.data[i * 4 + ch];
      }
    return sum;
  }

  /** The tooth with the most left on it, out of the ones the player can reach. */
  worst(ch) {
    let best = null;
    let most = 0;
    for (const t of this.teeth) {
      if (t.i > 4) continue;
      const sum = this.left(t, ch);
      if (sum > most) {
        most = sum;
        best = t;
      }
    }
    return best;
  }

  /** Adds amounts [stain, water, foam] in a soft ball around a point. */
  brush(at, amounts, reach) {
    const r2 = reach * reach;
    for (const t of this.teeth) {
      if (Math.hypot(t.x - at.x, t.z - at.z) > reach + 0.8) continue;
      if (at.y > 0 !== (t.which === 'upper') && Math.abs(at.y) > reach) continue;
      const ox = (t.id % COLS) * CELL;
      const oy = Math.floor(t.id / COLS) * CELL;
      for (let y = 0; y < CELL; y++)
        for (let x = 0; x < CELL; x++) {
          const i = (oy + y) * W + ox + x;
          const dx = this.pos[i * 3] - at.x;
          const dy = this.pos[i * 3 + 1] - at.y;
          const dz = this.pos[i * 3 + 2] - at.z;
          const d = (dx * dx + dy * dy + dz * dz) / r2;
          if (d > 1) continue;
          const k = 1 - d * 0.75;
          for (let c = 0; c < 3; c++) if (amounts[c]) this.data[i * 4 + c] = clamp(this.data[i * 4 + c] + amounts[c] * k, 0, 255);
        }
    }
    this.tex.needsUpdate = true;
  }

  /** The scraper's edge takes stain off in a small spot. Returns how much came off. */
  shave(at, amount, reach) {
    let got = 0;
    for (const t of this.teeth) {
      if (Math.hypot(t.x - at.x, t.z - at.z) > reach + 0.8) continue;
      const ox = (t.id % COLS) * CELL;
      const oy = Math.floor(t.id / COLS) * CELL;
      for (let y = 0; y < CELL; y++)
        for (let x = 0; x < CELL; x++) {
          const i = (oy + y) * W + ox + x;
          const had = this.data[i * 4];
          if (!had) continue;
          const dx = this.pos[i * 3] - at.x;
          const dy = this.pos[i * 3 + 1] - at.y;
          const dz = this.pos[i * 3 + 2] - at.z;
          const d = (dx * dx + dy * dy + dz * dz) / (reach * reach);
          if (d > 1) continue;
          const take = Math.min(had, amount * 255 * (1 - d * 0.6));
          this.data[i * 4] = had - take;
          got += take / 255;
        }
    }
    if (got) this.tex.needsUpdate = true;
    return got;
  }

  fill(ch, value) {
    for (let i = ch; i < this.data.length; i += 4) this.data[i] = value;
    this.tex.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ meshes

/** One geometry for all the teeth. fine = false gives the light version used for aiming. */
export function teethGeometry(teeth, fine = true, only = null) {
  const nu = fine ? 44 : 14;
  const nv = fine ? 30 : 8;
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const body = new THREE.Color('#f3e9d6');
  const neck = new THREE.Color('#e2c290');
  const edge = new THREE.Color('#c3d3db'); // enamel is thin and see-through at the tip
  for (const t of teeth) {
    if (only && !only(t)) continue;
    const base = pos.length / 3;
    const shade = 0.96 + 0.05 * fbm(t.id * 5.1, 1, 1, 2) - t.i * 0.012;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const k = v < CAP ? 0 : (((v - CAP) / (1 - CAP)) * (t.h + ROOT)) / t.h;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        toothPoint(t, u % 1, v, p);
        pos.push(p.x, p.y, p.z);
        uv.push(...cellUv(t.id, u, v));
        c.copy(body).lerp(neck, smooth(0.45, 1.15, k) * 0.75);
        if (t.shape !== 'molar') c.lerp(edge, smooth(0.3, 0.02, k) * 0.75);
        // darker where teeth touch
        const gap = smooth(0.13, 0.25, Math.abs(Math.abs(u - 0.5) < 0.25 ? u - 0.5 : 0.5 - Math.abs(u - 0.5)));
        c.multiplyScalar(shade * (1 - gap * 0.3));
        col.push(c.r, c.g, c.b);
      }
    }
    const row = nu + 1;
    const flip = t.which === 'lower'; // the lower teeth are upside down, so their faces wind the other way
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * row + i;
        if (flip) idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
        else idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  weld(g, nu, nv);
  return g;
}

/** Shares normals along the seam of each ring so no line shows. */
function weld(g, nu, nv) {
  const n = g.attributes.normal;
  const row = nu + 1;
  const per = row * (nv + 1);
  const m = new THREE.Vector3();
  for (let b = 0; b < n.count; b += per)
    for (let j = 0; j <= nv; j++) {
      const a = b + j * row;
      m.set(n.getX(a) + n.getX(a + nu), n.getY(a) + n.getY(a + nu), n.getZ(a) + n.getZ(a + nu)).normalize();
      n.setXYZ(a, m.x, m.y, m.z);
      n.setXYZ(a + nu, m.x, m.y, m.z);
    }
}

const NOISE = `
float sHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float sNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(mix(sHash(i),sHash(i+vec3(1,0,0)),f.x),mix(sHash(i+vec3(0,1,0)),sHash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(sHash(i+vec3(0,0,1)),sHash(i+vec3(1,0,1)),f.x),mix(sHash(i+vec3(0,1,1)),sHash(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

// Small dents and creases, from a height worked out at each point
const BUMP = `
vec3 sBumped(vec3 n, vec2 d) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (d.x * r1 + d.y * r2));
}`;
const bumpBy = (high) => `
#ifdef FINE
  float h0 = ${high}(vAt);
  normal = sBumped(normal, vec2(dFdx(h0), dFdy(h0)));
#endif`;

export function teethMaterial(paint) {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.3,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
    sheen: 0.25,
    sheenColor: new THREE.Color('#ffd9b8'),
    emissive: new THREE.Color('#6a4028'),
    emissiveIntensity: 0.1,
    envMapIntensity: 0.7,
  });
  m.userData = { stain: { value: new THREE.Color('#b8862e') }, white: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPaint = { value: paint.tex };
    sh.uniforms.uStain = m.userData.stain;
    sh.uniforms.uWhite = m.userData.white;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCell;\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = uv;\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vCell; varying vec3 vAt;
        uniform sampler2D uPaint; uniform vec3 uStain; uniform float uWhite;
${NOISE}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec4 paint = texture2D(uPaint, vCell);
        // hairlines and faint milky bands, like real enamel
        vec2 cell = fract(vCell * vec2(7.0, 4.0));
        float hair = 1.0 - smoothstep(0.0, 0.02, abs(sNoise(vec3(cell.x * 13.0, cell.y * 1.6, floor(vCell.x * 7.0) + 7.0 * floor(vCell.y * 4.0))) - 0.5));
        diffuseColor.rgb *= 1.0 - 0.09 * hair * (1.0 - uWhite * 0.7);
        diffuseColor.rgb *= 0.965 + 0.07 * sNoise(vec3(vAt.x * 2.0, vAt.y * 9.0, vAt.z * 2.0));
        float speck = sNoise(vAt * 13.0) * 0.6 + sNoise(vAt * 31.0) * 0.4;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.9) * (0.76 + 0.24 * diffuseColor.g), uWhite);
        float stainAmt = smoothstep(0.08, 0.95, paint.r * (0.72 + speck * 0.6));
        // it soaks into the enamel first, then lies on it as a crust with small brown spots
        vec3 soaked = diffuseColor.rgb * uStain * 1.45;
        vec3 crust = uStain * (0.55 + speck * 0.7) * (1.0 - 0.16 * smoothstep(0.42, 0.26, speck));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(soaked, crust, smoothstep(0.35, 1.0, stainAmt)), stainAmt * 0.92);
        float foamAmt = smoothstep(0.18, 0.6, paint.b * (0.7 + speck * 0.6));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.95, 0.89) * (0.86 + speck * 0.16), foamAmt * 0.94);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.75, stainAmt * 0.75);
        roughnessFactor = mix(roughnessFactor, 0.12, paint.g * 0.8 * (1.0 - stainAmt));
        roughnessFactor = mix(roughnessFactor, 0.6, foamAmt);`
      )
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - 0.85 * max(stainAmt, foamAmt);\n#endif');
  };
  return m;
}

/** Gum line at s: where the gum meets the teeth, dipping towards the biting edge between them. */
function gumLine(teeth, which) {
  const list = teeth.filter((t) => t.which === which).sort((a, b) => a.s - b.s);
  const raw = (s) => {
    let t = list[0];
    for (const x of list) if (Math.abs(x.s - s) - x.w / 2 < Math.abs(t.s - s) - t.w / 2) t = x;
    const a = Math.min(1.25, Math.abs(s - t.s) / (t.w / 2));
    return { m: t.h - 0.36 * Math.pow(Math.min(1, a), 2.6), d: t.d / 2, bulge: Math.cos(Math.min(1, a) * Math.PI * 0.5) };
  };
  return (s) => {
    let m = 0;
    let d = 0;
    let b = 0;
    for (const o of [-0.12, -0.06, 0, 0.06, 0.12]) {
      const q = raw(s + o * 0.7);
      m += q.m / 5;
      b += q.bulge / 5;
    }
    for (const o of [-0.4, -0.2, 0, 0.2, 0.4]) d += raw(s + o).d / 5;
    return { m, d, b };
  };
}

export function gumGeometry(teeth, which, seed, fine = true) {
  const line = gumLine(teeth, which);
  const L = SIZES[which].reduce((a, x) => a + x[0], 0) * 0.985 + 0.45;
  const ns = fine ? 320 : 70;
  // across the ridge from outside to inside: [distance from the tooth face, height above the gum line, tooth bulge]
  const prof = [[0.75, 2.6, 0], [0.62, 2.1, 0], [0.46, 1.6, 0.3], [0.36, 1.2, 0.7], [0.29, 0.85, 1], [0.23, 0.55, 1], [0.18, 0.32, 0.8], [0.135, 0.16, 0.4], [0.09, 0.06, 0.1], [0.045, 0.005, 0], [-0.03, -0.01, 0], [-0.12, 0.06, 0]];
  const inner = [[0.12, 0.06], [0.03, 0], [-0.05, 0.01], [-0.12, 0.08], [-0.2, 0.25], [-0.32, 0.55], [-0.5, 0.95], [-0.8, 1.4], [-1.25, 1.75], [-1.9, 2.0]];
  const rows = prof.length + inner.length;
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const c = new THREE.Color();
  const pink = new THREE.Color('#d48f88');
  const rim = new THREE.Color('#c86a64'); // a little sore where it meets the teeth
  const deep = new THREE.Color('#a2484a');
  for (let i = 0; i <= ns; i++) {
    const s = -L + (i / ns) * L * 2;
    const at = archAt(which, s);
    const g = line(s);
    const end = smooth(L, L - 0.4, Math.abs(s));
    for (let j = 0; j < rows; j++) {
      const outer = j < prof.length;
      const [o, h, bump] = outer ? prof[j] : [...inner[j - prof.length], 0];
      const n0 = fbm(at.x * 1.4 + seed, h * 1.6 + j * 0.13, at.z * 1.4, 3) - 0.5;
      let n = outer ? g.d + o + bump * (g.b - 0.45) * 0.17 : -(g.d - o - 0.0);
      n += n0 * 0.09 * smooth(0.05, 0.5, h);
      // the back end closes over the last tooth
      const t = g.m + h - (1 - end) * 0.12;
      const x = at.x + at.nx * n;
      const z = at.z + at.nz * n;
      pos.push(x, heightAt(which, t, z), z);
      uv.push(s * 0.45, j * 0.12);
      c.copy(pink).lerp(rim, smooth(0.3, 0, h)).lerp(deep, smooth(0.7, 2.0, h) * 0.85);
      c.multiplyScalar(1 + n0 * 0.35);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < ns; i++)
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      if (which === 'upper') idx.push(a, a + 1, a + rows, a + 1, a + rows + 1, a + rows);
      else idx.push(a, a + rows, a + 1, a + 1, a + rows, a + rows + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export const SORES = 14; // places on the gums that can be sore at once

export function gumMaterial(grain, fine = true) {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.46, normalMap: grain, normalScale: new THREE.Vector2(0.12, 0.12),
    clearcoat: 0.6, clearcoatRoughness: 0.26, sheen: 0.35, sheenColor: new THREE.Color('#ffb3a6'),
    emissive: new THREE.Color('#5a1814'), emissiveIntensity: 0.14, envMapIntensity: 0.5,
  });
  if (fine) m.defines.FINE = 1;
  // where tartar sat, the gum under it is raw: x, y, z and how sore (the size grows with it)
  m.userData.sore = { value: Array.from({ length: SORES }, () => new THREE.Vector4(0, 99, 0, 0)) };
  // tiny dimples like orange peel, soft lumps under them, and thin blood vessels
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSore = m.userData.sore;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt;\nuniform vec4 uSore[${SORES}];\n${NOISE}`)
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>\n${BUMP}
      float gumHigh(vec3 p) { return sNoise(p * 3.4) * 0.016 - smoothstep(0.45, 0.95, sNoise(p * 17.0)) * 0.0042; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bumpBy('gumHigh')}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor *= 0.75 + 0.5 * sNoise(vAt * 2.6 + 3.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float dimple = smoothstep(0.45, 0.95, sNoise(vAt * 17.0));
      diffuseColor.rgb *= 1.0 - vec3(0.06, 0.12, 0.11) * dimple;
      // paler where the gum is stretched over a root, redder in between
      diffuseColor.rgb *= mix(vec3(0.93, 0.8, 0.8), vec3(1.06, 1.12, 1.1), sNoise(vAt * vec3(1.5, 0.8, 1.5) + 2.0));
      float veiny = smoothstep(0.35, 0.65, sNoise(vAt * 1.3 + 9.0));
      if (veiny > 0.0) {
        vec3 bend = vAt * vec3(4.2, 1.5, 4.2) + sNoise(vAt * 3.0) * 1.6;
        float vein = 1.0 - smoothstep(0.0, 0.035, abs(sNoise(bend) - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.07, 0.09), vein * 0.34 * veiny);
      }
      float sore = 0.0, raw = 0.0;
      float ragged = (sNoise(vAt * 7.0) - 0.5) * 0.5;
      for (int i = 0; i < ${SORES}; i++) {
        if (uSore[i].w < 0.01) continue;
        float far = length((vAt - uSore[i].xyz) * vec3(1.0, 0.9, 0.7)) / (0.3 + 0.35 * uSore[i].w);
        far += ragged;
        sore = max(sore, (1.0 - smoothstep(0.25, 1.0, far)) * min(1.0, uSore[i].w));
        raw = max(raw, (1.0 - smoothstep(0.1, 0.42, far)) * min(1.0, uSore[i].w));
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.02, 0.42, 0.42), sore * 0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.02, 0.03), raw * 0.7);`);
  };
  return m;
}

/** Lips, cheeks and the skin round the mouth: one material, with creases on the lips and pores on the skin. */
export function faceMaterial(grain, fine = true) {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.52, clearcoat: 0.6, clearcoatRoughness: 0.3, normalMap: grain, normalScale: new THREE.Vector2(0.18, 0.18),
    envMapIntensity: 0.4, sheen: 0.3, sheenColor: new THREE.Color('#ffc0ae'), emissive: new THREE.Color('#5a1a14'), emissiveIntensity: 0.1,
  });
  const pores = new THREE.TextureLoader().load(assetUrl('assets/textures/skin_detail.webp'));
  pores.wrapS = pores.wrapT = THREE.RepeatWrapping;
  pores.anisotropy = 4;
  m.userData.pores = pores;
  if (fine) m.defines.FINE = 1;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPores = { value: pores };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying float vRow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vRow = uv.y * 2.0;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying float vRow; uniform sampler2D uPores;\n${NOISE}`)
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>\n${BUMP}
      // fine creases run across the lips, from the mouth outwards
      float lipHigh(vec3 p) {
        float a = atan(p.y, p.x) * 34.0;
        float r = length(p.xy);
        float big = sNoise(vec3(a, r * 1.4, 1.0));
        float small = sNoise(vec3(a * 2.6 + big * 2.0, r * 3.0, 5.0));
        float some = 0.25 + 0.9 * sNoise(vec3(a * 0.21, r * 1.1, 9.0));
        return -(smoothstep(0.55, 0.15, big) * 0.02 * some + smoothstep(0.5, 0.15, small) * 0.006) + sNoise(p * 2.2) * 0.02;
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float lip = smoothstep(8.4, 9.4, vRow) * smoothstep(15.0, 14.0, vRow);
      float skin = smoothstep(14.4, 15.6, vRow);
      vec3 pore = texture2D(uPores, vAt.xy * 0.42).xyz;
      diffuseColor.rgb *= 1.0 - vec3(0.12, 0.2, 0.22) * pore.z * skin;
      if (vRow > 8.4) diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.94, 0.86, 0.86), vec3(1.05, 1.06, 1.05), sNoise(vAt * 1.7)), max(lip, skin));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.5, lip);
      roughnessFactor = mix(roughnessFactor, 0.62, skin);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + vec3((pore.xy - 0.502) * 0.9 * skin, 0.0));
#ifdef FINE
      if (lip > 0.01) {
        float h0 = lipHigh(vAt);
        normal = sBumped(normal, vec2(dFdx(h0), dFdy(h0)) * lip);
      }
#endif`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - 0.9 * skin;\n#endif');
  };
  return m;
}

export function tongueGeometry() {
  const g = new THREE.SphereGeometry(1, 80, 56);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color('#d08580');
  const b = new THREE.Color('#ab5250');
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n = fbm(x * 2.4, y * 2, z * 3, 4) - 0.5;
    const groove = Math.exp(-x * x * 40) * smooth(-0.1, 0.6, y) * smooth(1.0, 0.4, z);
    // the tip is rounder and lower, the back rises
    const ty = y * 0.72 - groove * 0.14 + n * 0.1 - smooth(0.2, 1, z) * 0.2 + smooth(0.1, -0.9, z) * 0.5;
    p.setXYZ(i, x * 1.75 * (1 + n * 0.05), ty, z * 2.55);
    c.copy(a).lerp(b, clamp(groove * 0.8 + smooth(0.2, -0.8, z) * 0.7 + smooth(0.2, -0.4, y) * 0.6)).multiplyScalar(1 + n * 0.3);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Cheeks, lips and the skin around them: one surface that runs from the throat out to the face. */
export function faceGeometry(tone, seed) {
  const skin = new THREE.Color(tone);
  const lipC = new THREE.Color('#b05a5c').lerp(skin, 0.2);
  const wet = new THREE.Color('#b65f5a');
  const cheek = new THREE.Color('#a04a46');
  const throat = new THREE.Color('#140303');
  // half width, half height, z, colour, how round the outline is, how much it wraps round the face
  const rows = [
    [0.001, 0.001, -12, throat, 1, 0], [1.0, 1.0, -11.5, throat, 1, 0], [1.7, 1.5, -9, throat, 1, 0], [3.3, 3.0, -7.0, new THREE.Color('#3c0c0c'), 0.95, 0],
    [4.1, 3.9, -5, cheek, 0.85, 0], [4.15, 4.05, -3, cheek, 0.8, 0.1], [4.0, 4.0, -1.4, cheek, 0.78, 0.3], [3.8, 3.8, -0.2, wet, 0.78, 0.7], [3.62, 3.5, 0.55, wet, 0.8, 1],
    [3.56, 3.34, 0.95, lipC, 0.82, 1], [3.58, 3.31, 1.2, lipC, 0.82, 1], [3.66, 3.39, 1.4, lipC, 0.83, 1], [3.8, 3.56, 1.5, lipC, 0.84, 1], [3.95, 3.78, 1.47, lipC, 0.85, 1], [4.08, 3.98, 1.36, lipC, 0.86, 1],
    [4.17, 4.12, 1.27, skin, 0.87, 1], [4.3, 4.28, 1.24, skin, 0.88, 1], [4.6, 4.6, 1.26, skin, 0.9, 1], [5.2, 5.2, 1.2, skin, 0.94, 0.95], [5.7, 5.7, 1.0, skin, 0.97, 1], [6.6, 6.6, 0.6, skin, 1, 1],
  ];
  const na = 320;
  const sub = 3;
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const c = new THREE.Color();
  const steps = (rows.length - 1) * sub;
  for (let j = 0; j <= steps; j++) {
    const f = j / sub;
    const k = Math.min(rows.length - 2, Math.floor(f));
    const q = f - k;
    const P = [rows[Math.max(0, k - 1)], rows[k], rows[k + 1], rows[Math.min(rows.length - 1, k + 2)]];
    const cr = (m) => 0.5 * (2 * P[1][m] + (P[2][m] - P[0][m]) * q + (2 * P[0][m] - 5 * P[1][m] + 4 * P[2][m] - P[3][m]) * q * q + (3 * P[1][m] - P[0][m] - 3 * P[2][m] + P[3][m]) * q * q * q);
    const hw = cr(0);
    const hh = cr(1);
    const z0 = cr(2);
    const pow = lerp(P[1][4], P[2][4], q);
    const wrap = lerp(P[1][5], P[2][5], q);
    c.copy(P[1][3]).lerp(P[2][3], q);
    const lipish = f > 8.5 && f < 15;
    for (let i = 0; i <= na; i++) {
      const a = ((i % na) / na) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const e = (w) => Math.sign(w) * Math.pow(Math.abs(w), pow);
      const n = fbm(ca * 3 + seed, sa * 3, f * 0.5, 3) - 0.5;
      // fine creases that run across the lips
      const crease = lipish ? (fbm(Math.abs(a - Math.PI) * 15, f * 0.22, seed, 2) - 0.5) * 0.16 : 0;
      const x = e(ca) * hw * (1 + n * 0.02);
      const y = e(sa) * hh * (1 + n * 0.02) + (sa > 0 && lipish ? -0.1 * Math.exp(-ca * ca * 30) : 0);
      const z = z0 - (lipish ? 0.35 * Math.pow(Math.abs(ca), 6) * Math.sin(((f - 8.5) / 6.5) * Math.PI) : 0) + crease - wrap * 0.135 * x * x + n * 0.05;
      pos.push(x, y, z);
      uv.push((i / na) * 14, f * 0.5);
      const m = 1 + n * 0.16 + crease * 3.4;
      col.push(c.r * m, c.g * m, c.b * m);
    }
  }
  const row = na + 1;
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < na; i++) {
      const a = j * row + i;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  weld(g, na, steps);
  return g;
}

/** Darkness at the back of the throat. */
export function makeThroat() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 6, 64, 64, 63);
  r.addColorStop(0, 'rgba(22,4,4,0.95)');
  r.addColorStop(0.45, 'rgba(28,6,6,0.8)');
  r.addColorStop(1, 'rgba(40,9,8,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 6.6), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  m.position.set(0, -0.1, -6.4);
  return m;
}

/** The soft mint cloth round the mouth, with an oval opening. */
export function drapeGeometry() {
  const na = 120;
  const nr = 26;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= nr; j++) {
    const f = j / nr;
    const r = 4.95 + Math.pow(f, 1.5) * 13;
    for (let i = 0; i <= na; i++) {
      const a = ((i % na) / na) * TAU;
      const x = Math.cos(a) * r * 1.02;
      const y = Math.sin(a) * r;
      const fold = (fbm(Math.cos(a) * 2.2, Math.sin(a) * 2.2, f * 1.4, 3) - 0.5) * (0.25 + f * 2.4);
      const hem = j === 0 ? -0.12 : j === 1 ? 0.1 : 0.04;
      pos.push(x, y, 1.42 + hem + fold - 0.125 * Math.min(x * x, 34 + Math.abs(x)) - f * 1.4);
      uv.push(x * 0.5, y * 0.5);
    }
  }
  const row = na + 1;
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < na; i++) {
      const a = j * row + i;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  weld(g, na, nr);
  return g;
}
