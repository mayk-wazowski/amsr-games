// The inside of the ear: a gently bending tunnel along -Z that ends at the eardrum.
import * as THREE from 'three';
import { assetUrl } from '../../app/assetUrl.js';
import { fbm, noise3, rng, smooth, clamp } from './noise.js';

export const LENGTH = 10;
export const DRUM_S = 9.55;
export const PLUG_S = 5.2;
const SEG_S = 150;
const SEG_A = 96;
const TAU = Math.PI * 2;

/** Middle of the tunnel at depth s. mirror is -1 for a left ear, 1 for a right ear. */
export function center(s, mirror, out = new THREE.Vector3()) {
  return out.set(mirror * 0.5 * Math.sin(s * 0.33), 0.22 * Math.sin(s * 0.5 + 0.6), -s);
}

export function radius(s) {
  const open = 0.42 * Math.exp(-s * 0.7);
  return 0.98 + open - 0.07 * Math.sin(clamp(s / 9) * Math.PI) + 0.1 * smooth(7.5, 9.5, s);
}

/** Point on the wall. inset moves it toward the middle. */
export function wall(s, a, mirror, inset = 0, out = new THREE.Vector3()) {
  const r = radius(s) - inset;
  center(s, mirror, out);
  out.x += Math.cos(a) * r * 0.96;
  out.y += Math.sin(a) * r * 1.08;
  return out;
}

function bumps(s, a, seed) {
  const x = Math.cos(a);
  const y = Math.sin(a);
  const folds = fbm(x * 1.3 + seed, y * 1.3, s * 0.55, 3) - 0.5;
  const fine = fbm(x * 4 + seed, y * 4, s * 2.2, 3) - 0.5;
  const rings = Math.sin(s * 5.2 + folds * 9 + a) * 0.012 * smooth(9, 3, s);
  return folds * 0.26 + fine * 0.07 + rings;
}

export function canalGeometry(mirror, seed, proxy = false) {
  const ns = proxy ? 40 : SEG_S;
  const na = proxy ? 32 : SEG_A;
  const pos = [];
  const uv = [];
  const idx = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= ns; i++) {
    const s = -0.6 + (i / ns) * (LENGTH + 0.6);
    for (let j = 0; j <= na; j++) {
      const a = ((j % na) / na) * TAU;
      wall(s, a, mirror, proxy ? 0.02 : bumps(s, a, seed) + 0.02, v);
      pos.push(v.x, v.y, v.z);
      uv.push(j / na, clamp(s / LENGTH));
    }
  }
  const row = na + 1;
  for (let i = 0; i < ns; i++)
    for (let j = 0; j < na; j++) {
      const a = i * row + j;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the first and last column are the same place: share one normal so no seam shows
  const n = g.attributes.normal;
  for (let i = 0; i <= ns; i++) {
    const a = i * row;
    const b = a + na;
    const m = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, m.x, m.y, m.z);
    n.setXYZ(b, m.x, m.y, m.z);
  }
  return g;
}

// ------------------------------------------------------------------ textures

function dataTexture(data, size, srgb = false) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Tiling skin (or wax) grain: normals in rgb, height in alpha. */
export function grainTexture({ size = 256, freq = 5, strength = 2.2, ridged = false, seed = 3 } = {}) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // walk a torus so the pattern tiles both ways
      const a = (x / size) * TAU;
      const b = (y / size) * TAU;
      const R = freq / 3.2;
      const p = [(2 + Math.cos(b)) * Math.cos(a) * R, (2 + Math.cos(b)) * Math.sin(a) * R, Math.sin(b) * R * 1.6];
      let n = fbm(p[0] + seed, p[1] + seed * 2, p[2], 5);
      if (ridged) n = 1 - Math.abs(n * 2 - 1) * 1.6;
      h[y * size + x] = clamp(n);
    }
  const d = new Uint8Array(size * size * 4);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength * 8;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength * 8;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      d[i] = (dx / l) * 127 + 128;
      d[i + 1] = (dy / l) * 127 + 128;
      d[i + 2] = (1 / l) * 127 + 128;
      d[i + 3] = h[y * size + x] * 255;
    }
  return dataTexture(d, size);
}

/** Skin colour along the tunnel: the customer's own tone outside, thin rosy skin with fine vessels inside. */
function skinMap(tone, seed, size = 512) {
  const outer = new THREE.Color(tone).convertLinearToSRGB();
  const deep = new THREE.Color('#e0a090').convertLinearToSRGB();
  const drum = new THREE.Color('#d9a295').convertLinearToSRGB();
  const d = new Uint8Array(size * size * 4);
  const c = new THREE.Color();
  for (let y = 0; y < size; y++) {
    const s = (y / size) * LENGTH;
    for (let x = 0; x < size; x++) {
      const a = (x / size) * TAU;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      c.copy(outer).lerp(deep, smooth(0.4, 4, s)).lerp(drum, smooth(7, 9.6, s) * 0.7);
      const blotch = fbm(cx * 1.6 + seed, cy * 1.6, s * 0.8, 4) - 0.5;
      const mottled = fbm(cx * 6, cy * 6 + seed, s * 3, 3) - 0.5;
      const vessel = Math.abs(fbm(cx * 2.2, cy * 2.2 + seed * 0.7, s * 0.9 + 30, 4) - 0.5);
      const vein = smooth(0.022, 0.002, vessel) * smooth(3.2, 7, s) * 0.32;
      const light = 1 + mottled * 0.22 + blotch * 0.16;
      const i = (y * size + x) * 4;
      d[i] = clamp(c.r * light - vein * 0.18) * 255;
      d[i + 1] = clamp(c.g * light - blotch * 0.12 - vein * 0.62) * 255;
      d[i + 2] = clamp(c.b * light - blotch * 0.1 - vein * 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  return dataTexture(d, size, true);
}

// ------------------------------------------------------------------ wax film and water on the walls

const FILM = 256;
/** Wax film (red) and water (green) painted on the tunnel walls. x = around, y = depth. */
export class Film {
  constructor() {
    this.data = new Uint8Array(FILM * FILM * 4);
    this.tex = new THREE.DataTexture(this.data, FILM, FILM, THREE.RGBAFormat);
    this.tex.wrapS = THREE.RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    this.start = 1;
  }
  reset(seed) {
    for (let y = 0; y < FILM; y++) {
      const s = ((y + 0.5) / FILM) * LENGTH;
      const zone = smooth(2.4, 4.2, s) * smooth(8.4, 6.6, s);
      for (let x = 0; x < FILM; x++) {
        const a = (x / FILM) * TAU;
        // bend the pattern so no straight edges show
        const w = (fbm(Math.cos(a) * 2.3, Math.sin(a) * 2.3 + seed, s * 1.1 + 9, 3) - 0.5) * 2.6;
        const n = fbm(Math.cos(a) * 1.8 + seed + w, Math.sin(a) * 1.8 - w * 0.7, s * 0.9 + w, 4);
        const streak = fbm(Math.cos(a) * 4 + seed, Math.sin(a) * 4 + w, s * 1.4 - w, 3);
        const i = (y * FILM + x) * 4;
        this.data[i] = clamp(zone * smooth(0.34, 0.6, n * 0.65 + streak * 0.4) * 1.1) * 255;
        this.data[i + 1] = 0;
        this.data[i + 3] = 255;
      }
    }
    this.tex.needsUpdate = true;
    this.mark();
  }
  /** From here on, progress counts from what is on the walls now. */
  mark() {
    this.start = Math.max(1, this.total(0));
  }
  /** How much wax is on the wall there, 0 to 1. */
  at(uv) {
    const y = clamp(Math.round(uv.y * FILM), 0, FILM - 1);
    return this.data[(y * FILM + (((Math.round(uv.x * FILM) % FILM) + FILM) % FILM)) * 4] / 255;
  }
  /** Shaves wax off in a small circle. Some of it is pushed aside into a soft ridge. Returns how much came off, 1 = a whole circle full. */
  scrape(uv, strength, reach) {
    const ry = Math.max(2, (reach * FILM) / LENGTH);
    const rx = Math.max(2, (reach * FILM) / TAU);
    const cx = Math.round(uv.x * FILM);
    const cy = Math.round(uv.y * FILM);
    const rim = [];
    let got = 0;
    let area = 0;
    const [ax, ay] = [Math.ceil(rx * 1.45), Math.ceil(ry * 1.45)];
    for (let y = -ay; y <= ay; y++) {
      const yy = cy + y;
      if (yy < 0 || yy >= FILM) continue;
      for (let x = -ax; x <= ax; x++) {
        const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
        if (d > 2.1) continue;
        const i = (yy * FILM + ((cx + x + FILM * 2) % FILM)) * 4;
        if (d > 1.1) {
          if (this.data[i] > 24) rim.push(i);
          continue;
        }
        area += 1;
        const take = Math.min(this.data[i], 255 * strength * (1.15 - d * 0.6));
        this.data[i] -= take;
        got += take;
      }
    }
    if (rim.length) {
      const each = (got * 0.22) / rim.length;
      for (const i of rim) this.data[i] = Math.min(255, this.data[i] + each);
    }
    this.tex.needsUpdate = true;
    return got / (255 * area || 1);
  }
  /** What the plug leaves behind where it was stuck: a broken ring of wax. v is the depth, 0 to 1. */
  smear(v) {
    for (let y = 0; y < FILM; y++) {
      const s = ((y + 0.5) / FILM - v) * LENGTH;
      const near = smooth(1.5, 0.3, Math.abs(s));
      if (near <= 0) continue;
      for (let x = 0; x < FILM; x++) {
        const a = (x / FILM) * TAU;
        const n = fbm(Math.cos(a) * 3.2 + 7, Math.sin(a) * 3.2, s * 0.9, 3) + 0.25 * (noise3(Math.cos(a) * 9, Math.sin(a) * 9, s * 0.8) - 0.5);
        const i = (y * FILM + x) * 4;
        this.data[i] = Math.max(this.data[i], near * smooth(0.42, 0.66, n) * 245);
      }
    }
    this.tex.needsUpdate = true;
  }
  total(ch) {
    let t = 0;
    for (let i = ch; i < this.data.length; i += 4) t += this.data[i];
    return t;
  }
  /** Changes one channel in a soft circle. reach is in tunnel units. */
  brush(uv, ch, amount, reach = 0.55) {
    const ry = Math.ceil((reach * 1.5 * FILM) / LENGTH);
    const rx = Math.ceil((reach * FILM) / TAU);
    const cx = Math.round(uv.x * FILM);
    const cy = Math.round(uv.y * FILM);
    for (let y = -ry; y <= ry; y++) {
      const yy = cy + y;
      if (yy < 0 || yy >= FILM) continue;
      for (let x = -rx; x <= rx; x++) {
        const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
        if (d > 1) continue;
        const i = (yy * FILM + ((cx + x + FILM * 2) % FILM)) * 4 + ch;
        this.data[i] = clamp(this.data[i] + amount * (1 - d * 0.7), 0, 255);
      }
    }
    this.tex.needsUpdate = true;
  }
  /** The spot with the most left on it, preferring one close to the angle x (0..1). */
  worst(ch, x = 0) {
    const N = 16;
    const cell = FILM / N;
    let best = -1;
    const out = { x: 0, y: 0.5 };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let t = 0;
        for (let v = 0; v < cell; v += 2) for (let u = 0; u < cell; u += 2) t += this.data[(((j * cell + v) | 0) * FILM + ((i * cell + u) | 0)) * 4 + ch];
        const cx = (i + 0.5) / N;
        const far = Math.abs(((cx - x + 1.5) % 1) - 0.5);
        t *= 1 - far * 0.9;
        if (t > best) {
          best = t;
          out.x = cx;
          out.y = (j + 0.5) / N;
        }
      }
    return out;
  }
  /** Fades one channel everywhere (used to finish off the last few specks). */
  fade(ch, k) {
    for (let i = ch; i < this.data.length; i += 4) this.data[i] *= k;
    this.tex.needsUpdate = true;
  }
  wetAll() {
    for (let y = 0; y < FILM; y++) {
      const s = (y / FILM) * LENGTH;
      const zone = smooth(2.2, 3.6, s) * smooth(8.6, 7.4, s);
      for (let x = 0; x < FILM; x++) this.data[(y * FILM + x) * 4 + 1] = Math.max(this.data[(y * FILM + x) * 4 + 1], zone * 255);
    }
    this.tex.needsUpdate = true;
    this.wetStart = Math.max(1, this.total(1));
  }
}

let poreTex = null;
/** Pore Perfect's own skin picture: slopes in red and green, how deep the pores are in blue. */
function pores() {
  poreTex ||= new THREE.TextureLoader().load(assetUrl('assets/textures/skin_detail.webp'));
  poreTex.wrapS = poreTex.wrapT = THREE.RepeatWrapping;
  poreTex.colorSpace = THREE.NoColorSpace;
  poreTex.anisotropy = 4;
  return poreTex;
}

export function canalMaterial(grain, film) {
  const m = new THREE.MeshPhysicalMaterial({
    roughness: 0.56,
    normalMap: grain,
    normalScale: new THREE.Vector2(0.3, 0.3),
    sheen: 0.3,
    sheenColor: new THREE.Color('#ff9f8a'),
    sheenRoughness: 0.6,
    specularIntensity: 0.6,
    emissive: new THREE.Color('#5a1410'),
    emissiveIntensity: 0.16,
    envMapIntensity: 0.4,
  });
  m.userData.wax = { value: new THREE.Color('#b9741f') };
  m.userData.waxDeep = { value: new THREE.Color('#6b3208') };
  m.userData.waxWet = { value: 0.7 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFilm = { value: film.tex };
    sh.uniforms.uWax = m.userData.wax;
    sh.uniforms.uWaxDeep = m.userData.waxDeep;
    sh.uniforms.uWaxWet = m.userData.waxWet;
    sh.uniforms.uPores = { value: pores() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vEarUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEarUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vEarUv;
        uniform sampler2D uFilm; uniform sampler2D uPores;
        uniform vec3 uWax; uniform vec3 uWaxDeep; uniform float uWaxWet;`
      )
      .replace(
        '#include <normalmap_pars_fragment>',
        `#include <normalmap_pars_fragment>
        // the film picture is small: round it off between its dots, so that no squares show close up
        float filmAt(vec2 uv) {
          vec2 p = uv * ${FILM}.0 - 0.5;
          vec2 f = fract(p), q = 1.0 - f;
          p -= f;
          vec2 w0 = q * q * q, w1 = 4.0 - 3.0 * f * f * (2.0 - f), w3 = f * f * f, w2 = 6.0 - w0 - w1 - w3;
          vec2 a = w0 + w1, b = w2 + w3;
          vec2 lo = (p + w1 / a - 0.5) / ${FILM}.0, hi = (p + w3 / b + 1.5) / ${FILM}.0;
          return (a.y * (a.x * texture2D(uFilm, lo).r + b.x * texture2D(uFilm, vec2(hi.x, lo.y)).r) + b.y * (a.x * texture2D(uFilm, vec2(lo.x, hi.y)).r + b.x * texture2D(uFilm, hi).r)) / 36.0;
        }
        // how thick the wax is: dry wax has a torn edge, wet wax a round one
        float waxAt(vec2 uv, float grain) {
          float f = filmAt(uv);
          return smoothstep(0.2, 0.8, f + (grain - 0.5) * mix(0.8, 0.3, uWaxWet) * step(0.02, f));
        }
        float waxHigh(vec2 uv, vec2 guv) {
          float g = texture2D(normalMap, guv).a;
          float w = waxAt(uv, g);
          return w * (0.6 + g * mix(0.8, 0.4, uWaxWet)) * 0.075;
        }
        vec3 bumped(vec3 n, vec2 d) {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * (gl_FrontFacing ? 1.0 : -1.0);
          return normalize(abs(det) * n - sign(det) * (d.x * r1 + d.y * r2));
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec4 film = texture2D(uFilm, vEarUv);
        float grainH = texture2D(normalMap, vNormalMapUv).a;
        vec2 poreUv = vEarUv * vec2(4.0, 6.0);
        vec3 pore = texture2D(uPores, poreUv).xyz;
        float waxAmt = waxAt(vEarUv, grainH);
        float bare = 1.0 - waxAmt;
        diffuseColor.rgb *= 1.0 - vec3(0.20, 0.34, 0.36) * pore.z * bare;
        // thin wax lets the skin show through, thick wax is darker and richer
        vec3 waxColor = mix(uWax * 1.3, uWaxDeep, smoothstep(0.3, 0.95, waxAmt * (0.3 + grainH * 0.8)) * 0.5) * (0.85 + grainH * 0.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, waxColor, smoothstep(0.0, 0.7, waxAmt) * 0.93);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor += (grainH - 0.5) * 0.35 * bare;
        roughnessFactor = mix(roughnessFactor, mix(0.75, 0.2, uWaxWet), waxAmt * 0.85);
        roughnessFactor = clamp(mix(roughnessFactor, 0.2, film.g * 0.9), 0.08, 1.0);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // water fills the small dents
          normal = normalize(mix(normal, nonPerturbedNormal, film.g * 0.65));
          vec2 ux = dFdx(vEarUv), uy = dFdy(vEarUv), gx = dFdx(vNormalMapUv), gy = dFdy(vNormalMapUv);
          float h = waxHigh(vEarUv, vNormalMapUv);
          normal = bumped(normal, vec2(waxHigh(vEarUv + ux, vNormalMapUv + gx) - h, waxHigh(vEarUv + uy, vNormalMapUv + gy) - h));
          // the pores of the bare skin, laid along the wall
          vec2 g = (pore.xy - 0.502) * 0.62 * bare * (1.0 - 0.7 * film.g);
          normal = normalize(normal + vec3(g, 0.0));
        }`
      );
  };
  return m;
}

// ------------------------------------------------------------------ eardrum and hairs

function drumTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const bg = g.createRadialGradient(256, 270, 20, 256, 256, 256);
  bg.addColorStop(0, '#ecd0bb');
  bg.addColorStop(0.55, '#dcb7a4');
  bg.addColorStop(0.86, '#cc8f7e');
  bg.addColorStop(1, '#b3604f');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 512);
  const r = rng(12);
  g.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * TAU;
    g.strokeStyle = `rgba(255,245,235,${0.05 + r() * 0.1})`;
    g.lineWidth = 1 + r() * 2;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * 30, 280 + Math.sin(a) * 30);
    g.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240);
    g.stroke();
  }
  for (let i = 0; i < 12; i++) {
    let a = r() * TAU;
    let rad = 250;
    g.strokeStyle = 'rgba(176,58,52,0.32)';
    g.lineWidth = 1.2 + r() * 1.6;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * rad, 256 + Math.sin(a) * rad);
    while (rad > 130 + r() * 50) {
      rad -= 14;
      a += (r() - 0.5) * 0.16;
      g.lineTo(256 + Math.cos(a) * rad, 256 + Math.sin(a) * rad);
    }
    g.stroke();
  }
  // the little bone behind the drum, seen through it
  g.shadowColor = 'rgba(110,45,32,0.9)';
  g.shadowBlur = 16;
  g.strokeStyle = 'rgba(247,232,214,0.95)';
  g.lineWidth = 24;
  g.beginPath();
  g.moveTo(205, 92);
  g.quadraticCurveTo(222, 190, 256, 282);
  g.stroke();
  g.lineWidth = 34;
  g.beginPath();
  g.moveTo(205, 90);
  g.lineTo(207, 98);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeDrum() {
  const geo = new THREE.RingGeometry(0.001, 1.22, 64, 20);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i) + 0.08);
    p.setZ(i, -0.34 * Math.exp(-r * r * 3.2) + 0.05 * noise3(p.getX(i) * 3, p.getY(i) * 3, 2));
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({
    map: drumTexture(),
    color: '#e2b9a6',
    roughness: 0.42,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
    emissive: new THREE.Color('#6b2016'),
    emissiveIntensity: 0.2,
    envMapIntensity: 0.25,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'Eardrum';
  m.rotation.set(-0.28, 0.12, 0);
  return m;
}

export function makeHairs(count = 230) {
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, 0.16, 0.03), new THREE.Vector3(0.09, 0.3, 0.12), new THREE.Vector3(0.2, 0.38, 0.24)];
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.006, 4);
  const p = geo.attributes.position;
  const c = new THREE.CatmullRomCurve3(pts);
  const mid = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 5) / 8;
    c.getPointAt(Math.min(1, t), mid);
    const k = 1 - t * 0.85;
    p.setXYZ(i, mid.x + (p.getX(i) - mid.x) * k, mid.y + (p.getY(i) - mid.y) * k, mid.z + (p.getZ(i) - mid.z) * k);
  }
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, envMapIntensity: 0.3 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'Hairs';
  mesh.frustumCulled = false;
  return mesh;
}

export function placeHairs(mesh, mirror, seed) {
  const r = rng(seed + 5);
  const o = new THREE.Object3D();
  const mid = new THREE.Vector3();
  const m = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    const s = 0.5 + Math.pow(r(), 1.3) * 2.6;
    const a = r() * TAU;
    wall(s, a, mirror, 0.0, o.position);
    center(s, mirror, mid);
    const y = mid.clone().sub(o.position).normalize();
    const z = new THREE.Vector3(0, 0, 1);
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    z.crossVectors(x, y);
    m.makeBasis(x, y, z);
    o.quaternion.setFromRotationMatrix(m);
    o.rotateY((r() - 0.5) * 1.6);
    // a few real hairs, and between them short fine fuzz
    const long = i % 4 === 0;
    o.scale.setScalar(long ? 0.5 + r() * 0.8 : 0.2 + r() * 0.3);
    mesh.setColorAt(i, new THREE.Color(long ? '#5b3d2b' : '#b98a6c'));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
}

export function skinTexture(tone, seed) {
  return skinMap(tone, seed);
}
