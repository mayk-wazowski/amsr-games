// The strands that come out of pores and spots. Hundreds of them are drawn in one go: each is an
// instance of the same thin tube, bent in the vertex shader. A strand can stand up out of its pore,
// lie on the skin beside it, stick to a strip or a tissue, or fly into the vacuum.
//
//   StrandSet  only draws: set(i, {...}) writes one strand
//   StrandYard the loose strands on the face: rising, lying, being sucked in or wiped away

import * as THREE from 'three';
import { underLamp } from './UVLight.js';
import { SurfaceAnchor } from './Surface.js';

const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n = new THREE.Vector3();
const _inv = new THREE.Matrix4();

/** A tube along +Y from 0 to 1 with a radius of 1; the shader gives it its real shape. */
function tubeGeometry(quality) {
  const along = quality === 'low' ? 9 : 16;
  const around = quality === 'low' ? 5 : 8;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= along; i++) {
    // more rings near both ends, where it rounds off
    const u = i / along;
    const t = 0.5 - 0.5 * Math.cos(Math.PI * u) * (0.72 + 0.28 * Math.abs(Math.cos(Math.PI * u)));
    for (let a = 0; a < around; a++) {
      const w = (a / around) * Math.PI * 2;
      pos.push(Math.cos(w), t, Math.sin(w));
    }
  }
  for (let i = 0; i < along; i++) for (let a = 0; a < around; a++) {
    const k = i * around + a;
    const k2 = i * around + ((a + 1) % around);
    idx.push(k, k + around, k2, k2, k + around, k2 + around);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 0 : v)), 3));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
attribute vec3 aPos; attribute vec3 aUp; attribute vec3 aSide;
attribute vec4 aShape;  // visible length, radius, bend, lying 0..1
attribute vec4 aLook;   // seed, dark head 0..1, pale 0..1, how round the face is under it (1 / radius)
attribute float aTone;  // 0 white, 0.5 the usual brown heads, 1 black
varying float vTone;
varying float vT; varying vec3 vLook;
vec3 ppPath(float t, vec3 across) {
  float L = aShape.x; float s = t * L; float seed = aLook.x;
  // standing up out of the pore, bending over with its own weight
  float bend = aShape.z * t * (0.35 + 0.65 * t);
  vec3 up = aUp * (sin(bend + 1.5707963) * s) + aSide * (sin(bend) * s) + across * (sin(t * 6.0 + seed * 20.0) * L * 0.035 * t);
  // lying on the skin in a loose curl
  float c = (fract(seed * 7.31) - 0.5) * 5.2; c += c < 0.0 ? -0.35 : 0.35;
  c *= 1.0 + 1.5 * max(0.0, L * aLook.w - 0.55); // a long one lies in loops, so it stays on the nose
  float wig = sin(t * 9.0 + seed * 31.0) * L * 0.045;
  vec3 lie = aSide * (sin(c * t) / c * L + aShape.y * 1.6) + across * ((1.0 - cos(c * t)) / c * L + wig)
    + aUp * (aShape.y * (0.72 + 0.5 * sin(t * 5.0 + seed * 9.0) * sin(t * 3.14159)));
  lie -= aUp * dot(lie, lie) * 0.5 * aLook.w;
  return aPos + mix(up, lie, aShape.w);
}
`;
const NORMAL = /* glsl */ `
vec3 across = normalize(cross(aUp, aSide));
float tt = position.y;
vec3 cA = ppPath(max(0.0, tt - 0.03), across); vec3 cB = ppPath(min(1.0, tt + 0.03), across);
vec3 along = normalize(cB - cA + aUp * 1e-7);
vec3 ref = normalize(mix(across, aUp, aShape.w) + aSide * 0.01);
vec3 bx = normalize(cross(along, ref)); vec3 bz = cross(bx, along);
vec3 ring = bx * position.x + bz * position.z;
float ends = sqrt(clamp(min(tt, 1.0 - tt) / 0.07, 0.0, 1.0));
float lumps = 1.0 + clamp(aShape.x / (aShape.y * 7.0), 0.0, 1.0) * (0.16 * sin(tt * 13.0 + aLook.x * 40.0) + 0.1 * sin(tt * 29.0 + aLook.x * 70.0));
// thin where it was held deep in the pore, thick near the head
float rad = aShape.y * ends * lumps * mix(0.62, 1.0, smoothstep(0.0, 0.75, tt));
vec3 objectNormal = normalize(ring + along * 1.6 * (smoothstep(0.9, 1.0, tt) - 1.0 + smoothstep(0.0, 0.1, tt)));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(1.0, 0.0, 0.0);
#endif
vT = tt; vLook = aLook.xyz; vTone = aTone;
`;
const FRAG = /* glsl */ `
{
  // waxy yellow body, paler deep down, with a dark head that sat in the open air
  vec3 body = mix(vec3(0.60, 0.39, 0.13), vec3(0.76, 0.61, 0.34), clamp(vLook.z + 0.25 * (1.0 - vT), 0.0, 1.0));
  // the player's own color: creamy white one way, dark brown to black the other
  float light = clamp(1.0 - vTone * 2.0, 0.0, 1.0); float night = clamp(vTone * 2.0 - 1.0, 0.0, 1.0);
  body = mix(body, mix(vec3(0.80, 0.70, 0.50), vec3(0.90, 0.86, 0.74), vLook.z), light * (0.55 + 0.45 * light));
  body = mix(body, mix(vec3(0.13, 0.065, 0.025), vec3(0.22, 0.12, 0.05), vLook.z), night);
  body *= 0.9 + 0.14 * sin(vT * 21.0 + vLook.x * 50.0);
  // (more than 1: still in its pore, where nearly all that shows is the head)
  float inside = max(0.0, vLook.y - 1.0);
  float head = smoothstep(0.66 - 0.5 * inside, 0.9 - 0.45 * inside, vT) * min(1.0, vLook.y * 1.25);
  // most heads are dark brown, some nearly black and a few still honey
  float kind = fract(vLook.x * 13.7);
  vec3 tip = mix(vec3(0.05, 0.024, 0.012), mix(vec3(0.014, 0.008, 0.006), vec3(0.2, 0.095, 0.03), step(0.86, kind)), step(0.62, kind));
  vec3 honey = mix(vec3(0.34, 0.17, 0.045), vec3(0.62, 0.42, 0.17), step(0.45, kind));
  tip = mix(tip, mix(honey, vec3(0.88, 0.80, 0.62), smoothstep(0.5, 1.0, light)), smoothstep(0.0, 0.5, light));
  tip = mix(tip, vec3(0.008, 0.006, 0.006), night * 0.9);
  diffuseColor.rgb = mix(body, mix(tip * 3.0 + vec3(0.03, 0.012, 0.0), tip, smoothstep(0.8 - 0.3 * inside, 1.0, vT)), head);
}
`;

let _material = null;
export function strandMaterial() {
  if (_material) return _material;
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.24, envMapIntensity: 0.32 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', NORMAL)
      .replace('#include <begin_vertex>', 'vec3 transformed = ppPath(tt, across) + ring * rad;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vT; varying vec3 vLook; varying float vTone;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG}`);
  };
  m.customProgramCacheKey = () => 'pp-strand-v5';
  underLamp(m, 'vec3(1.5, 0.4, 0.03) * (0.4 + ppL)');
  _material = m; // shared by every set, so its shader is only built once
  return m;
}

export class StrandSet {
  constructor(max, quality = 'high') {
    this.max = max;
    const g = tubeGeometry(quality);
    const add = (name, n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.aPos = add('aPos', 3);
    this.aUp = add('aUp', 3);
    this.aSide = add('aSide', 3);
    this.aShape = add('aShape', 4);
    this.aLook = add('aLook', 4);
    this.aTone = add('aTone', 1);
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, strandMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Strands';
  }

  /** p, up, side: Vector3 in the mesh's space. len and rad in the same units. */
  set(i, p, up, side, len, rad, bend, lay, seed, dark, pale, round = 0, tone = 0.5) {
    this.aPos.setXYZ(i, p.x, p.y, p.z);
    this.aUp.setXYZ(i, up.x, up.y, up.z);
    this.aSide.setXYZ(i, side.x, side.y, side.z);
    this.aShape.setXYZW(i, len, rad, bend, lay);
    this.aLook.setXYZW(i, seed, dark, pale, round);
    this.aTone.setX(i, tone);
    this.dirty = true;
  }

  flush(count = this.geo.instanceCount) {
    this.geo.instanceCount = count;
    this.mesh.visible = count > 0;
    if (!this.dirty) return;
    this.dirty = false;
    for (const a of [this.aPos, this.aUp, this.aSide, this.aShape, this.aLook, this.aTone]) a.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose(); // the material is shared
  }
}

/* ------------------------------------------------------------------ loose strands on the face */

const ease = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/**
 * Every strand on the face. Positions are kept in the face mesh's own space, so nothing moves when the
 * head turns; a few anchors are read again each frame so they also follow a smile.
 *   plug    still in its pore, only its head shows
 *   rise    coming out
 *   lie     loose on the skin
 *   suck    on its way into the vacuum
 *   stuck   hangs on a strip or a tissue, which moves it
 *   fade    washed away
 */
export class StrandYard {
  constructor(ctx, max) {
    this.ctx = ctx;
    this.set = new StrandSet(max, ctx.quality);
    ctx.skin.add(this.set.mesh);
    this.items = [];
    this.round = 0;
    this.dirty = true;
  }

  /** hit: a raycast hit on the face, or anchor: a SurfaceAnchor. len and rad in world metres. */
  add({ hit, anchor, len, rad, dark = 1, pale = Math.random(), state = 'plug', side = null, owner = null, curl = 1.5, grow = 1, tone = 0.5, snap = 0 }) {
    if (this.items.length >= this.set.max) {
      const i = this.items.findIndex((x) => x.state === 'lie');
      if (i < 0) return null;
      this.items.splice(i, 1);
    }
    const a = anchor || new SurfaceAnchor(this.ctx.faceMesh, hit);
    const unit = 1 / a.restToWorld;
    const it = {
      anchor: a, p: new THREE.Vector3(), n: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0),
      len: len * unit, rad: rad * unit, mm: (len / this.ctx.scale) * 1000, dark, pale, curl, tone, snap, up: 0, seed: Math.random(), state, t: 0, out: 0, lay: 0, owner, grow, unit,
    };
    this.place(it);
    this.turn(it, side || _v.set(Math.random() - 0.5, Math.random() - 0.7, Math.random() - 0.5));
    this.items.push(it);
    this.dirty = true;
    return it;
  }

  place(it) {
    it.anchor.computeLocal(it.p, it.n);
    it.n.multiplyScalar(it.anchor.sign);
  }

  /** Which way it bends and lies: `dir` in the mesh's space, laid flat on the skin. */
  turn(it, dir) {
    it.side.copy(dir).addScaledVector(it.n, -dir.dot(it.n));
    if (it.side.lengthSq() < 1e-12) it.side.set(it.n.y, -it.n.x, 0.01).addScaledVector(it.n, -0.01 * it.n.z);
    it.side.normalize();
  }

  toLocal(world, out) {
    return out.copy(world).applyMatrix4(_inv.copy(this.ctx.faceMesh.matrixWorld).invert());
  }

  /** Pull a plug out of its pore. dir (world): the way the hand goes; it falls over to that side. */
  pull(it, dir, speed = 1) {
    if (it.state !== 'plug') return;
    it.state = 'rise';
    it.t = 0;
    it.speed = speed;
    if (dir && dir.lengthSq() > 1e-12) {
      _v.copy(dir).normalize();
      _v.x += (Math.random() - 0.5) * 0.9;
      _v.y += (Math.random() - 0.5) * 0.9;
      this.turn(it, _v);
    }
  }

  /** The loose strands within `radius` (world) of p. */
  near(p, radius, states = ['lie', 'rise']) {
    this.toLocal(p, _w);
    return this.items.filter((it) => states.includes(it.state) && (_v.copy(it.p).addScaledVector(it.side, it.lay * it.len * 0.4)).distanceTo(_w) < radius * it.unit);
  }

  /** Everything loose under the nozzle flies into it. */
  suck(list, target) {
    for (const it of list) {
      it.state = 'suck';
      it.t = 0;
      it.from = it.p.clone();
      it.up0 = it.n.clone();
      it.target = target;
      it.lay0 = it.lay;
      it.out = Math.max(it.out, 0.05);
    }
  }

  fade(list, rate = 2.5) {
    for (const it of list) if (it.state !== 'fade') { it.state = 'fade'; it.t = 0; it.rate = rate; }
  }

  drop(it) {
    it.gone = true;
    this.dirty = true;
  }

  count(owner) {
    return this.items.reduce((n, it) => n + (it.owner === owner ? 1 : 0), 0);
  }

  get loose() {
    return this.items.reduce((n, it) => n + (it.state === 'lie' || it.state === 'rise' ? 1 : 0), 0);
  }

  update(dt) {
    const list = this.items;
    if (!list.length) {
      if (this.set.geo.instanceCount) this.set.flush(0);
      return;
    }
    // follow the skin: one twelfth of them each frame is plenty for a face that only smiles
    this.round = (this.round + 1) % 12;
    const round = 1 / (0.011 * this.ctx.scale); // about how round a nose is
    let gone = false;
    let j = 0;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      let move = this.dirty;
      if (i % 12 === this.round && it.state !== 'suck' && it.state !== 'stuck') { this.place(it); move = true; }
      it.t += dt;
      switch (it.state) {
        case 'rise': {
          move = true;
          const T = (0.34 + Math.min(0.5, it.mm * 0.07)) / it.speed;
          if (it.t < 0) { it.grow = 0; break; } // its turn comes later
          it.grow = 1;
          // a hard one hangs on and then shoots out, a soft one flows (snap: -1 soft .. 1 hard)
          it.out = Math.max(it.up * 0.42, ease(it.t / T) ** (0.8 + (it.snap > 0 ? 1.6 : 0.3) * it.snap));
          it.lay = ease((it.t - T * 0.8) / 0.3);
          if (it.lay >= 1) { it.state = 'lie'; it.out = 1; }
          break;
        }
        case 'held': move = true; break; // on its way out: its spot says how far (out)
        case 'suck': {
          move = true;
          const k = Math.min(1, it.t / (0.16 + Math.min(0.24, it.mm * 0.016))); // a long one takes longer
          this.toLocal(it.target, _w);
          it.out = Math.min(1, it.out + dt * 9);
          it.lay = it.lay0 * (1 - Math.min(1, k * 2.5));
          it.p.lerpVectors(it.from, _w, k * k);
          _n.subVectors(_w, it.from).normalize();
          it.n.lerpVectors(it.up0, _n, Math.min(1, k * 1.6)).normalize();
          this.turn(it, it.side);
          if (k >= 1) it.gone = true;
          break;
        }
        case 'fade':
          move = true;
          it.grow = Math.max(0, it.grow - dt * it.rate);
          if (it.grow <= 0) it.gone = true;
          break;
        case 'plug':
          if (it.grow < 1) { it.grow = Math.min(1, it.grow + dt * 1.8); move = true; }
          // a stuck one that was tugged: it stands out a little and slowly sinks back
          if (it.up > 0 || it.pull) { it.up = it.pull ? Math.min(it.pull, it.up + dt * 6) : Math.max(0, it.up - dt * 0.5); it.pull = 0; move = true; }
          break;
        case 'stuck': move = true; break;
        default: break;
      }
      if (it.gone) { gone = true; continue; }
      if (move || i !== j) this.write(j, it, round);
      j += 1;
    }
    if (gone) this.items = list.filter((it) => !it.gone);
    this.dirty = gone; // everything after a gap moved up one place
    this.set.flush(j);
  }

  write(i, it, round) {
    // a plug shows only its dark head, a little above the skin
    const g = Math.max(0, it.grow);
    if (it.shift && it.lay) _p.copy(it.p).addScaledVector(it.side, it.shift * it.lay); else _p.copy(it.p);
    if (it.lift) _p.addScaledVector(it.n, it.lift * (1 - it.lay)); // out of the top of a pimple, not out of flat skin
    const plug = it.state === 'plug';
    const len = plug ? Math.max(it.rad * (0.55 + 0.5 * it.seed) * g, it.len * it.up * 0.42) : Math.max(it.rad * 1.2, it.len * it.out) * (it.state === 'fade' ? 0.4 + 0.6 * g : 1);
    this.set.set(i, _p, it.n, it.side, len, it.rad * (plug ? 0.92 : 1) * Math.sqrt(g), plug ? it.curl * it.up * 0.3 : it.curl * it.out, it.lay, it.seed, plug ? it.dark + 1 - Math.min(1, it.up * 1.6) : it.dark, it.pale, round * it.anchor.restToWorld * (it.flat || 1), it.tone);
  }

  clear(owner) {
    this.items = owner ? this.items.filter((it) => it.owner !== owner) : [];
    this.dirty = true;
    if (!this.items.length) this.set.flush(0);
  }

  dispose() {
    this.items = [];
    this.set.dispose();
  }
}
