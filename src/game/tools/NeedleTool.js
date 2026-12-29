// Needle and thread for the big hole a giant pimple or a cyst leaves. Press the hole: it is cleaned out, then every
// press puts in one stitch, and holding on goes from one to the next. Each stitch pulls the hole a little more closed,
// until only a neat line is left, which fades with its thread.
// It works like the other tools: down(), move(), up(), update(dt).
// Fictional and cosmetic: a game interaction, not instructions.

import * as THREE from 'three';
import { haptic } from '../treatment/sfx.js';
import { castOnto } from '../treatment/Surface.js';

const SEWN = new Set(['giantPimple', 'bigCyst']);
const CLEAN = 0.45; // seconds it takes to clean the hole out
const STITCH = 0.62; // seconds a stitch takes
const THROUGH = 0.62; // the part of it in which the needle goes through; then the thread pulls tight
const STAYS = 5; // seconds the thread stays, and the line a while longer
const NEEDLE = 0.0062; // how large the needle is when it isn't sewing
const THREAD = '#3d5a80';

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const _x = new THREE.Vector3();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

const ease = (k) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };
/** A hole that can be sewn: the big ones only. */
export const canSew = (b) => !!b?.open && SEWN.has(b.typeId);
/** How many stitches it takes: bigger ones need more. */
export const stitchesFor = (b) => Math.max(3, Math.min(6, Math.round((b.typeId === 'bigCyst' ? 5 : 4) * Math.max(0.8, Math.min(1.5, b.size || 1)))));

/** The way a hole's line runs over the face, in the space the skin shader works in: slanted a little, never the same twice. */
export const seamAxis = (seed, out = new THREE.Vector3()) => {
  const a = Math.sin(seed * 71.3) * 0.5;
  return out.set(Math.cos(a), Math.sin(a), 0);
};

/* ------------------------------------------------------------------ the thread and the line in the skin */

/** The stitches on one hole. They stick to the skin and move with it. */
export class Seam {
  constructor(ctx, b) {
    this.b = b;
    this.n = stitchesFor(b);
    this.sewn = 0; // 0..n, with the part of the stitch being made
    this.age = -1; // seconds since it was closed
    const k = b.typeId === 'bigCyst' ? 0.8 : 1; // a cut is smaller than a crater
    this.R = b.r * 0.54 * k; // from the middle of the hole to the end of the line
    this.w = b.r * 0.52 * k; // half of a stitch while the hole is wide open
    const g = (this.group = new THREE.Group());
    g.name = 'Seam';
    this.place();
    // how high the skin lies along the line, so that it follows a round forehead or chin
    const up = b.normal;
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
    const far = b.r * 3;
    const high = (s) => {
      const from = _p.copy(b.pos).addScaledVector(x, s).addScaledVector(up, far);
      const hit = castOnto(ctx.faceMesh, from, _d.copy(up).negate(), far * 2);
      const h = hit ? far - hit.distance : 0;
      return Math.abs(h) < b.r * 0.5 ? h : 0;
    };
    this.spots = Array.from({ length: this.n }, (_, i) => { const s = this.R * (-0.86 + (1.72 * i) / (this.n - 1)); return { s, h: high(s) }; });
    this.thread = new THREE.MeshPhysicalMaterial({ color: THREAD, roughness: 0.45, clearcoat: 0.4, transparent: true });
    this.dots = new THREE.MeshStandardMaterial({ color: '#b0685c', roughness: 0.6, transparent: true, opacity: 0.8 });
    this.mark = new THREE.MeshStandardMaterial({ color: '#a5574e', roughness: 0.5, transparent: true, opacity: 0, depthWrite: false });
    const t = b.r * 0.036;
    // one stitch: over the line from side to side, both ends in the skin
    const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -t, -1), new THREE.Vector3(0, t * 5, 0), new THREE.Vector3(0, -t, 1));
    this.arcs = this.spots.map(({ s, h }) => {
      const one = new THREE.Group();
      one.position.set(s, h, 0);
      const line = new THREE.Mesh(new THREE.TubeGeometry(arc, 12, 1, 7), this.thread);
      // the tube is made one unit thick, then its rings are brought down to the thread's size: so a short stitch isn't a thinner one
      const at = line.geometry.attributes.position;
      const p = new THREE.Vector3();
      for (let i = 0; i <= 12; i++) {
        arc.getPointAt(i / 12, p);
        for (let j = 0; j <= 7; j++) { const k = i * 8 + j; at.setXYZ(k, p.x + (at.getX(k) - p.x) * t, p.y + (at.getY(k) - p.y) * t, p.z + (at.getZ(k) - p.z) * t); }
      }
      line.geometry.computeBoundingSphere();
      const ends = [-1, 1].map((k) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(t * 1.15, 10, 6), this.dots);
        m.scale.y = 0.35;
        m.userData.k = k;
        return m;
      });
      one.add(line, ...ends);
      one.userData = { line, ends };
      one.visible = false;
      g.add(one);
      return one;
    });
    const pts = [{ s: -this.R, h: high(-this.R) }, ...this.spots, { s: this.R, h: high(this.R) }].map(({ s, h }) => new THREE.Vector3(s, h, 0));
    this.line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, t * 0.6, 6), this.mark);
    this.line.scale.y = 0.6;
    g.add(this.line);
    g.traverse((o) => { o.frustumCulled = false; });
    ctx.group.add(g);
  }

  /** On the skin: x along the line, y out of the skin, z across. */
  place() {
    const { b, group: g } = this;
    const x = seamAxis(b.seed, _x).transformDirection(b.anchor.mesh.matrixWorld);
    x.addScaledVector(b.normal, -x.dot(b.normal)).normalize();
    _d.crossVectors(x, b.normal);
    g.quaternion.setFromRotationMatrix(_m.makeBasis(x, b.normal, _d));
    g.position.copy(b.pos);
    g.updateMatrixWorld(true);
  }

  /** Half the width of a stitch right now: it shrinks as the hole closes. */
  get wide() {
    return this.w * (1 - 0.62 * ease(this.sewn / this.n));
  }

  /** False once nothing of it is left. */
  update(dt) {
    const { b } = this;
    this.place();
    if (!b.open && this.age < 0) this.age = 0;
    if (this.age >= 0) this.age += dt;
    const shut = ease(this.sewn / this.n);
    b.sew = Math.max(0.001, shut);
    const w = this.wide;
    this.arcs.forEach((a, i) => {
      const k = Math.min(1, this.sewn - i);
      a.visible = k > 0;
      if (!a.visible) return;
      a.userData.line.scale.z = w;
      for (const m of a.userData.ends) m.position.z = m.userData.k * w;
    });
    const old = Math.max(0, this.age - STAYS);
    this.thread.opacity = 1 - ease(old / 2.5);
    this.dots.opacity = 0.8 * (1 - ease((old - 0.8) / 3));
    this.mark.opacity = 0.75 * ease((shut - 0.55) / 0.45) * (1 - ease((old - 2) / 6));
    return old < 9;
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => o.geometry?.dispose());
    for (const m of [this.thread, this.dots, this.mark]) m.dispose();
  }
}

/* ------------------------------------------------------------------ what is in the hand */

const BODY = 2.6; // how much of a circle the needle is, in radians

export function makeNeedle() {
  const g = new THREE.Group();
  g.name = 'NeedleTool';
  const metal = new THREE.MeshPhysicalMaterial({ color: '#e6ebf0', metalness: 0.9, roughness: 0.18, clearcoat: 0.6 });
  const grip = new THREE.MeshPhysicalMaterial({ color: '#8fd0b8', roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  // a bent needle as part of a circle one unit wide, its tip where the circle meets the skin
  const turn = new THREE.Group();
  const body = new THREE.TubeGeometry(new (class extends THREE.Curve {
    getPoint(k, out = new THREE.Vector3()) { const a = Math.PI - BODY * k; return out.set(Math.cos(a), Math.sin(a), 0); }
  })(), 36, 0.055, 8);
  const at = body.attributes.position;
  for (let i = 0; i <= 36; i++) {
    const a = Math.PI - (BODY * i) / 36;
    const thin = Math.min(1, 0.06 + (i / 36) * 4.2); // the tip is sharp
    for (let j = 0; j <= 8; j++) { const k = i * 9 + j; const x = Math.cos(a); const y = Math.sin(a); at.setXYZ(k, x + (at.getX(k) - x) * thin, y + (at.getY(k) - y) * thin, at.getZ(k) * thin); }
  }
  turn.add(new THREE.Mesh(body, metal));
  g.add(turn);
  // the holder: two thin jaws on a handle, along +y
  const holder = new THREE.Group();
  for (const s of [-1, 1]) {
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.00055, 0.02, 10), metal);
    jaw.position.set(s * 0.00065, 0.0095, 0);
    jaw.rotation.z = -s * 0.045;
    holder.add(jaw);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0017, 0.016, 16), metal);
  neck.position.y = 0.027;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0028, 0.06, 20), grip);
  handle.position.y = 0.065;
  const end = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 16, 10), grip);
  end.position.y = 0.095;
  holder.add(neck, handle, end);
  g.add(holder);
  g.userData.parts = { turn, holder };
  return g;
}

export class NeedleTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'needle';
    this.t = null;
    this.held = false;
    this.phase = ''; // clean | sew | ''
    this.clock = 0;
    this.at = null; // where the needle is while it sews
    this.tail = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshPhysicalMaterial({ color: THREAD, roughness: 0.45 }));
    this.tail.visible = false;
    this.tail.frustumCulled = false;
  }

  /** The big hole at p, if any. */
  wanted(p) {
    const b = this.ctx.holeAt(p, 1.2);
    return canSew(b) ? b : null;
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    const b = this.phase && this.t?.open ? this.t : this.wanted(ctx.hit.point);
    if (!b) {
      ctx.hint('The needle closes the big hole of a giant pimple or a cyst.', 'needle-bare');
      return false;
    }
    this.held = true;
    if (this.phase && this.t === b) { this.more = true; return true; } // pressed again while it still sews: the next one follows
    this.t = b;
    b.sewer = true;
    if (!b.seam) { this.phase = 'clean'; ctx.sfx.play('tissueTouch', { volume: 0.7, gap: 150 }); } else this.phase = 'sew';
    this.clock = 0;
    this.k = 0;
    this.more = false;
    return true;
  }

  move() {}

  up() {
    this.held = false; // the stitch being made is finished
  }

  release() {
    this.held = false;
    this.more = false;
    const { t } = this;
    if (t?.seam && this.phase === 'sew') t.seam.sewn = Math.round(t.seam.sewn);
    this.stop();
  }

  stop() {
    if (this.t) this.t.sewer = false;
    this.phase = '';
    this.t = null;
    this.at = null;
    this.tail.visible = false;
  }

  update(dt) {
    const { ctx, t: b } = this;
    if (!b || !this.phase) return;
    if (b.gone || !b.open) { this.stop(); return; }
    b.selfHeal = 0; // it doesn't close by itself in the middle of the work
    this.clock += dt;
    const total = b.seam?.n || stitchesFor(b);
    if (this.phase === 'clean') {
      b.residue = Math.max(0, b.residue - dt * 2.6);
      ctx.blood?.wipe(b.pos, b.r * 1.6, dt, 5);
      if (b.paste && !b.paste.fade) b.paste.fade = 4;
      ctx.yard.fade(ctx.yard.items.filter((it) => it.owner === b), 3);
      this.at = _e.copy(b.pos).addScaledVector(b.normal, b.r * 0.4).clone();
      ctx.cueState = { mode: 1, b, progress: 0, arrow: 0, care: true };
      if (this.clock < CLEAN || b.paste) return;
      b.residue = 0;
      b.seam = new Seam(ctx, b);
      this.phase = 'sew';
      this.clock = 0;
      return;
    }
    const seam = b.seam;
    const i = Math.min(total - 1, Math.floor(seam.sewn + 1e-6));
    const was = this.k || 0;
    const k = (this.k = Math.min(1, this.clock / (STITCH / ctx.prepBonus)));
    if (was < 0.08 && k >= 0.08) ctx.sfx.play('skinPrick', { volume: 0.55, rate: 0.95 + 0.05 * i, gap: 60 });
    if (was < THROUGH && k >= THROUGH) { ctx.sfx.play('hairTug', { volume: 0.6, rate: 0.92 + 0.05 * i, gap: 60 }); haptic(8); }
    seam.sewn = i + Math.max(0.001, 0.999 * ease((k - THROUGH) / (1 - THROUGH)));
    const { s, h } = seam.spots[i];
    this.at = _p.set(s, h, 0).applyQuaternion(seam.group.quaternion).add(b.pos).clone();
    ctx.cueState = { mode: 1, b, progress: seam.sewn / total, arrow: 0, care: true };
    if (k < 1) return;
    seam.sewn = i + 1;
    this.clock = 0;
    this.k = 0;
    if (i + 1 >= total) {
      b.healed = 1;
      seam.age = 0;
      ctx.holeClosed(b, 'stitch');
      if (!ctx.customer?.live) ctx.react('happy', 'So neat! You can hardly see it.');
      this.stop();
    } else if (!this.held && !this.more) this.stop();
    else this.more = false;
  }

  /** Across the line while it sews, and level with the skin otherwise. */
  pose(n, up, right, y, z) {
    y.copy(n);
    if (this.t?.seam && this.phase === 'sew') { z.set(-1, 0, 0).applyQuaternion(this.t.seam.group.quaternion); return; }
    z.copy(up).addScaledVector(y, -up.dot(y)).normalize();
  }

  /** The needle turns through the skin like a wheel. The holder has it at its end, lets go, and takes the tip on the other side. */
  ride(g) {
    const { turn, holder } = g.userData.parts;
    const { ctx } = this;
    const sewing = this.phase === 'sew' && this.t?.seam;
    const size = g.scale.x;
    const w = sewing ? (this.t.seam.wide / size) * 1.02 : NEEDLE;
    turn.scale.setScalar(w);
    const k = sewing ? Math.min(1, (this.k || 0) / THROUGH) : 0;
    const a = sewing ? 5.7 * ease(k) : 0.25;
    turn.rotation.z = a;
    const tip = Math.PI + a;
    const end = tip - BODY;
    const point = (x, out) => out.set(Math.cos(x) * w, Math.max(0.001, Math.sin(x) * w), 0);
    const swap = ease((a - 2.0) / 1.5);
    point(end + 0.35, _p).lerp(point(tip - 0.35, _d), swap);
    _p.y += Math.sin(swap * Math.PI) * w * 0.9;
    holder.position.copy(_p);
    // its handle comes up out of the skin toward the lower right of the screen, whichever way the needle turns
    ctx.camera.matrixWorld.extractBasis(_x, _d, _e);
    _x.multiplyScalar(0.62).addScaledVector(_d, -0.6).addScaledVector(_e, 0.55).normalize().applyQuaternion(_q.copy(g.quaternion).invert());
    holder.quaternion.setFromUnitVectors(UP, _x);
    g.updateMatrixWorld(true);
    // the thread from the last stitch to the needle's end
    this.tail.visible = !!sewing && k < 1 && g.visible;
    if (!this.tail.visible) return;
    if (!this.tail.parent) ctx.group.add(this.tail);
    const { seam } = this.t;
    const i = Math.min(seam.n - 1, Math.floor(seam.sewn + 1e-6));
    const from = i ? seam.spots[i - 1] : { s: seam.spots[0].s - seam.R * 0.25, h: seam.spots[0].h };
    _d.set(from.s, from.h, -seam.wide).applyQuaternion(seam.group.quaternion).add(this.t.pos);
    _e.set(Math.cos(end) * w, Math.sin(end) * w, 0).applyMatrix4(g.matrixWorld);
    _x.subVectors(_e, _d);
    const long = Math.max(1e-6, _x.length());
    this.tail.position.copy(_d).addScaledVector(_x, 0.5);
    this.tail.quaternion.setFromUnitVectors(UP, _x.divideScalar(long));
    this.tail.scale.set(this.t.r * 0.036, long, this.t.r * 0.036);
  }

  dispose() {
    this.tail.removeFromParent();
    this.tail.geometry.dispose();
    this.tail.material.dispose();
  }
}
