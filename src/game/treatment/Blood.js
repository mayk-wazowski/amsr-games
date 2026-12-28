// Blood: after some pops a glossy bead wells up in the hole, and a bigger one spills over and runs a
// little way down the skin. It slows, darkens as it dries, and comes off with the tissue, the cleanser
// or the serum. Only spots that would bleed do (see bleedAmount), and Settings can switch it off.
//
// Everything is drawn in the face mesh's own space (ctx.skin), so it moves with the head. The path of a
// run is glued to the skin with anchors, so it also follows the face when it smiles or flinches.

import * as THREE from 'three';
import { underLamp } from './UVLight.js';
import { castOnto, SurfaceAnchor } from './Surface.js';
import { settingsStore } from '../../app/settings.js';

const RINGS = 34;
const ACROSS = 8; // points over the half-round of the run
const STEP = 0.0011; // metres between two path points at head height 0.24
const MAX_POINTS = 26;

const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const _w = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/** How much a spot bleeds when it goes, 0 for most small ones. Slips and too much force make it more. */
export function bleedAmount(b, rnd = Math.random) {
  if (settingsStore.getState().blood === false) return 0;
  const rough = Math.min(0.35, b.mistakes * 0.18);
  switch (b.typeId) {
    case 'giantPimple': return 1;
    case 'bigCyst': return 0.85 + rough;
    case 'deepBump': return 0.7 + rnd() * 0.2 + rough;
    case 'juicyPimple': return rough || rnd() < 0.5 ? 0.3 + rnd() * 0.35 + rough : 0;
    case 'ingrownHair': return rough || rnd() < 0.6 ? 0.2 + rnd() * 0.15 + rough : 0;
    case 'whitehead': return rough || rnd() < 0.25 ? 0.18 + rnd() * 0.2 + rough : 0;
    default: return 0; // pores, milia and patches never do
  }
}

let _mat = null;
let _bead = null;
export function bloodMaterial() {
  return underLamp(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.85,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), 'vec3(0.012, 0.0, 0.01)');
}
/** A flat round drop: thin and redder at the edge, dark in the middle where it is deep. */
export function beadGeometry() {
  const g = new THREE.SphereGeometry(1, 60, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const edge = 1 + (1 - Math.max(0, y)) * (0.07 * Math.sin(a * 2 + 0.6) + 0.06 * Math.sin(a * 3 + 2) + 0.012 * Math.sin(a * 5 + 1));
    p.setXYZ(i, x * edge, Math.max(0, y) ** 1.25 * Math.sign(y || 1) - (y < 0 ? 0.12 : 0), z * edge); // flatter on top than a ball
  }
  g.computeVertexNormals();
  paint(g);
  return g;
}
function paint(g) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) shade(c, i, Math.max(0, p.getY(i)), 0);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}
/** deep 0..1: thickness of the blood here. dry 0..1. */
function shade(c, i, deep, dry) {
  const k = 1.08 - 0.66 * deep;
  c[i * 3] = (0.5 * k * k + 0.03) * (1 - 0.62 * dry);
  c[i * 3 + 1] = 0.006 * k * (1 - 0.3 * dry);
  c[i * 3 + 2] = 0.008 * k * (1 - 0.4 * dry);
}

const easeOut = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One bleeding spot. */
class Bleed {
  constructor(sys, b, amount) {
    this.sys = sys;
    this.b = b;
    this.amount = Math.min(1, amount);
    this.t = -0.12;
    this.left = 1; // 1..0 as it is wiped away
    this.fade = 0;
    this.seed = Math.random() * 100;
    // sizes are in the face mesh's own units
    const { anchor } = b;
    this.unit = 1 / anchor.restToWorld;
    const small = b.typeId === 'bigCyst' ? 0.27 : b.typeId === 'giantPimple' ? 0.36 : b.typeId === 'deepBump' ? 0.46 : 0.56; // about as wide as the hole it wells up in
    this.flat = small < 0.4; // in a wide hole it is a pool, not a marble
    this.r = (this.flat ? 1.12 : 1) * b.r * small * (0.75 + 0.4 * this.amount) * this.unit;
    _bead ||= beadGeometry();
    this.bead = new THREE.Mesh(_bead, sys.mat);
    this.bead.frustumCulled = false;
    this.bead.renderOrder = 1;
    this.bead.visible = false;
    sys.group.add(this.bead);
    this.runs = [];
    if (this.amount > 0.4) this.runs.push(new Run(this, 0));
    if (b.typeId === 'giantPimple') this.runs.push(new Run(this, 1));
  }

  update(dt, frame) {
    const { b } = this;
    this.t += dt;
    if (this.fade) this.left = Math.max(0, this.left - dt * this.fade);
    if (this.left <= 0) return false;
    // the bead wells up, holds, then sinks a little once some of it has run out
    const grow = easeOut(this.t / (0.8 + 0.5 * this.amount));
    const spilt = this.runs.length ? smooth(0.9, 3.2, this.t) * 0.22 : 0;
    const k = Math.max(0, grow - spilt) * Math.sqrt(this.left);
    this.bead.visible = k > 0.02;
    if (this.bead.visible) {
      b.anchor.computeLocal(_p, _n);
      _n.multiplyScalar(b.anchor.sign);
      const wob = 1 + 0.05 * Math.sin(this.t * 11) * Math.exp(-Math.max(0, this.t) * 2.2);
      this.bead.position.copy(_p).addScaledVector(_n, -this.r * (this.flat ? 0.02 : 0.1));
      this.bead.quaternion.setFromUnitVectors(_up, _n).multiply(_quat.setFromAxisAngle(_up, this.seed));
      this.bead.scale.set(this.r * k * wob, this.r * (this.flat ? 0.15 : 0.26 + 0.12 * this.amount) * k / wob, this.r * k * wob);
    }
    for (const r of this.runs) r.update(dt, frame);
    return true;
  }

  dispose() {
    this.bead.removeFromParent();
    this.runs.forEach((r) => r.dispose());
  }
}

/** Blood that spilled over the edge and runs down. */
class Run {
  constructor(bleed, i) {
    this.bleed = bleed;
    this.i = i;
    const { b, sys, amount } = bleed;
    this.start = 0.75 + i * 0.9 + Math.random() * 0.2;
    this.len = 0;
    this.max = STEP * sys.ctx.scale * Math.min(MAX_POINTS - 1, (i ? 0.6 : 1) * (4 + 13 * amount * (0.7 + Math.random() * 0.6)));
    this.w = Math.min(0.00078 * sys.ctx.scale, b.r * 0.2) * (0.6 + 0.5 * amount) * (i ? 0.75 : 1);
    this.speed = (0.0085 + 0.004 * amount) * sys.ctx.scale;
    this.path = []; // anchors on the skin
    this.side = i ? (Math.random() < 0.5 ? 1 : -1) : 0;
    this.wiped = new Float32Array(MAX_POINTS).fill(1);
    this.dry = 0;
    this.pts = [];
    const n = RINGS * ACROSS;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('color', this.col);
    const idx = [];
    for (let r = 0; r < RINGS - 1; r++) for (let a = 0; a < ACROSS - 1; a++) {
      const k = r * ACROSS + a;
      idx.push(k, k + ACROSS, k + 1, k + 1, k + ACROSS, k + ACROSS + 1);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, sys.runMat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
    sys.group.add(this.mesh);
  }

  /** The next point on the skin, one step further down. False when the run can't go on (an edge, the lips). */
  extend() {
    const { b, sys } = this.bleed;
    const { ctx } = sys;
    const s = ctx.scale;
    if (this.path.length >= MAX_POINTS) return false;
    if (!this.path.length) {
      _p.copy(b.pos);
      _n.copy(b.normal);
    } else this.path[this.path.length - 1].world(_p, _n);
    // straight down along the skin, wandering a little like a real drop does
    _d.set(0, -1, 0).addScaledVector(_n, _n.y).normalize();
    _s.crossVectors(_n, _d);
    const k = this.path.length;
    const wander = Math.sin(k * 0.42 + this.bleed.seed) * 0.3 + this.side * Math.max(0, 0.9 - k * 0.12);
    _d.addScaledVector(_s, wander).normalize();
    const first = !k;
    _q.copy(_p).addScaledVector(_d, first ? 0 : STEP * s).addScaledVector(_n, 0.012 * s);
    const hit = castOnto(ctx.faceMesh, _q, _w.copy(_n).negate(), 0.024 * s);
    if (!hit?.face || (hit.wn && hit.wn.dot(_n) < 0.5)) return false;
    if (hit.wn.y < -0.72) return false; // under the jaw it would drip off
    if ((ctx.sensitive || []).some((z) => (z.id === 'lips' || z.id === 'eye') && z.pos.distanceTo(hit.point) < z.r * 0.85)) return false;
    this.path.push(new SurfaceAnchor(ctx.faceMesh, hit));
    return true;
  }

  update(dt, frame) {
    const { bleed } = this;
    const { ctx } = bleed.sys;
    const t = bleed.t - this.start;
    if (t < 0) return;
    const step = STEP * ctx.scale;
    const running = this.len < this.max && !this.stopped;
    if (running) {
      // fast at first, then it thickens and creeps to a stop
      const v = this.speed * (1.15 - this.len / this.max) * (0.75 + 0.5 * Math.sin(bleed.t * 2.3 + bleed.seed) ** 2);
      this.len = Math.min(this.max, this.len + v * dt);
      while ((this.path.length - 1) * step < this.len) if (!this.extend()) { this.stopped = true; this.len = Math.max(0, (this.path.length - 1) * step); break; }
    } else this.dry = Math.min(1, this.dry + dt / 26);
    if (this.path.length < 2) return;
    this.mesh.visible = true;
    // a settled run only needs a fresh shape now and then
    if (running || bleed.fade || this.dirty || (frame + this.i * 3 + (bleed.seed | 0)) % 8 === 0) this.shape();
    this.dirty = false;
  }

  shape() {
    const { bleed } = this;
    const { unit, left } = bleed;
    const step = STEP * bleed.sys.ctx.scale;
    const n = this.path.length;
    for (let i = 0; i < n; i++) {
      const o = (this.pts[i] ||= { p: new THREE.Vector3(), n: new THREE.Vector3() });
      this.path[i].computeLocal(o.p, o.n);
      o.n.multiplyScalar(this.path[i].sign);
    }
    const at = (s, p, nn) => {
      const f = Math.max(0, Math.min(n - 1.0001, s / step));
      const i = Math.floor(f);
      const k = f - i;
      const a = this.pts[i];
      const b = this.pts[Math.min(n - 1, i + 1)];
      const a0 = this.pts[Math.max(0, i - 1)];
      const b1 = this.pts[Math.min(n - 1, i + 2)];
      // a smooth curve through the points, so the run has no corners
      const k2 = k * k, k3 = k2 * k;
      const c0 = -0.5 * k3 + k2 - 0.5 * k, c1 = 1.5 * k3 - 2.5 * k2 + 1, c2 = -1.5 * k3 + 2 * k2 + 0.5 * k, c3 = 0.5 * k3 - 0.5 * k2;
      p.set(0, 0, 0).addScaledVector(a0.p, c0).addScaledVector(a.p, c1).addScaledVector(b.p, c2).addScaledVector(b1.p, c3);
      nn.lerpVectors(a.n, b.n, k * k * (3 - 2 * k)).normalize();
      return Math.min(this.wiped[i], this.wiped[Math.min(MAX_POINTS - 1, i + 1)]);
    };
    const head = Math.min(1, this.len / (step * 3));
    for (let r = 0; r < RINGS; r++) {
      // rings sit closer together near the drop at the end
      const u = 1 - (1 - r / (RINGS - 1)) ** 1.6;
      const s = u * this.len;
      const keep = at(s, _p, _n);
      at(Math.min(this.len, s + step * 0.6), _q, _w);
      _t.copy(_q);
      at(Math.max(0, s - step * 0.6), _q, _w);
      _t.sub(_q).normalize();
      _s.crossVectors(_t, _n).normalize();
      const fromTip = (this.len - s) / (this.w * 1.7);
      const round = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - fromTip) ** 2)); // the round nose of the drop
      const wob = 1 + 0.14 * Math.sin(s / step * 0.9 + bleed.seed) + 0.07 * Math.sin(s / step * 2.1 + bleed.seed * 2);
      const drop = 1 + 0.75 * head * Math.exp(-(((this.len - s) / (this.w * 1.9) - 0.75) ** 2));
      const thin = (0.55 + 0.35 * (1 - u) ** 2) * wob + (1 - smooth(0, step * 2.2, s)) * 0.5;
      const w = this.w * unit * round * (thin + drop - 1) * keep * Math.sqrt(left);
      const h = w * (0.42 + 0.3 * (drop - 1)) * (1 - 0.35 * this.dry);
      for (let a = 0; a < ACROSS; a++) {
        const ang = (a / (ACROSS - 1)) * Math.PI;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        const i = r * ACROSS + a;
        this.pos.setXYZ(i,
          _p.x + _s.x * cs * w + _n.x * (sn * h - h * 0.12),
          _p.y + _s.y * cs * w + _n.y * (sn * h - h * 0.12),
          _p.z + _s.z * cs * w + _n.z * (sn * h - h * 0.12));
        _q.copy(_s).multiplyScalar(cs * 0.55).addScaledVector(_n, 0.25 + sn).addScaledVector(_t, fromTip < 1 ? (1 - fromTip) * 0.9 : 0).normalize();
        this.nor.setXYZ(i, _q.x, _q.y, _q.z);
        shade(this.col.array, i, sn * Math.min(1, 0.45 + 0.4 * drop), this.dry * (0.6 + 0.4 * (1 - sn)));
      }
    }
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
    this.col.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

export class BloodSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'Blood';
    ctx.skin.add(this.group);
    this.mat = _mat || (_mat = bloodMaterial());
    this.runMat = this.mat;
    this.list = [];
    this.frame = 0;
  }

  /** A spot just popped. Returns how much it bleeds. */
  pop(b) {
    const amount = bleedAmount(b);
    if (amount <= 0) return 0;
    this.list.push(new Bleed(this, b, amount));
    return amount;
  }

  update(dt) {
    if (!this.list.length) return;
    if (settingsStore.getState().blood === false) this.fadeAll(2.5);
    this.frame += 1;
    let gone = false;
    for (const x of this.list) {
      if (!x.fade && (x.b.gone || x.b.healed > 0.25 || (x.b.selfHeal && x.b.residue < 0.4))) x.fade = 1.6;
      if (x.update(dt, this.frame)) continue;
      x.dispose();
      x.dead = true;
      gone = true;
    }
    if (gone) this.list = this.list.filter((x) => !x.dead);
  }

  /** Something wipes over the skin at p (world). Returns how much blood it took, 0..1. */
  wipe(p, radius, dt, rate = 5) {
    let took = 0;
    for (const x of this.list) {
      if (x.t < 0.2) continue;
      if (x.b.pos.distanceTo(p) < radius + x.b.r * 0.4 && x.left > 0) {
        const d = Math.min(x.left, dt * rate * 0.5);
        // the bead comes off by itself; the runs go where the tissue passes
        if (x.runs.every((r) => r.wipedOut)) x.left -= d;
        else x.beadWipe = (x.beadWipe || 0) + d;
        took += d * x.amount;
      }
      for (const r of x.runs) {
        let any = 0;
        for (let i = 0; i < r.path.length; i++) {
          if (r.wiped[i] <= 0) continue;
          r.path[i].world(_p, _n);
          if (_p.distanceTo(p) < radius) {
            const d = Math.min(r.wiped[i], dt * rate);
            r.wiped[i] -= d;
            took += d * 0.12;
            r.dirty = true;
          }
          any += r.wiped[i];
        }
        r.stopped = r.stopped || r.dirty;
        if (r.path.length && any < 0.4) r.wipedOut = true;
      }
      if (x.beadWipe > 0.6 && !x.fade) x.fade = 1.2;
    }
    return took;
  }

  /** Is there blood under p? */
  near(p, radius) {
    return this.list.some((x) => x.left > 0.05 && (x.b.pos.distanceTo(p) < radius + x.b.r
      || x.runs.some((r) => r.path.some((a, i) => r.wiped[i] > 0.1 && a.world(_p, _n).distanceTo(p) < radius))));
  }

  /** Every trace fades (a full wash, or the switch turned off). */
  fadeAll(rate = 1.4) {
    for (const x of this.list) x.fade ||= rate;
  }

  clear() {
    this.list.forEach((x) => x.dispose());
    this.list = [];
  }

  dispose() {
    this.clear();
    this.group.removeFromParent();
  }
}
