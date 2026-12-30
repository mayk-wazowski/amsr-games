// A giant pimple doesn't just pop: while it is squeezed a thick rope of paste comes out, bends over and
// coils up into a pile on the skin below. What has landed stays where it is, new paste goes on top.
//
// The rope is one tube in the spot's own frame (y away from the skin, x across, z down the face), so
// only its shape is worked out while it grows, and a finished pile costs nothing.

import * as THREE from 'three';
import { underLamp } from './UVLight.js';

const RINGS = 190;
const AROUND = 13;
const COS = Float32Array.from({ length: AROUND }, (_, a) => Math.cos((a / AROUND) * Math.PI * 2));
const SIN = Float32Array.from({ length: AROUND }, (_, a) => Math.sin((a / AROUND) * Math.PI * 2));
const FINE = 3; // steps of the lumps per rope thickness
const KEPT = 6; // numbers kept for each: height, its slope around, its slope along, and the color
const TURNS = 4.6;

const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _t = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _x = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

export function pasteMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: '#e2c68c', roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 0.45, vertexColors: true });
  // light goes a little way into it: its rim is soft and warm, where plain gloss would draw a dark line around it
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nfloat pasteRim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - 0.85 * pasteRim;\n#endif')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(0.5, 0.36, 0.22) * pasteRim;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'paste-v2';
  return underLamp(m, 'vec3(1.5, 0.42, 0.03) * (0.12 + ppL)');
}
let _mat = null;

export class Paste {
  constructor(ctx, b) {
    this.ctx = ctx;
    this.b = b;
    this.rings = b.boss ? 340 : RINGS; // a boss's rope is much longer
    this.len = 0;
    this.want = 0;
    this.scale = 1;
    this.seed = Math.random() * 50;
    this.r = Math.min(b.r * 0.19, (b.boss ? 0.0038 : 0.0023) * ctx.scale) / b.anchor.restToWorld;
    this.hole = (b.r * 0.35) / b.anchor.restToWorld;
    this.turn = Math.random() < 0.5 ? 1 : -1;
    // no two piles fall the same: round coils, long folds that cross each other, or something between
    this.flat = Math.random() < 0.3 ? 0.92 : 0.42 + Math.random() * 0.34; // how round each loop is
    this.lean = this.flat > 0.9 ? 0 : (0.45 + Math.random() * 0.65) * (Math.random() < 0.5 ? 1 : -1); // how far the next loop is turned
    this.from = this.flat > 0.9 ? 0 : (Math.random() - 0.5) * 2.4;
    this.far = (b.r * 0.95) / b.anchor.restToWorld + this.r * 2.6; // middle of the pile, below the hole
    this.arc = this.far * 1.55;
    // straight down, or to a side when an eye or the lips are there
    const scale = b.anchor.restToWorld;
    this.angle = 0;
    for (const a of [0, 0.7, -0.7, 1.3, -1.3, 1.9, -1.9, Math.PI]) {
      _x.set(1, 0, 0).addScaledVector(b.normal, -b.normal.x).normalize();
      _z.set(0, -1, 0).addScaledVector(b.normal, b.normal.y).normalize();
      _p.copy(b.pos).addScaledVector(_z, Math.cos(a) * this.far * scale).addScaledVector(_x, Math.sin(a) * this.far * scale);
      this.angle = a;
      if (!(ctx.sensitive || []).some((z) => z.id !== 'nostril' && Math.hypot(z.pos.x - _p.x, z.pos.y - _p.y) < z.r * 0.85 + this.r * 3 * scale)) break;
    }
    // the coil: how far along the rope each step of the pile is
    this.coil = [];
    let s = 0;
    this.pile(0, _p);
    for (let i = 0; i <= 400; i++) {
      const th = (i / 400) * TURNS * Math.PI * 2;
      this.pile(th, _q);
      s += _q.distanceTo(_p);
      _p.copy(_q);
      this.coil.push(s);
    }
    this.max = this.arc + s;
    this.look = this.lumps();
    this.top = 0; // how high over the skin it comes out (a cyst stands out a lot)
    this.loose = 0; // 0..1 once a cyst is empty: the end slides out of the opening onto the pile
    const g = new THREE.BufferGeometry();
    const n = this.rings * AROUND;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('color', this.col);
    const idx = [];
    for (let r = 0; r < this.rings - 1; r++) for (let a = 0; a < AROUND; a++) {
      const k = r * AROUND + a;
      const k2 = r * AROUND + ((a + 1) % AROUND);
      idx.push(k, k + AROUND, k2, k2, k + AROUND, k2 + AROUND);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, (_mat ||= pasteMaterial()));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.name = 'Paste';
    ctx.skin.add(this.mesh);
  }

  /** Where the pile's rope lies at angle th. */
  pile(th, out) {
    const t = th / (Math.PI * 2);
    const R = this.r;
    const wide = R * (2.5 - 0.36 * t) * (1 + 0.12 * Math.sin(th * 2.3 + this.seed) + 0.1 * Math.sin(th * 0.83 + this.seed * 2.1) + 0.05 * Math.sin(th * 5.1 + this.seed * 0.7));
    const w = th * this.turn - Math.PI / 2;
    const long = Math.cos(w) * wide * (1.28 - 0.28 * this.flat);
    const thin = Math.sin(w) * wide * this.flat;
    const a = this.from + this.lean * th * 0.55;
    const c = Math.cos(a);
    const d = Math.sin(a);
    return out.set(
      long * c - thin * d + R * 0.35 * Math.sin(t * 3 + this.seed),
      R * (0.75 + 1.28 * t) + R * 0.2 * Math.sin(th * 1.7 + this.seed) + R * 0.1 * Math.sin(th * 3.9 + this.seed * 1.7),
      this.far + long * d + thin * c + R * 0.22 * t,
    );
  }

  /** How thick the rope is at s, on the side ang: soft lumps, pinched places, and fine ridges from being pressed through the hole. */
  bump(s, ang) {
    const k = s / this.r;
    const q = this.seed;
    const twist = ang + k * 0.13;
    return 1 + 0.11 * Math.sin(k * 0.8 + q) + 0.08 * Math.sin(k * 2.1 + q * 3) - 0.13 * Math.max(0, Math.sin(k * 0.47 + q * 1.3)) ** 6
      + 0.075 * Math.sin(twist * 2 + k * 0.6 + q) + 0.05 * Math.sin(twist * 3 - k * 1.3 + q * 2) + 0.035 * Math.sin(twist * 5 + q * 5) * (0.5 + 0.5 * Math.sin(k * 0.9))
      + 0.03 * Math.sin(k * 5.3 + 2 * Math.sin(ang + q)) * Math.sin(ang * 2 + k * 1.9);
  }

  /** The lumps and colors along the whole rope, worked out once: while it grows they are only looked up. */
  lumps() {
    const { r, seed } = this;
    const rows = Math.ceil((this.max / r) * FINE) + 3;
    const out = new Float32Array(rows * AROUND * KEPT);
    for (let i = 0; i < rows; i++) {
      const k = i / FINE;
      const shade = 0.9 + 0.12 * Math.sin(k * 0.55 + seed * 2);
      const patch = Math.max(0, Math.sin(k * 0.19 + seed * 2.7)) ** 3 * 0.7;
      const drift = k * 0.21 + seed * 4 + 1.4 * Math.sin(k * 0.33 + seed);
      for (let a = 0; a < AROUND; a++) {
        const ang = (a / AROUND) * Math.PI * 2;
        const j = (i * AROUND + a) * KEPT;
        const h = this.bump(k * r, ang);
        const honey = patch + 0.3 * (0.5 + 0.5 * Math.sin(ang * 2 + drift)); // pale and honey streaks run along it, as it was layered inside
        out[j] = h;
        out[j + 1] = ((this.bump(k * r, ang + 0.12) - h) / 0.12) * 1.1;
        out[j + 2] = ((this.bump(k * r + r * 0.12, ang) - h) / 0.12) * 1.1;
        out[j + 3] = shade * (1.04 - 0.1 * honey);
        out[j + 4] = shade * (1.03 - 0.24 * honey);
        out[j + 5] = shade * (1.02 - 0.5 * honey);
      }
    }
    return out;
  }

  /** The step of the pile's coil that s is on. */
  step(s) {
    const { coil } = this;
    if (coil[400] < s) return 400;
    let a = 0;
    let b = 400;
    while (a < b) {
      const m = (a + b) >> 1;
      if (coil[m] >= s) b = m;
      else a = m + 1;
    }
    return a;
  }

  /** s: distance from the free end. The laid part first, then the arc back up to the hole. */
  at(s, out) {
    const laid = Math.max(0, this.len - this.arc);
    if (laid > 0 && s <= laid) { // (before anything has landed the free end hangs in the air)
      const i = this.step(s);
      const a = i ? this.coil[i - 1] : 0;
      const f = i ? (s - a) / Math.max(1e-9, this.coil[i] - a) : 0;
      return this.pile(((Math.max(0, i - 1) + f) / 400) * TURNS * Math.PI * 2, out);
    }
    // from the landing point up over the rim into the hole
    const k = (s - laid) / this.arc + (this.len < this.arc ? 1 - this.len / this.arc : 0);
    const i = this.step(laid);
    this.pile((i / 400) * TURNS * Math.PI * 2, _a);
    const u = Math.min(1, k);
    const v = 1 - u;
    const high = this.r * 5.2;
    // a cubic curve: down onto the pile at one end, straight out of the hole at the other
    _b.set(_a.x * 0.7, _a.y + this.r * 3.4, _a.z * 0.86);
    out.set(0, 0, 0)
      .addScaledVector(_a, v * v * v)
      .addScaledVector(_b, 3 * v * v * u);
    out.y += 3 * v * u * u * (high + this.top * 0.9) + u * u * u * (this.top - this.r * 1.2);
    out.z += 3 * v * u * u * this.hole * 0.25;
    return out;
  }

  /** progress 0..1 of the squeeze; after the pop the rest follows by itself. */
  update(dt) {
    const { b } = this;
    const c = b.cyst;
    const over = c ? c.step === 'sac' : b.done;
    if (c) {
      const top = over ? this.top : (b.r * c.high) / b.anchor.restToWorld;
      if (over && this.loose < 1 && this.len >= this.want) { this.loose = Math.min(1, this.loose + dt * 1.6); this.shape(); }
      if (Math.abs(top - this.top) > this.r * 0.02) { this.top = top; if (this.len) this.shape(); }
    }
    if (b.boss) { // it comes out of the top of the mound, and out of the hole once that is gone
      const top = over ? Math.max(0, this.top - (b.r / b.anchor.restToWorld) * dt * 2.5) : (b.r * b.domeH) / b.anchor.restToWorld;
      if (Math.abs(top - this.top) > this.r * 0.02) { this.top = top; if (this.len) this.shape(); }
    }
    const k = over ? 1 : c ? c.squeezed * 0.8 : Math.max(0, (b.progress - 0.16) / 0.84) * 0.62;
    this.want = Math.max(this.want, k * this.max);
    const speed = this.max * (over ? 0.42 : 0.55);
    const before = this.len;
    if (this.len < this.want) this.len = Math.min(this.want, this.len + speed * dt);
    this.moving = this.len > before;
    if (this.fade) {
      this.scale = Math.max(0, this.scale - dt * this.fade);
      if (this.scale <= 0) return false;
    } else if (b.gone || b.healed > 0.2 || b.selfHeal) this.fade = 1.6;
    this.mesh.visible = this.len > this.r * 0.5;
    if (this.moving) this.shape();
    if (this.mesh.visible) this.frame();
    if (this.moving) {
      this.sound = (this.sound || 0) - dt;
      if (this.sound <= 0) {
        this.sound = 0.34;
        this.ctx.sfx.play('strandLong', { volume: over ? 0.6 : 0.4, rate: 0.78 + Math.random() * 0.16, gap: 200 });
      }
    }
    return true;
  }

  frame() {
    const { anchor } = this.b;
    anchor.computeLocal(_p, _n);
    _n.multiplyScalar(anchor.sign);
    _z.set(0, -1, 0).addScaledVector(_n, _n.y).normalize(); // down the face
    _x.crossVectors(_n, _z).normalize();
    if (this.angle) {
      // (x of this frame points to the picture's left or right depending on the side: take the sign from it)
      const side = _x.x < 0 ? -1 : 1;
      _z.multiplyScalar(Math.cos(this.angle)).addScaledVector(_x, Math.sin(this.angle) * side).normalize();
      _x.crossVectors(_n, _z).normalize();
    }
    _m.makeBasis(_x, _n, _z).setPosition(_p);
    this.mesh.matrix.copy(_m);
    if (this.scale < 1) this.mesh.matrix.scale(_q.setScalar(Math.max(0.001, this.scale)));
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  shape() {
    const { r, look } = this;
    const len = this.len - Math.min(this.len, this.arc) * 0.8 * this.loose;
    const mid = (this.middle ||= new Float32Array(this.rings * 3)); // the line through the rope
    for (let i = 0; i < this.rings; i++) this.at((i / (this.rings - 1)) * len, _p).toArray(mid, i * 3);
    const next = AROUND * KEPT;
    const { array: pos } = this.pos;
    const { array: nor } = this.nor;
    const { array: col } = this.col;
    for (let i = 0; i < this.rings; i++) {
      const s = (i / (this.rings - 1)) * len;
      const m = i * 3;
      _p.fromArray(mid, m);
      const n0 = Math.max(0, i - 1) * 3;
      const n1 = Math.min(this.rings - 1, i + 1) * 3;
      _t.set(mid[n1] - mid[n0], mid[n1 + 1] - mid[n0 + 1], mid[n1 + 2] - mid[n0 + 2]).normalize();
      // a steady frame around the rope
      _a.set(0.31, 0.92, 0.23);
      _x.crossVectors(_t, _a).normalize();
      _z.crossVectors(_x, _t);
      const tip = Math.min(1, s / (r * 1.4));
      const tail = this.loose ? Math.min(1, (len - s) / (r * 1.6)) : 1; // the other end is round too, once it is out
      const w = r * Math.sqrt(1 - (1 - tip) ** 2) * Math.sqrt(1 - (1 - tail) ** 2);
      const row = (s / r) * FINE;
      const r0 = Math.floor(row);
      const f = row - r0;
      const at0 = r0 * AROUND * KEPT;
      for (let a = 0; a < AROUND; a++) {
        const c = COS[a];
        const d = SIN[a];
        const q = at0 + a * KEPT;
        const j = (i * AROUND + a) * 3;
        const h = (look[q] + (look[q + next] - look[q]) * f) * w;
        const ha = look[q + 1] + (look[q + 1 + next] - look[q + 1]) * f;
        const hs = look[q + 2] + (look[q + 2 + next] - look[q + 2]) * f;
        pos[j] = _p.x + (_x.x * c + _z.x * d) * h;
        pos[j + 1] = _p.y + (_x.y * c + _z.y * d) * h;
        pos[j + 2] = _p.z + (_x.z * c + _z.z * d) * h;
        // the light catches the lumps too
        const cx = c + d * ha;
        const dz = d - c * ha;
        _n.set(_x.x * cx + _z.x * dz - _t.x * hs, _x.y * cx + _z.y * dz - _t.y * hs, _x.z * cx + _z.z * dz - _t.z * hs).normalize();
        if (tip < 1) _n.addScaledVector(_t, -(1 - tip) * 1.2).normalize();
        else if (tail < 1) _n.addScaledVector(_t, (1 - tail) * 1.6).normalize();
        nor[j] = _n.x;
        nor[j + 1] = _n.y;
        nor[j + 2] = _n.z;
        // darker where the coils press together
        const low = 0.72 + 0.28 * Math.min(1, Math.max(0, (_n.y + 0.9) / 1.3));
        col[j] = (look[q + 3] + (look[q + 3 + next] - look[q + 3]) * f) * low;
        col[j + 1] = (look[q + 4] + (look[q + 4 + next] - look[q + 4]) * f) * low;
        col[j + 2] = (look[q + 5] + (look[q + 5 + next] - look[q + 5]) * f) * low * (0.9 + 0.1 * low);
      }
    }
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
    this.col.needsUpdate = true;
  }

  /**
   * The pile as it comes off on a tissue: the same coils a little flattened, lying on their back with the end that
   * hung in the hole folded onto them. { mesh, size }: x and y along the sheet, z out of it, in world metres.
   */
  lift() {
    const { loose } = this;
    this.loose = 1;
    this.shape();
    const { r, far } = this;
    const g = this.mesh.geometry.clone();
    this.loose = loose;
    this.shape();
    const { array: p } = g.attributes.position;
    const { array: n } = g.attributes.normal;
    let wide = 0;
    for (let i = 0; i < p.length; i += 3) {
      const y = p[i + 1];
      p[i + 1] = far - p[i + 2];
      p[i + 2] = Math.max(0, y) * 0.62;
      wide = Math.max(wide, Math.abs(p[i]), Math.abs(p[i + 1]));
      const ny = n[i + 1] * 1.25;
      const nz = -n[i + 2];
      const l = Math.hypot(n[i], ny, nz) || 1;
      n[i] /= l;
      n[i + 1] = nz / l;
      n[i + 2] = ny / l;
    }
    const mesh = new THREE.Mesh(g, _mat);
    mesh.frustumCulled = false;
    const unit = this.b.anchor.restToWorld;
    mesh.scale.setScalar(unit);
    return { mesh, size: Math.max(wide, r) * 2 * unit };
  }

  /** Is it under p (world)? */
  near(p, radius) {
    if (this.fade || this.len < this.r * 3) return false;
    return this.mid(_q).distanceTo(p) < radius + this.r * 4 * this.b.anchor.restToWorld;
  }

  mid(out) {
    return out.set(0, 0, this.len > this.arc ? this.far : 0).applyMatrix4(this.mesh.matrix).applyMatrix4(this.ctx.faceMesh.matrixWorld);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}
