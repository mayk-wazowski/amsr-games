// A big cyst: three steps on one spot. The lancet opens it along the dotted line, the swabs squeeze it empty
// (its paste is the same rope a giant pimple has), and the tweezers draw the empty sac out of the opening.
//
// The case keeps its own copy of its type, because which tool fits changes with the step.

import * as THREE from 'three';
import { softLight } from '../character/skinDetail.js';
import { underLamp } from './UVLight.js';
import { sampleSkinColor } from './Blemishes.js';
import { settingsStore } from '../../app/settings.js';

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _x = new THREE.Vector3();
const _z = new THREE.Vector3();
const _t = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _m = new THREE.Matrix4();

export const CYST_STEPS = {
  cut: { tools: ['lancet'], interaction: 'cut', short: 'Hold the lancet on one end of the dotted line and draw it to the other end.' },
  squeeze: { tools: ['swabs'], interaction: 'squeeze', short: 'Hold the cotton swabs on it until it is empty.' },
  sac: { tools: ['tweezers'], interaction: 'sac', short: 'Grab the sac in the opening and draw it out slowly.' },
};
const SHARE = { cut: [0, 0.12], squeeze: [0.12, 0.62], sac: [0.62, 1] }; // of the whole case
const HALF = 0.6; // half the length of the cut, in radii
const HIGH = 0.56; // how far it stands out, in radii

const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ------------------------------------------------------------------ the bump, with its opening */

let _geo = null;
/** A round sheet of points, close together in the middle. The shader lifts it into shape. */
export function cystGeometry() {
  if (_geo) return _geo;
  const RINGS = 46;
  const AROUND = 84;
  const pos = [0, 0, 0];
  const idx = [];
  for (let r = 1; r <= RINGS; r++) for (let a = 0; a < AROUND; a++) {
    const d = 1.42 * (r / RINGS) ** 1.1;
    const th = (a / AROUND) * Math.PI * 2;
    pos.push(Math.cos(th) * d, 0, Math.sin(th) * d);
  }
  for (let a = 0; a < AROUND; a++) idx.push(0, 1 + ((a + 1) % AROUND), 1 + a);
  for (let r = 0; r < RINGS - 1; r++) for (let a = 0; a < AROUND; a++) {
    const k = 1 + r * AROUND + a;
    const l = 1 + r * AROUND + ((a + 1) % AROUND);
    idx.push(k, l, k + AROUND, l, l + AROUND, k + AROUND);
  }
  _geo = new THREE.BufferGeometry();
  _geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  _geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  _geo.setIndex(idx);
  return _geo;
}

const SHAPE = /* glsl */ `
uniform vec2 uCut;    // the cut so far, from and to, along x
uniform float uGape;  // how wide it stands open
uniform float uSlack; // how empty the skin over it is
float cySS(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float cySq(float x) { return x * x; }
float cyHill(float r) { float k = clamp(1.0 - r * r / 1.75, 0.0, 1.0); return k * k * (1.0 + 0.75 * r * r); }
// how much of the opening is here: 1 in its middle, 0 at its ends
float cyLens(float x) { float h = max(0.5 * (uCut.y - uCut.x), 1e-3); float k = (x - 0.5 * (uCut.x + uCut.y)) / h; return max(0.0, 1.0 - k * k); }
float cyWide(float x) { return 0.012 + (0.2 * uGape) * sqrt(cyLens(x)); }
float cyHeight(vec2 q) {
  float r = length(q);
  float y = cyHill(r);
  // empty, the skin hangs in soft folds around the opening
  y *= 1.0 + uSlack * (0.16 * sin(atan(q.y, q.x) * 5.0 + 1.0) * cySS(0.15, 0.8, r) * cySS(1.3, 0.7, r) - 0.14 * cySS(0.75, 0.0, r));
  float l = cyLens(q.x);
  float w = cyWide(q.x);
  float d = abs(q.y);
  float in_ = cySS(w * 1.25, w * 0.15, d) * min(1.0, l * 3.0);
  y -= in_ * (0.05 + 0.5 * uGape);
  y += (0.03 + 0.09 * uGape) * exp(-cySq((d - w - 0.045) / 0.055)) * min(1.0, l * 2.0);
  return y;
}
`;

export function cystMaterial() {
  const u = {
    uCut: { value: new THREE.Vector2(0, 0) }, uGape: { value: 0 }, uSlack: { value: 0 },
    uRed: { value: 0.5 }, uFill: { value: 1 }, uSac: { value: 0 }, uBlood: { value: 1 }, uGuide: { value: 1 }, uHL: { value: 0 },
  };
  const m = new THREE.MeshPhysicalMaterial({ color: '#d9a08a', roughness: 0.46, specularIntensity: 0.6, clearcoat: 0.55, clearcoatRoughness: 0.3, ior: 1.4, envMapIntensity: 0.8, transparent: true });
  m.onBeforeCompile = (s) => {
    softLight(s);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vCy; varying float vHill;\n${SHAPE}`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec2 q = position.xz; float hy = cyHeight(q);
        vec3 objectNormal = normalize(vec3(hy - cyHeight(q + vec2(0.02, 0.0)), 0.02, hy - cyHeight(q + vec2(0.0, 0.02))));
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(1.0, 0.0, 0.0);
        #endif
        vCy = q; vHill = cyHill(length(q));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(q.x, hy, q.y);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vCy; varying float vHill;\nuniform float uRed; uniform float uFill; uniform float uSac; uniform float uBlood; uniform float uGuide; uniform float uHL;\nfloat cyWet = 0.0;\n${SHAPE}
        float cyNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          #define CYH(v) fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453)
          return mix(mix(CYH(i), CYH(i + vec2(1.0, 0.0)), f.x), mix(CYH(i + vec2(0.0, 1.0)), CYH(i + vec2(1.0, 1.0)), f.x), f.y); }
        float cyPore(vec2 p) { p = mat2(0.8, 0.6, -0.6, 0.8) * p * 19.0; vec2 i = floor(p); // one small round pore in each square, never in its middle
          vec2 at = 0.3 + 0.4 * vec2(CYH(i), CYH(i + 41.7)); return cySS(0.27, 0.02, length(p - i - at)) * (0.55 + 0.45 * CYH(i + 7.3)); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          vec3 skin = diffuseColor.rgb;
          float r = length(vCy);
          // stretched skin: rosy around, and in the middle the pale filling shines through
          vec3 c = skin * mix(vec3(1.0), vec3(1.05, 0.68, 0.64), uRed * mix(0.8, 1.0, cySS(0.05, 0.6, vHill)) * (0.8 + 0.4 * cyNoise(vCy * 4.0 + 3.0)));
          c *= 0.955 + 0.09 * cyNoise(vCy * 34.0);
          c *= 1.0 - 0.2 * cyPore(vCy); // pores, as on the skin around it, pulled wide
          // thin skin under tension: fine threads shine through it
          float web = cySS(0.028, 0.0, abs(cyNoise(vCy * 2.6 + 4.0 + 0.7 * cyNoise(vCy * 7.0)) - 0.5)) * cySS(0.2, 0.5, r) * cySS(1.15, 0.8, r);
          c *= vec3(1.0) - vec3(0.1, 0.3, 0.26) * web * (0.4 + 0.6 * uRed);
          c = mix(c, vec3(0.80, 0.62, 0.42) * (0.6 + 0.7 * dot(skin, vec3(0.333))), 0.42 * uFill * cySS(0.62, 0.0, r));
          float w = cyWide(vCy.x); float l = cyLens(vCy.x); float d = abs(vCy.y);
          float cut = min(1.0, l * 4.0) * step(0.004, uCut.y - uCut.x);
          // the dark plug in the middle, until it is cut
          float plug = cySS(0.078, 0.05, length(vCy * vec2(1.0, 1.12)) + 0.018 * (cyNoise(vCy * 30.0 + 2.0) - 0.5)) * (1.0 - cut);
          c = mix(c, vec3(0.035, 0.018, 0.012), plug * 0.94);
          c = mix(c, c * vec3(0.8, 0.5, 0.45), cySS(0.16, 0.07, r) * (1.0 - plug) * 0.6 * (1.0 - cut));
          // where to cut
          float dash = cySS(0.32, 0.4, fract(vCy.x * 7.5 + 0.5)) * cySS(1.0, 0.92, fract(vCy.x * 7.5 + 0.5)) * cySS(0.026, 0.014, d) * step(abs(vCy.x), ${HALF.toFixed(2)}) * (1.0 - cut) * (1.0 - plug);
          c = mix(c, vec3(1.0, 0.97, 0.92), dash * uGuide * 0.85);
          // the opening: its edges, the deep, and what sits in it
          float in_ = cySS(w * 1.1, w * 0.75, d) * cut;
          float lip = exp(-cySq((d - w * 1.12 - 0.02) / 0.035)) * cut;
          c = mix(c, mix(vec3(0.70, 0.36, 0.30), vec3(0.55, 0.07, 0.06), uBlood), lip * 0.55);
          vec3 deep = mix(vec3(0.30, 0.12, 0.09), vec3(0.20, 0.012, 0.012), uBlood) * (0.5 + 0.8 * cySS(0.0, w, d));
          vec3 cream = vec3(0.86, 0.74, 0.47) * (0.75 + 0.35 * cyNoise(vCy * 26.0));
          vec3 sac = mix(vec3(0.90, 0.83, 0.74), vec3(0.80, 0.55, 0.50), 0.5 * cyNoise(vCy * 15.0 + 7.0));
          vec3 inside = mix(deep, cream, uFill * cySS(w * 0.95, w * 0.5, d) * cySS(0.02, 0.2, l));
          inside = mix(inside, sac, uSac * cySS(w * 0.9, w * 0.45, d) * cySS(0.05, 0.3, l));
          c = mix(c, inside, in_);
          cyWet = max(in_, lip * 0.7);
          diffuseColor.rgb = c * (1.0 + 0.07 * uHL);
          diffuseColor.a = cySS(0.02, 0.62, vHill);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, cyWet); roughnessFactor = mix(0.6, roughnessFactor, cySS(0.1, 0.6, vHill));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float bh = (-0.5 * cyPore(vCy) + 0.35 * cyNoise(vCy * 52.0)) * 0.004 * cySS(0.05, 0.3, vHill) * (1.0 - cyWet);
          vec3 dx = dFdx(vViewPosition); vec3 dy = dFdy(vViewPosition);
          float unit = max(length(dFdx(vCy)), 1e-5) / max(length(dx), 1e-9);
          vec3 g1 = cross(dy, normal); vec3 g2 = cross(normal, dx); float det = dot(dx, g1);
          vec2 dh = vec2(dFdx(bh), dFdy(bh)) / unit;
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * g1 + dh.y * g2));
        }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= cySS(0.3, 0.75, vHill);\n#endif');
  };
  m.customProgramCacheKey = () => 'pp-cyst-v2';
  underLamp(m, 'mix(vec3(0.03, 0.006, 0.06), vec3(1.2, 0.4, 0.04), 0.5 * uFill * cySS(0.7, 0.0, length(vCy)))');
  m.userData.u = u;
  return m;
}

/* ------------------------------------------------------------------ the sac */

const LONG = 30;
const ROUND = 28;

export function sacMaterial() {
  return underLamp(new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.16, envMapIntensity: 0.7, sheen: 0.4, sheenColor: new THREE.Color('#ffd9c8'), transparent: true }), 'vec3(0.7, 0.34, 0.12) * (0.2 + ppL)');
}

/** The empty bag. u runs from its bottom (0) to where the tweezers have it (1). */
const bag = (u) => Math.max(0, Math.sin(Math.PI * Math.min(1, u * 0.94 + 0.02))) ** 0.55 * (1 - 0.62 * ease(0.62, 1, u)) + 0.1;

class Sac {
  constructor(ctx, R) {
    this.ctx = ctx;
    this.R = R;
    this.H = R * 2.5; // from the bottom to the grip, hanging free
    this.out = 0; // 0..1 how much of it is out
    this.left = 1;
    this.seed = Math.random() * 20;
    this.root = new THREE.Vector3();
    this.tip = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 1, 0);
    this.vel = new THREE.Vector3();
    const n = LONG * ROUND;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('color', this.col);
    const idx = [];
    for (let i = 0; i < LONG - 1; i++) for (let j = 0; j < ROUND; j++) {
      const a = i * ROUND + j;
      const b = i * ROUND + ((j + 1) % ROUND);
      idx.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, sacMaterial());
    this.mesh.name = 'Sac';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    ctx.group.add(this.mesh);
  }

  /** from: the opening (or the free bottom), to: the grip. normal: the way out of the skin. slit: how wide the opening lets it be. */
  shape(from, to, normal, slit, stretch) {
    const { R, seed, out } = this;
    const L = from.distanceTo(to);
    this.mesh.visible = L > R * 0.05 && out > 0.01;
    if (!this.mesh.visible) return;
    const free = slit <= 0;
    // it leaves the opening straight up, then bends over toward the tweezers
    _a.copy(from).addScaledVector(normal, free ? 0 : L * 0.42);
    if (free) _a.lerpVectors(from, to, 0.5);
    for (let i = 0; i < LONG; i++) {
      const t = i / (LONG - 1);
      const v = 1 - t;
      _p.set(0, 0, 0).addScaledVector(from, v * v).addScaledVector(_a, 2 * v * t).addScaledVector(to, t * t);
      _t.set(0, 0, 0).addScaledVector(from, -2 * v).addScaledVector(_a, 2 * (v - t)).addScaledVector(to, 2 * t).normalize();
      _x.set(0.27, 0.13, 0.95).cross(_t).normalize();
      _z.crossVectors(_t, _x);
      const u = 1 - (1 - t) * out;
      let r = R * bag(free ? t : u) * (1 - 0.34 * stretch);
      // folds run along it where it is pulled, and gather at both ends
      const pinch = Math.max(ease(0.55, 1, u), free ? ease(0.25, 0, t) * 0.4 : ease(0.3, 0, t));
      if (!free) r = Math.min(r, slit + (r - slit) * ease(0, 0.42, t));
      if (free) r *= Math.sqrt(1 - (1 - Math.min(1, t / 0.12)) ** 2) * 0.98 + 0.02;
      for (let j = 0; j < ROUND; j++) {
        const th = (j / ROUND) * Math.PI * 2;
        const fold = Math.sin(th * 5 + seed + u * 5) * 0.55 + Math.sin(th * 9 + seed * 2 - u * 9) * 0.35;
        const lump = Math.sin(u * 13 + th * 2 + seed) * 0.05 + Math.sin(u * 23 - th * 3 + seed * 3) * 0.03;
        const w = r * (1 + fold * (0.05 + 0.2 * pinch) + lump);
        const k = i * ROUND + j;
        _b.set(0, 0, 0).addScaledVector(_x, Math.cos(th)).addScaledVector(_z, Math.sin(th) * (free ? 0.86 : 0.8));
        this.pos.setXYZ(k, _p.x + _b.x * w, _p.y + _b.y * w, _p.z + _b.z * w);
        // pearly, yellower where a little is left in it, with fine pink threads
        const deep = 0.76 + 0.24 * (fold * 0.5 + 0.5);
        const thread = Math.max(0, Math.sin(th * 3 + u * 16 + seed * 5) - 0.86) * 5;
        const old = 0.5 + 0.5 * Math.sin(u * 6 + th + seed);
        this.col.setXYZ(k, deep * (0.90 - 0.10 * thread), deep * (0.80 - 0.06 * old - 0.42 * thread), deep * (0.66 - 0.16 * old - 0.36 * thread));
      }
    }
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    // (the seam of the tube: both of its sides must agree)
    this.mesh.material.opacity = Math.min(0.96, this.left);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/* ------------------------------------------------------------------ the case */

export class Cyst {
  constructor(ctx, b, hit) {
    this.ctx = ctx;
    this.b = b;
    b.def = { ...b.def };
    this.cut = null; // [from, to] along the line, -1..1
    this.squeezed = 0;
    this.gape = 0;
    this.wantGape = 0;
    this.high = HIGH;
    this.pinch = 0;
    this.lift = 0;
    this.sac = null;
    b.dome.geometry = cystGeometry();
    b.dome.material.dispose();
    b.dome.material = cystMaterial();
    sampleSkinColor(ctx.faceMesh, hit, b.dome.material.color);
    b.dome.renderOrder = 0;
    this.go('cut', true);
  }

  go(step, first = false) {
    this.step = step;
    const { b, ctx } = this;
    Object.assign(b.def, CYST_STEPS[step]);
    b.pressTarget = 0;
    this.within(0);
    if (first) return;
    ctx.hoverNews?.(b);
    ctx.refreshMarkers();
  }

  /** How far this step is, as a part of the whole case. */
  within(k) {
    const [a, z] = SHARE[this.step];
    this.b.progress = a + (z - a) * Math.max(0, Math.min(1, k));
  }

  /** The frame of the bump: x along the cut, y out of the skin, z down the face. */
  frame() {
    const { b } = this;
    _n.copy(b.normal);
    _z.set(0, -1, 0).addScaledVector(_n, _n.y);
    if (_z.lengthSq() < 0.05) _z.set(0, 0, 1).addScaledVector(_n, -_n.z);
    _z.normalize();
    _x.crossVectors(_n, _z).normalize();
    return { x: _x, y: _n, z: _z };
  }

  /** The top of it, where the opening is. */
  top(out) {
    return out.copy(this.b.pos).addScaledVector(this.b.normal, this.b.r * this.high * (0.94 - 0.2 * this.gape));
  }

  /** Where the lancet's tip rests at x (-1..1) along the line. */
  onLine(k, out) {
    const { b } = this;
    const { x } = this.frame();
    const d = k * HALF;
    const hill = Math.max(0, 1 - (d * d) / 1.75) ** 2 * (1 + 0.75 * d * d);
    return out.copy(b.pos).addScaledVector(x, d * b.r).addScaledVector(b.normal, b.r * this.high * hill);
  }

  /** How far along the line (-1..1) a point on the face is, and how far off it (in radii). */
  along(p) {
    const { x, z } = this.frame();
    _p.subVectors(p, this.b.pos);
    return { k: _p.dot(x) / (this.b.r * HALF), off: Math.abs(_p.dot(z)) / this.b.r };
  }

  opened() {
    const { b, ctx } = this;
    this.cut = [-1, 1];
    this.wantGape = 0.55;
    this.blip = 1;
    b.redness = Math.min(1, b.redness + 0.1);
    this.top(_p);
    ctx.fx.burst(_p, b.normal, { count: 10, color: 0xefe0ae, speed: 0.07 * ctx.scale, r: 0.0006 * ctx.scale, spread: 0.8, gravity: -0.6, life: 0.7 });
    ctx.sfx.play('cystOpen', { volume: 0.95, gap: 200 });
    ctx.ripple(b.pos, b.normal, b.r * 1.6);
    this.go('squeeze');
  }

  emptied() {
    const { b, ctx } = this;
    this.squeezed = 1;
    this.wantGape = 0.85;
    b.redness = Math.min(1, b.redness + 0.1);
    this.sac = new Sac(ctx, b.r * 0.5);
    ctx.sfx.play('popBig', { volume: 0.7, rate: 0.9, gap: 200 });
    this.go('sac');
    if (!ctx.auto && !ctx.customer?.live) ctx.hint('Empty! Now draw the sac out with the tweezers.', 'cyst-sac');
  }

  update(dt, time) {
    const { b, ctx } = this;
    const d = b.dome;
    const u = d.material.userData.u;
    const done = b.done;
    this.gape += ((done ? 0.3 : this.wantGape) - this.gape) * Math.min(1, dt * 5);
    this.blip = Math.max(0, (this.blip || 0) - dt * 2.4);
    this.pinch += ((this.step === 'squeeze' ? b.press : 0) - this.pinch) * Math.min(1, dt * 10);
    const slack = ease(0.3, 1, this.squeezed);
    let want = HIGH * (1 - 0.52 * slack) + this.lift * 0.22;
    if (done) want = 0;
    this.high += (want - this.high) * Math.min(1, dt * (done ? 9 : 6));
    const wob = Math.sin(time * 19 + b.seed * 10) * 0.025 * this.pinch + Math.sin(this.blip * 22) * this.blip * 0.06;
    const h = this.high * (1 + 0.16 * this.pinch + wob);
    u.uCut.value.set(this.cut ? this.cut[0] * HALF : 0, this.cut ? this.cut[1] * HALF : 0);
    u.uGape.value = this.gape * (1 - 0.25 * this.pinch) * (done ? this.high / 0.3 : 1);
    u.uSlack.value = slack;
    u.uRed.value = Math.min(1, b.redness * 0.9 + 0.2 * this.pinch);
    u.uFill.value = 1 - ease(0.72, 1, this.squeezed);
    u.uSac.value = this.sac && !this.sac.freed ? 1 : 0;
    u.uBlood.value += ((settingsStore.getState().blood === false ? 0 : 1) - u.uBlood.value) * Math.min(1, dt * 6);
    u.uGuide.value = this.step === 'cut' ? 0.72 + 0.28 * Math.sin(time * 3.2) : 0;
    u.uHL.value = b.highlight;
    const R = b.r * b.grow;
    d.visible = h > 0.01 && R > 0;
    if (d.visible) {
      const f = this.frame();
      _m.makeBasis(f.x, f.y, f.z);
      d.quaternion.setFromRotationMatrix(_m);
      d.position.copy(b.pos).addScaledVector(b.normal, -R * 0.02);
      d.scale.set(R * (1 - 0.13 * this.pinch), R * h, R * (1 + 0.05 * this.pinch));
      d.updateMatrixWorld();
    }
    this.moveSac(dt);
  }

  /** The tweezers have the sac at `tip`. True when all of it is out. */
  pull(tip, dt, speed) {
    const { sac, b } = this;
    this.top(sac.root);
    const far = sac.root.distanceTo(tip);
    const could = Math.min(1, far / (sac.H * 0.95));
    const ahead = Math.max(0, could - sac.out);
    // it comes in jerks: it sticks, then slides
    const slip = 0.55 + 0.6 * Math.max(0, Math.sin(sac.out * 34 + sac.seed)) ** 2;
    sac.out = Math.min(1, sac.out + Math.min(ahead, dt * 0.62 * speed * slip * (0.35 + Math.min(1, ahead * 3))));
    // more than it gives now: it stretches, and the skin comes up with it
    const most = sac.H * (sac.out * 1.02 + 0.2);
    sac.stretch = Math.min(1, Math.max(0, (far - sac.H * sac.out) / (sac.H * 0.25)));
    sac.tip.copy(tip);
    if (far > most) sac.tip.sub(sac.root).multiplyScalar(most / far).add(sac.root);
    sac.held = true;
    this.within(sac.out);
    this.lift += (0.5 * sac.stretch - this.lift) * Math.min(1, dt * 12);
    void b;
    return sac.out >= 0.995;
  }

  /** All of it is out and hangs from the tweezers. */
  free() {
    const { sac, b } = this;
    sac.freed = true;
    sac.root.copy(this.top(_p));
    sac.vel.copy(b.normal).multiplyScalar(0.012 * this.ctx.scale);
  }

  letGo() {
    if (this.sac) this.sac.held = false;
  }

  moveSac(dt) {
    const { sac, ctx, b } = this;
    if (!sac) return;
    const s = ctx.scale;
    if (!sac.freed) {
      this.top(sac.root);
      if (!sac.held) {
        // let go of: it sinks back a little, but what is out stays out
        this.lift = Math.max(0, this.lift - dt * 2);
        _p.copy(sac.root).addScaledVector(b.normal, Math.max(sac.R * 0.25, sac.H * sac.out * 0.72));
        _p.y -= sac.H * sac.out * 0.25;
        sac.tip.lerp(_p, sac.placed ? Math.min(1, dt * 9) : 1);
        sac.placed = true;
        sac.stretch = Math.max(0, (sac.stretch || 0) - dt * 5);
      }
      sac.shape(sac.root, sac.tip, b.normal, b.r * 0.2, sac.stretch || 0);
      return;
    }
    if (sac.held) {
      // hanging from the tweezers, with some weight
      sac.vel.y -= dt * 0.5 * s;
      sac.vel.multiplyScalar(Math.max(0, 1 - dt * 3.2));
      sac.root.addScaledVector(sac.vel, dt);
      _p.subVectors(sac.root, sac.tip);
      const L = sac.H * 0.94;
      const far = _p.length();
      _p.multiplyScalar(L / Math.max(far, 1e-9)).add(sac.tip);
      sac.vel.addScaledVector(_t.subVectors(_p, sac.root), Math.min(8, 1 / Math.max(dt, 0.004)) * 0.5);
      sac.root.lerp(_p, Math.min(1, dt * 16));
    } else {
      sac.vel.y -= dt * 0.9 * s;
      sac.root.addScaledVector(sac.vel, dt);
      sac.tip.addScaledVector(sac.vel, dt);
      sac.left -= dt * 1.5;
      if (sac.left <= 0) { sac.dispose(); this.sac = null; return; }
    }
    sac.shape(sac.root, sac.tip, b.normal, 0, 0);
  }

  dispose() {
    this.sac?.dispose();
    this.sac = null;
  }
}
