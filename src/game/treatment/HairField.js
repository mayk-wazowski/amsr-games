// Hairs that have to go, one at a time: nose hair, a beard, or the brows that meet in the middle. The tweezers grab
// one hair, it goes tight, the skin comes up with it, and then it lets go with its little white root on it.
// Each kind is one case on the face, like a packed nose.

import * as THREE from 'three';
import { SurfaceAnchor, castOnto } from './Surface.js';
import { sampleSkinColor } from './Blemishes.js';
import { PoreHoles } from './PoreField.js';
import { softLight } from '../character/skinDetail.js';
import { underLamp } from './UVLight.js';

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Matrix4();
const _col = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export const HOLD = 0.7; // how far along the hair the tweezers take it

/**
 * What grows where. Lengths and widths in metres at a head height of 0.24.
 *   grip: how far the skin comes along before the root lets go, times the usual
 */
export const HAIR_KINDS = {
  noseHair: { count: 26, len: [0.004, 0.0098], rad: 0.000135, grip: 0.9 },
  beardHair: { count: 50, len: [0.0055, 0.0105], rad: 0.00017, grip: 1.15 },
  browHair: { count: 46, len: [0.006, 0.0095], rad: 0.00014, grip: 0.8 },
};

/* ------------------------------------------------------------------ drawing: every hair in one go */

const VERT = /* glsl */ `
attribute vec3 aPos; attribute vec3 aDir; attribute vec3 aBend;
attribute vec4 aPull;  // where the hair is held, seen from its root, and how tight it is
attribute vec4 aShape; // length, radius, seed, root in the open 0..1
attribute vec4 aTint;  // color, how much of it is left (it fades away once it fell)
uniform float uThin;
varying float vHairT; varying vec4 vTint; varying float vRoot;
vec3 ppRest(float t) {
  float L = aShape.x; float s = aShape.z * 40.0;
  vec3 side = normalize(cross(aDir, vec3(0.31, 0.2, 0.93)));
  return L * (aDir * t + aBend * t * t + side * 0.05 * sin(t * 5.0 + s) * t);
}
vec3 ppHair(float t) {
  float h = ${HOLD.toFixed(2)};
  vec3 at = ppRest(h);
  vec3 q = ppRest(t);
  float k = min(t / h, 1.0);
  vec3 loose = q + (aPull.xyz - at) * k * k;
  vec3 tight = aPull.xyz * k + (t > h ? mix(normalize(aPull.xyz + 1e-6) * aShape.x * (t - h), q - at, 0.35) : vec3(0.0));
  return mix(loose, tight, aPull.w);
}
`;

let _material = null;
export function hairMaterial() {
  if (_material) return _material;
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.5, specularIntensity: 0.32, envMapIntensity: 0.22, transparent: true });
  m.userData.uThin = { value: 0.0001 };
  m.onBeforeCompile = (s) => {
    softLight(s);
    s.uniforms.uThin = m.userData.uThin;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        float tt = position.y; vec3 along = ppHair(min(tt + 0.02, 1.0)) - ppHair(max(tt - 0.02, 0.0));
        along = normalize(along + vec3(0.0, 1e-9, 0.0));
        vec3 sx = normalize(cross(along, vec3(0.37, 0.61, 0.70))); vec3 sy = cross(along, sx);
        vec3 ring = sx * position.x + sy * position.z;
        vec3 objectNormal = ring;
        #ifdef USE_TANGENT
        vec3 objectTangent = along;
        #endif
        vHairT = tt; vTint = aTint; vRoot = aShape.w;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 mid = aPos + ppHair(tt);
        float wide = aShape.y * (1.0 - 0.72 * tt * tt);
        // never thinner than the picture can show
        wide = max(wide, -(modelViewMatrix * vec4(mid, 1.0)).z * uThin * (1.0 - 0.35 * tt));
        float off = (tt - 0.045) / 0.035; float bulb = vRoot * exp(-off * off);
        wide *= (1.0 + 1.9 * bulb) * smoothstep(1.02, 0.97, tt) * mix(1.0, smoothstep(-0.02, 0.02, tt), vRoot);
        vec3 transformed = mid + ring * wide;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHairT; varying vec4 vTint; varying float vRoot;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 hair = vTint.rgb * (0.75 + 0.5 * vHairT);
        // the root that sat in the skin: pale and a little see-through
        hair = mix(hair, vec3(0.86, 0.74, 0.60), vRoot * smoothstep(0.17, 0.06, vHairT) * 0.92);
        diffuseColor.rgb = hair; diffuseColor.a = vTint.a;`);
  };
  m.customProgramCacheKey = () => 'pp-hair-v1';
  underLamp(m, 'vec3(0.02, 0.02, 0.06)');
  _material = m;
  return m;
}

/* A bit of skin pulled up into a point: wide and flat at the foot, steep at the top. */
let _tentGeo = null;
function tentGeometry() {
  if (_tentGeo) return _tentGeo;
  const shape = (r) => (Math.exp(-r * 2.6) - Math.exp(-2.6)) / (1 - Math.exp(-2.6));
  const profile = [];
  for (let i = 18; i >= 0; i--) { const r = (i / 18) ** 1.3; profile.push(new THREE.Vector2(r, shape(Math.sqrt(r * r + 0.004) - 0.0632))); }
  _tentGeo = new THREE.LatheGeometry(profile, 28);
  _tentGeo.computeVertexNormals();
  return _tentGeo;
}
export function tentMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: '#d9a08a', roughness: 0.52, specularIntensity: 0.5, envMapIntensity: 0.7, transparent: true, depthWrite: false });
  const u = { uRed: { value: 0 } };
  m.onBeforeCompile = (s) => {
    softLight(s);
    s.uniforms.uRed = u.uRed;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTent;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTent = position.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTent; uniform float uRed;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 0.7, 0.66), uRed * smoothstep(0.1, 0.9, vTent));
        diffuseColor.a = smoothstep(0.0, 0.3, vTent);`);
  };
  m.customProgramCacheKey = () => 'pp-tent-v1';
  underLamp(m, 'vec3(0.03, 0.01, 0.05)');
  m.userData.u = u;
  return m;
}

export class HairSet {
  constructor(max, quality = 'high') {
    const g = new THREE.InstancedBufferGeometry();
    const N = quality === 'low' ? 9 : 14;
    const S = quality === 'low' ? 4 : 6;
    const pos = [];
    const idx = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j < S; j++) pos.push(Math.cos((j / S) * Math.PI * 2), i / N, Math.sin((j / S) * Math.PI * 2));
    for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) {
      const a = i * S + j;
      const b = i * S + ((j + 1) % S);
      idx.push(a, a + S, b, b, a + S, b + S);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const add = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.aPos = add('aPos', 3);
    this.aDir = add('aDir', 3);
    this.aBend = add('aBend', 3);
    this.aPull = add('aPull', 4);
    this.aShape = add('aShape', 4);
    this.aTint = add('aTint', 4);
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, hairMaterial());
    this.mesh.name = 'Hairs';
    this.mesh.frustumCulled = false;
  }

  /** x: { p, dir, bend, hold, tight, len, rad, seed, out, left }, color. Everything in the mesh's own space. */
  set(i, x, color) {
    this.aPos.setXYZ(i, x.p.x, x.p.y, x.p.z);
    this.aDir.setXYZ(i, x.dir.x, x.dir.y, x.dir.z);
    this.aBend.setXYZ(i, x.bend.x, x.bend.y, x.bend.z);
    this.aPull.setXYZW(i, x.hold.x, x.hold.y, x.hold.z, x.tight);
    this.aShape.setXYZW(i, x.len, x.rad, x.seed, x.out);
    this.aTint.setXYZW(i, color.r * x.shade, color.g * x.shade, color.b * x.shade, x.left);
  }

  flush(count) {
    this.geo.instanceCount = count;
    this.mesh.visible = count > 0;
    for (const a of [this.aPos, this.aDir, this.aBend, this.aPull, this.aShape, this.aTint]) a.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
  }
}

/** The same path the shader draws, for the hold point: from the root, in the mesh's own space. */
export function restAt(x, t, out) {
  out.set(0.31, 0.2, 0.93);
  _a.crossVectors(x.dir, out).normalize();
  return out.copy(x.dir).multiplyScalar(t).addScaledVector(x.bend, t * t).addScaledVector(_a, 0.05 * Math.sin(t * 5 + x.seed * 40) * t).multiplyScalar(x.len);
}

/* ------------------------------------------------------------------ the case */

const light = (c) => c.r * 0.3 + c.g * 0.6 + c.b * 0.1;

/** The brows: how high they are and the color of this face's own hair. Kept on the face, since it takes a few looks. */
export function findBrows(ctx) {
  const kept = ctx.faceMesh.userData.ppBrows;
  if (kept) return kept;
  const s = ctx.scale;
  const eyes = (ctx.sensitive || []).filter((z) => z.id === 'eye');
  const nose = ctx.areas.nose.point;
  const eyeY = eyes[0]?.pos.y ?? nose.y + 0.033 * s;
  const wide = Math.abs((eyes[0]?.pos.x ?? nose.x + 0.032 * s) - nose.x);
  const rows = [];
  for (let k = 0; k <= 20; k++) {
    const y = eyeY + (0.002 + k * 0.0017) * s;
    let sum = 0;
    let n = 0;
    let least = 9;
    let hair = null;
    for (const side of [-1, 1]) for (const f of [0.55, 0.7, 0.85, 1]) {
      const hit = castOnto(ctx.faceMesh, _o.set(nose.x + side * wide * f, y, nose.z + 0.05 * s), _d.set(0, 0, -1), 0.12 * s);
      if (!hit?.face) continue;
      const c = sampleSkinColor(ctx.faceMesh, hit, _col);
      const l = light(c);
      sum += l;
      n += 1;
      if (l < least) { least = l; hair = c.clone(); }
    }
    rows.push([n ? sum / n : 9, y, hair]);
  }
  // a brow is a dark band with lighter skin above and below it: the shade over the eye is dark too, but has no light below
  let best = null;
  let most = 0;
  for (let k = 4; k < rows.length - 4; k++) {
    const depth = Math.min(rows[k - 4][0], rows[k + 4][0]) / Math.max(1e-3, rows[k][0]);
    if (rows[k][0] < 9 && depth * (1 + k * 0.012) > most) { most = depth * (1 + k * 0.012); best = rows[k]; }
  }
  const y = best ? best[1] : eyeY + 0.016 * s;
  const hair = best?.[2] || new THREE.Color('#2a1a10');
  // hair is darker than the painted brow, which has skin shining through
  const l = Math.max(1e-3, light(hair));
  hair.multiplyScalar(Math.min(0.75, 0.022 / l));
  const out = { y, color: hair };
  ctx.faceMesh.userData.ppBrows = out;
  return out;
}

/** Where the nostrils really open on this face: looking up from below, the places that lie deepest and darkest. */
export function findNostrils(ctx) {
  const kept = ctx.faceMesh.userData.ppNostrils;
  if (kept) return kept;
  const s = ctx.scale;
  const out = [];
  for (const z of (ctx.sensitive || []).filter((q) => q.id === 'nostril')) {
    const list = [];
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      _o.set(z.pos.x + i * 0.0011 * s, z.pos.y - 0.02 * s, z.pos.z + j * 0.0011 * s);
      const hit = castOnto(ctx.faceMesh, _o, UP, 0.04 * s);
      if (!hit?.face) continue;
      list.push([hit.point.y / s - Math.min(0.012, light(sampleSkinColor(ctx.faceMesh, hit, _col)) * 0.05), _o.x, _o.z]);
    }
    if (list.length < 12) continue;
    list.sort((a, b) => b[0] - a[0]);
    const best = list.slice(0, 14);
    out.push({ x: best.reduce((t, q) => t + q[1], 0) / best.length, z: best.reduce((t, q) => t + q[2], 0) / best.length, y: z.pos.y });
  }
  ctx.faceMesh.userData.ppNostrils = out;
  return out;
}

export class HairField {
  constructor(ctx, b) {
    this.ctx = ctx;
    this.b = b;
    this.kind = HAIR_KINDS[b.typeId];
    this.hairs = [];
    this.out = 0;
    this.longest = 0;
    this.sore = 0; // the root that was last pulled at: how red it still is
    this.at = null;
    this.color = findBrows(ctx).color;
    this.find();
    this.total = this.hairs.length;
    this.set = new HairSet(Math.max(1, this.total), ctx.quality);
    ctx.skin.add(this.set.mesh);
    this.pores = new PoreHoles(Math.max(1, this.total));
    this.pores.geo.instanceCount = this.total;
    ctx.skin.add(this.pores.mesh);
    // the bit of skin that comes up with the root
    this.tent = new THREE.Mesh(tentGeometry(), tentMaterial());
    this.tent.frustumCulled = false;
    this.tent.visible = false;
    ctx.group.add(this.tent);
    this.round = 0;
    this.all = true;
    this.told = -1;
    this.update(0);
  }

  /** The places, one kind at a time. Each gives a point to look at, from where, and which way the hair grows. */
  * places() {
    const { ctx, b } = this;
    const s = ctx.scale;
    const nose = ctx.areas.nose.point;
    const R = Math.random;
    if (b.typeId === 'noseHair') {
      const holes = findNostrils(ctx);
      for (let i = 0; i < 400 && holes.length; i++) {
        const z = holes[i % holes.length];
        const side = Math.sign(z.x - nose.x) || 1;
        const a = R() * 6.2831;
        const r = Math.sqrt(0.1 + 0.9 * R()) * 0.003 * s;
        _w.set(z.x + Math.cos(a) * r * 0.85, z.y, z.z + Math.sin(a) * r);
        _o.copy(_w).add(_v.set(-side * 0.001, -0.022, 0.005).multiplyScalar(s));
        yield { from: _o, dir: _d.subVectors(_w, _o).normalize(), grow: new THREE.Vector3(Math.cos(a) * 0.2 + (R() - 0.5) * 0.2, -0.85, 0.42 + 0.3 * R()), bend: new THREE.Vector3((R() - 0.5) * 1.3 - side * 0.12, -0.12 - 0.35 * R(), -0.15 - 0.5 * R()), gap: 0.0008, reach: 0.034 * s, inside: true };
      }
    } else if (b.typeId === 'browHair') {
      const y = findBrows(ctx).y;
      for (let i = 0; i < 400; i++) {
        const u = R() * 2 - 1;
        const v = (R() + R() - 1) * (0.0042 + 0.0012 * Math.abs(u));
        _o.set(nose.x + u * 0.0135 * s, y + (v - 0.002 * (1 - Math.abs(u))) * s, nose.z + 0.06 * s);
        const side = Math.sign(u) || 1;
        // they grow up in the middle and fan out over the brows
        yield { from: _o, dir: _d.set(0, 0, -1), grow: new THREE.Vector3(side * (0.15 + 0.75 * Math.abs(u)) + (R() - 0.5) * 0.5, 0.75 - 0.45 * Math.abs(u) + (R() - 0.5) * 0.3, 0), bend: new THREE.Vector3(side * 0.28 * R(), (R() - 0.6) * 0.5, 0), flat: 0.42 + 0.3 * R(), gap: 0.0009, reach: 0.12 * s };
      }
    } else {
      const chin = ctx.areas.chin.point;
      for (let i = 0; i < 700; i++) {
        const a = R() * 6.2831;
        const r = Math.sqrt(R());
        const x = Math.cos(a) * r;
        _o.set(chin.x + x * 0.023 * s, chin.y + (Math.sin(a) * r * 0.0115 + 0.0015 + 0.004 * x * x) * s, chin.z + 0.05 * s);
        yield { from: _o, dir: _d.set(0, 0.05, -1).normalize(), grow: new THREE.Vector3(x * 0.5 + (R() - 0.5) * 0.7, -0.8 + (R() - 0.5) * 0.4, 0), bend: new THREE.Vector3((R() - 0.5) * 1.1, (R() - 0.5) * 0.7, (R() - 0.35) * 0.6), flat: 0.55 + 0.45 * R(), gap: 0.0019, reach: 0.12 * s };
      }
    }
  }

  find() {
    const { ctx, kind } = this;
    const s = ctx.scale;
    _inv.copy(ctx.faceMesh.matrixWorld).invert();
    const taken = [];
    for (const q of this.places()) {
      if (this.hairs.length >= kind.count) break;
      const hit = castOnto(ctx.faceMesh, q.from, q.dir, q.reach);
      if (!hit?.face || !hit.wn) continue;
      if (taken.some((p) => p.distanceTo(hit.point) < q.gap * s)) continue;
      taken.push(hit.point.clone());
      const anchor = new SurfaceAnchor(ctx.faceMesh, hit);
      const unit = 1 / anchor.restToWorld;
      const dir = q.grow.normalize();
      if (!q.inside) {
        // along the skin, and standing off it a little
        dir.addScaledVector(hit.wn, -dir.dot(hit.wn)).normalize().addScaledVector(hit.wn, q.flat).normalize();
        q.bend.addScaledVector(hit.wn, -q.bend.dot(hit.wn) * 0.8 - 0.1);
      }
      const len = kind.len[0] + (kind.len[1] - kind.len[0]) * Math.random() ** (this.b.typeId === 'noseHair' ? 1.9 : 1.4);
      const x = {
        anchor, unit, p: new THREE.Vector3(), n: new THREE.Vector3(),
        dir: dir.clone().transformDirection(_inv), bend: q.bend.clone().transformDirection(_inv).multiplyScalar(q.bend.length()),
        hold: new THREE.Vector3(), rest: new THREE.Vector3(), vel: new THREE.Vector3(), tight: 0, len: len * s * unit, mm: len * 1000,
        rad: kind.rad * (0.8 + 0.5 * Math.random()) * s * unit, seed: Math.random(), out: 0, left: 1, shade: 0.75 + 0.6 * Math.random(),
        grip: kind.grip * (0.6 + 0.9 * Math.random() ** 1.5), state: 'in', open: 0, wob: 0,
      };
      restAt(x, HOLD, x.rest);
      x.hold.copy(x.rest);
      this.hairs.push(x);
    }
  }

  get left() {
    return this.total - this.out;
  }

  /** World position of the root (t = 0) or of a point along the hair. */
  point(x, t, out) {
    if (t) restAt(x, t, out).add(x.p); else out.copy(x.p);
    return out.applyMatrix4(this.ctx.faceMesh.matrixWorld);
  }

  /** The hair closest to a place on the screen, in pixels: any part of it counts. */
  closest(px, py, wide) {
    const { camera, size } = this.ctx;
    const at = (x, t) => { this.point(x, t, _v).project(camera); return [((_v.x + 1) / 2) * size.width, ((1 - _v.y) / 2) * size.height]; };
    let best = null;
    let least = wide;
    for (const x of this.hairs) {
      if (x.state !== 'in') continue;
      const [ax, ay] = at(x, 0);
      const [bx, by] = at(x, 0.85);
      const l = (bx - ax) ** 2 + (by - ay) ** 2;
      const k = l ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l)) : 0;
      const d = Math.hypot(ax + (bx - ax) * k - px, ay + (by - ay) * k - py);
      if (d < least) { least = d; best = x; }
    }
    return best;
  }

  /** Is there a hair left within `far` of p? */
  near(p, far) {
    return this.hairs.some((x) => x.state === 'in' && this.point(x, 0, _v).distanceTo(p) < far);
  }

  /** A strip presses the hairs flat: k = how much of the way in this frame. */
  flatten(list, k) {
    for (const x of list) {
      for (const v of [x.dir, x.bend]) v.addScaledVector(x.n, (-0.13 - v.dot(x.n)) * k);
      x.dir.normalize();
      restAt(x, HOLD, x.rest);
      x.hold.copy(x.rest);
    }
    this.all = true;
  }

  /** A strip is coming off with hair x stuck to it at `at`. down: which way its underside looks (world). True when its root just let go. */
  wax(x, at, down) {
    const m = this.ctx.faceMesh.matrixWorld;
    _inv.copy(m).invert();
    _w.copy(at).applyMatrix4(_inv);
    if (x.state === 'in') { x.state = 'wax'; x.lean = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); }
    if (x.state === 'wax') {
      const reach = x.rest.length();
      const d = _w.distanceTo(x.p);
      x.hold.subVectors(_w, x.p);
      x.tight = Math.min(1, Math.max(0, (d / reach - 0.5) / 0.4));
      if (d < reach * 1.08) return false;
      this.outNow(x, 'waxed');
      return true;
    }
    // it hangs from the strip, root last
    x.free = Math.min(1, (x.free || 0) + 0.1);
    _v.copy(down).transformDirection(_inv).addScaledVector(x.lean, 1.1).normalize().multiplyScalar(x.rest.length()).add(_w);
    x.p.lerp(_v, x.free);
    x.hold.subVectors(_w, x.p);
    x.tight = Math.max(0.35, x.tight - 0.05);
    return false;
  }

  outNow(x, state) {
    const { b } = this;
    x.state = state;
    x.out = 1;
    x.lift = 0;
    this.out += 1;
    this.longest = Math.max(this.longest, x.mm);
    b.progress = this.out / this.total;
    if (!this.left) { this.tell(true); this.ctx.complete(b, b.quality); }
  }

  /** The strip is off: what it took is on it now, and the skin under it is pink for a while. */
  waxed(list, middle) {
    for (const x of list) Object.assign(x, { state: 'gone', left: 0, len: 0, rad: 0 });
    let least = 1e9;
    for (const x of this.hairs) {
      x.anchor.world(_v, _w);
      const d = _v.distanceTo(middle);
      if (d < least) { least = d; this.at = x; }
    }
    this.pulled = 0;
    this.sore = 1.4;
    this.pink = 1;
    this.all = true;
    this.tell(true);
  }

  /** The tweezers have hair x at `tip` (world). Returns how far the skin has come along: at 1 the root lets go. */
  pull(x, tip, px = 0) {
    const m = this.ctx.faceMesh.matrixWorld;
    x.state = 'held';
    _w.copy(tip).applyMatrix4(_inv.copy(m).invert()).sub(x.p);
    const reach = x.rest.length() * 1.04;
    const d = _w.length();
    const s = this.ctx.scale * x.unit;
    x.tight = Math.min(1, Math.max(0, (d / reach - 0.75) / 0.25));
    // close up the same pull is a longer way for the hand, so a long drag counts as well
    const over = Math.max(Math.max(0, d - reach) / (0.0062 * s * x.grip), x.tight > 0.6 ? (px - 40) / (75 * x.grip) : 0) / (this.ctx.pointer.type === 'touch' ? 0.75 : 1);
    // the skin gives a little, the hair hardly at all
    const give = Math.min(1, over);
    x.lift = give;
    x.hold.copy(_w).multiplyScalar(Math.min(1, (reach + 0.0024 * s * give) / Math.max(d, 1e-9)));
    this.at = x;
    this.pulled = give;
    this.sore = Math.max(this.sore, 0.35 + 0.5 * give);
    return over;
  }

  /** Let go without getting it: it springs back. */
  drop(x) {
    if (x.state !== 'held') return;
    x.state = 'in';
    x.wob = 1;
    this.pulled = 0;
  }

  /** The root lets go: from now on the hair hangs from the tweezers. */
  pluck(x) {
    x.state = 'free';
    x.out = 1;
    x.lift = 0;
    this.pulled = 0;
    this.sore = 1;
    this.out += 1;
    this.longest = Math.max(this.longest, x.mm);
    x.vel.copy(x.hold).normalize().multiplyScalar(0.03 * this.ctx.scale * x.unit);
    const { b } = this;
    b.progress = this.out / this.total;
    this.tell(true);
    if (!this.left) this.ctx.complete(b, b.quality);
  }

  /** The tweezers open: the hair falls and is gone. */
  fall(x) {
    if (x.state === 'free') x.state = 'fall';
  }

  tell(now) {
    if (this.told === this.out && !now) return;
    this.told = this.out;
    this.ctx.emit({ type: 'hairs', id: this.b.id, out: this.out, total: this.total, longest: Math.round(this.longest * 10) / 10 });
  }

  update(dt) {
    const { ctx, b } = this;
    hairMaterial().userData.uThin.value = this.thin();
    if (this.ending && !b.done) {
      this.endT = (this.endT || 0) - dt;
      const x = this.hairs.find((q) => q.state === 'in');
      if (this.endT <= 0 && x) { this.endT = 0.12; this.pluck(x); this.fall(x); ctx.sfx.play('hairPluck', { volume: 0.5, gap: 40 }); }
    }
    this.round = (this.round + 1) % 8;
    const { aPos, aUp, aPore } = this.pores;
    let moved = this.all;
    this.hairs.forEach((x, i) => {
      if (x.state !== 'free' && x.state !== 'fall' && x.state !== 'gone' && x.state !== 'waxed' && (this.all || i % 8 === this.round || x.state === 'held')) {
        x.anchor.computeLocal(x.p, x.n);
        x.n.multiplyScalar(x.anchor.sign);
        if (x.state === 'held' && x.lift) x.p.addScaledVector(x.n, 0.0011 * ctx.scale * x.unit * x.lift).addScaledVector(_v.copy(x.hold).normalize(), 0.0008 * ctx.scale * x.unit * x.lift);
        aPos.setXYZ(i, x.p.x, x.p.y, x.p.z);
        aUp.setXYZ(i, x.n.x, x.n.y, x.n.z);
        moved = true;
      }
      if (x.state === 'wax' || x.state === 'waxed') moved = true;
      if (x.state === 'in' && x.wob > 0) {
        // back it springs
        x.wob = Math.max(0, x.wob - dt * 3.2);
        x.tight = Math.max(0, x.tight - dt * 9);
        x.hold.lerp(x.rest, Math.min(1, dt * 14)).addScaledVector(x.n, Math.sin(x.wob * 26) * x.wob * x.len * 0.05);
        if (!x.wob) { x.hold.copy(x.rest); x.tight = 0; }
        moved = true;
      } else if (x.state === 'free') {
        // out: it follows the tweezers, root last, and swings a little
        if (this.tip) {
          _w.copy(this.tip).applyMatrix4(_inv.copy(ctx.faceMesh.matrixWorld).invert());
          _v.subVectors(x.p, _w);
          const L = x.len * HOLD;
          _a.set(0, -1, 0).transformDirection(_inv);
          x.vel.addScaledVector(_a, dt * 0.25 * ctx.scale * x.unit).multiplyScalar(Math.max(0, 1 - dt * 7));
          x.p.addScaledVector(x.vel, dt);
          _v.subVectors(x.p, _w);
          if (_v.length() > L) { _v.setLength(L); x.p.copy(_w).add(_v); }
          x.hold.subVectors(_w, x.p);
          x.tight = Math.max(0.55, x.tight - dt * 1.2);
        }
        moved = true;
      } else if (x.state === 'fall') {
        _a.set(0, -1, 0).transformDirection(_inv.copy(ctx.faceMesh.matrixWorld).invert());
        x.vel.addScaledVector(_a, dt * 0.55 * ctx.scale * x.unit).multiplyScalar(Math.max(0, 1 - dt * 1.4));
        x.p.addScaledVector(x.vel, dt);
        x.tight = Math.max(0, x.tight - dt * 4);
        x.left -= dt * 1.5;
        if (x.left <= 0) { x.left = 0; x.state = 'gone'; x.len = 0; x.rad = 0; }
        moved = true;
      }
      // the little pore it leaves
      const shut = x.out ? b.healed : 0;
      x.open = x.out ? Math.min(1, x.open + dt * 8) : 0;
      aPore.setXYZW(i, x.out && shut < 1 ? (0.00027 + 0.00008 * x.seed) * ctx.scale * x.unit : 0, x.open, shut, x.seed);
      this.set.set(i, x, this.color);
    });
    this.all = false;
    if (moved) { this.set.flush(this.total); aPos.needsUpdate = true; aUp.needsUpdate = true; aPore.needsUpdate = true; }
    this.sore = Math.max(0, this.sore - dt * (this.pink ? 0.1 : 0.45));
    this.pull01 = (this.pull01 || 0) + ((this.at?.state === 'held' ? this.pulled || 0 : 0) - (this.pull01 || 0)) * Math.min(1, dt * 22);
    this.raise();
  }

  /** The thinnest a hair may be drawn: just over a pixel, seen from one unit away, in the mesh's own size. */
  thin() {
    const { camera, size } = this.ctx;
    if (!camera || !size) return 0;
    const unit = this.hairs[0]?.unit || 1;
    return ((2 * Math.tan(((camera.fov || 40) * Math.PI) / 360)) / Math.max(1, size.height)) * 0.6 * unit;
  }

  raise() {
    const x = this.at;
    const k = this.pull01;
    this.tent.visible = !!x && k > 0.03;
    if (!this.tent.visible) return;
    const { ctx } = this;
    const mat = this.tent.material;
    if (x !== this.tentOf) {
      this.tentOf = x;
      x.anchor.world(_v, _w);
      const hit = castOnto(ctx.faceMesh, _o.copy(_v).addScaledVector(_w, 0.002 * ctx.scale), _d.copy(_w).negate(), 0.006 * ctx.scale);
      if (hit) mat.color.copy(sampleSkinColor(ctx.faceMesh, hit, _col));
    }
    mat.userData.u.uRed.value = 0.3 + 0.6 * k;
    x.anchor.world(_v, _w);
    const m = ctx.faceMesh.matrixWorld;
    const way = _a.copy(x.hold).transformDirection(m);
    way.multiplyScalar(0.75).add(_w).normalize();
    const s = ctx.scale;
    this.tent.position.copy(_v).addScaledVector(_w, -0.0001 * s);
    this.tent.quaternion.copy(_q.setFromUnitVectors(UP, way));
    this.tent.scale.set(0.0034 * s, 0.0026 * s * k, 0.0034 * s);
    this.tent.updateMatrixWorld();
  }

  /** The case's place in the skin shader: it is the bit of skin at the root in hand, which swells and reddens. */
  writeUniforms(overlay, i) {
    const x = this.at || this.hairs[0];
    if (!x) return;
    const u = overlay.uniforms;
    const r = x.anchor.rest;
    u.uPPA.value[i].set(r.x, r.y, r.z, (this.pink ? 0.009 : 0.0019) * this.ctx.scale * x.unit);
    u.uPPB.value[i].set(1, this.pull01 * 0.8, this.sore * 0.7 * (1 - this.b.healed), x.seed);
    u.uPPC.value[i].set(0, 0, 1, 0);
  }

  dispose() {
    this.set.dispose();
    this.pores.mesh.removeFromParent();
    this.pores.geo.dispose();
    this.tent.removeFromParent();
    this.tent.material.dispose();
  }
}
