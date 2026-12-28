// The newer tools (CORE): tweezers, cotton swabs, pore strip, clay mask and
// pimple patch. Each works like the original tools: down() takes the press when
// it starts on something the tool can treat, move() gets the drag, up() ends it,
// update(dt) runs every frame. Fictional and cosmetic: a game interaction.

import * as THREE from 'three';
import { ExtractorTool } from './ExtractorTool.js';
import { castOnto, SurfaceAnchor } from '../treatment/Surface.js';
import { Haul } from '../treatment/Haul.js';
import { haptic } from '../treatment/sfx.js';
import { stripTexture, stripDotsTexture, patchTexture, toolTexture, SHEET_TEXTURES } from './MoreToolModels.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _p = new THREE.Vector3();
const _under = new THREE.Vector3();

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function tangentFrame(n, t1, t2) {
  t1.set(0, 1, 0);
  if (Math.abs(n.dot(t1)) > 0.9) t1.set(1, 0, 0);
  t2.crossVectors(n, t1).normalize();
  t1.crossVectors(t2, n).normalize();
}

/** The sheet itself, and the layer on top that shows what it pulled out. Also used by warmup.js. */
export const sheetMaterial = ({ map, opacity = 1, round = false }) => new THREE.MeshStandardMaterial({ map, roughness: 0.8, side: THREE.DoubleSide, transparent: opacity < 1 || round, opacity, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: !round });
export const sheetTopMaterial = (map, side = THREE.DoubleSide) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, side, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });

// a sheet starts with a picture drawn for it alone, until the shared one is there
const dropMap = (mat) => { if (mat.map && !mat.map.userData?.shared) mat.map.dispose(); };
/** Puts the shared picture on a sheet and gives back the one it had. */
export function wear(mat, map) {
  dropMap(mat);
  mat.map = map;
  mat.needsUpdate = true;
}

/**
 * A soft sheet laid onto the skin (pore strip, pimple patch). Every vertex is
 * glued to the face with a SurfaceAnchor, so it follows the head when it moves.
 * peel (0..1) lifts it off from one edge.
 */
export class SkinSheet {
  constructor(ctx, centre, normal, { w, h, sx = 10, sy = 4, round = false, map, map2 = null, opacity = 1 }) {
    this.ctx = ctx;
    const t1 = new THREE.Vector3();
    const t2 = new THREE.Vector3();
    tangentFrame(normal, t1, t2);
    // lay the long side across the screen (left to right as the player sees it)
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(ctx.camera.quaternion);
    const across = camRight.addScaledVector(normal, -camRight.dot(normal)).normalize();
    if (across.lengthSq() > 0.5) { t2.copy(across); t1.crossVectors(t2, normal).normalize().negate(); }
    this.centre = centre.clone();
    this.t1 = t1;
    this.t2 = t2;
    this.w = w;
    this.h = h;
    const geo = new THREE.PlaneGeometry(1, 1, sx, sy);
    const uvs = geo.attributes.uv;
    const pos = geo.attributes.position;
    this.anchors = [];
    this.u = [];
    const s = ctx.scale;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * w;
      const y = pos.getY(i) * h;
      let px = x;
      let py = y;
      if (round) {
        // squash the square grid into a disc
        const u = pos.getX(i) * 2, v = pos.getY(i) * 2;
        px = (u * Math.sqrt(Math.max(0, 1 - (v * v) / 2)) * w) / 2;
        py = (v * Math.sqrt(Math.max(0, 1 - (u * u) / 2)) * h) / 2;
      }
      _v.copy(centre).addScaledVector(t2, px).addScaledVector(t1, py).addScaledVector(normal, 0.03 * s);
      const hit = castOnto(ctx.faceMesh, _v, _n.copy(normal).negate(), 0.08 * s);
      this.anchors.push(hit && hit.face ? new SurfaceAnchor(ctx.faceMesh, hit) : null);
      this.u.push(uvs.getX(i));
    }
    this.round = round;
    this.nx = sx + 1;
    this.ny = sy + 1;
    this.skin = this.anchors.map(() => new THREE.Vector3()); // each corner as it lies on the skin
    if (!round) this.smoothOver(sx + 1, sy + 1, normal);
    this.geo = geo;
    this.mat = sheetMaterial({ map, opacity, round });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'SkinSheet';
    if (map2) {
      this.mat2 = sheetTopMaterial(map2, round ? THREE.DoubleSide : THREE.BackSide); // what a strip pulled out is on its underside
      this.mesh2 = new THREE.Mesh(geo, this.mat2);
      this.mesh2.frustumCulled = false;
      this.mesh2.renderOrder = 4;
      this.mesh.add(this.mesh2);
    }
    this.curl = Math.min(0.035 * s, w * 0.55); // how high the edge comes up: a small patch curls, it doesn't tower
    this.normal = normal.clone();
    this.lift = 0;
    this.peel = 0;
    this.fly = -1;
    this.flyVel = new THREE.Vector3();
    this.flySpin = 0;
    ctx.group.add(this.mesh);
    this.update(0);
  }

  /** Paper bridges small hollows (nostrils, the folds beside the nose) instead of dipping into them. */
  smoothOver(nx, ny, normal) {
    const { faceMesh } = this.ctx;
    const from = this.anchors.map((a) => (a ? a.world(new THREE.Vector3(), new THREE.Vector3()) : null));
    const pts = from.map((p) => (p ? p.clone() : null));
    const near = (i) => {
      const x = i % nx;
      const y = (i - x) / nx;
      return [x ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, y ? i - nx : -1, y < ny - 1 ? i + nx : -1].filter((k) => k >= 0 && pts[k]);
    };
    for (let round = 0; round < 24; round++) for (let i = 0; i < pts.length; i++) {
      const l = near(i);
      if (l.length < 2) continue;
      _v.set(0, 0, 0);
      l.forEach((k) => _v.add(pts[k]));
      _v.divideScalar(l.length);
      if (!pts[i]) { pts[i] = _v.clone(); continue; }
      const up = _n.copy(_v).sub(pts[i]).dot(normal);
      if (up > 0) pts[i].addScaledVector(normal, up * 0.9);
      // slide sideways with the neighbours too, so the edge stays straight
      pts[i].addScaledVector(_n.addScaledVector(normal, -up), 0.15);
    }
    const toLocal = new THREE.Matrix3().setFromMatrix4(faceMesh.matrixWorld).invert();
    this.fix = pts.map((p, i) => {
      if (!p || !from[i]) return null;
      return p.sub(from[i]).applyMatrix3(toLocal);
    });
    this.turn = new THREE.Matrix3();
  }

  /** Where a point of the face sits on the sheet: u and v from 0 to 1, or null when it is not under it. */
  under(p) {
    const u = _v.subVectors(p, this.centre).dot(this.t2) / this.w + 0.5;
    const v = _v.dot(this.t1) / this.h + 0.5;
    return u > 0.02 && u < 0.98 && v > 0.03 && v < 0.97 && Math.abs(_v.dot(this.normal)) < this.w * 0.5 ? { u, v } : null;
  }

  /** Where the peeling has got to, from the left edge (0) to past the right one. */
  get front() {
    return this.peel * 1.12;
  }

  /** A strip rolls back over itself: from the line where it leaves the skin it bends round and shows its underside. */
  roll(d) {
    const s = this.ctx.scale;
    const round = 0.0052 * s;
    const most = 1.1 + 1.35 * smooth(0, 0.4, this.peel) + 0.25 * Math.min(1, d / (0.03 * s));
    const a = Math.min(most, d / round);
    const rest = Math.max(0, d - most * round);
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    this.rolled = { along: -round * sin - cos * rest, up: round * (1 - cos) + sin * rest, sin, cos };
    return this.rolled;
  }

  /** A point of the sheet and which way its underside looks there (world). False while it still lies on the skin. */
  point(u, v, out, under) {
    const nx = this.nx;
    const ny = this.ny;
    const at = (x, y, o) => {
      const fx = Math.max(0, Math.min(nx - 1.001, x * (nx - 1)));
      const fy = Math.max(0, Math.min(ny - 1.001, (1 - y) * (ny - 1)));
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const k = iy * nx + ix;
      const { skin } = this;
      _a.lerpVectors(skin[k], skin[k + 1], fx - ix);
      return o.lerpVectors(skin[k + nx], skin[k + nx + 1], fx - ix).lerp(_a, 1 - (fy - iy));
    };
    const d = (this.front - u) * this.w;
    if (d <= 0) return false;
    at(Math.min(1, this.front), v, out).addScaledVector(this.t2, Math.max(0, this.front - 1) * this.w);
    const r = this.roll(d);
    out.addScaledVector(this.t2, r.along).addScaledVector(this.normal, r.up);
    under.copy(this.t2).multiplyScalar(-r.sin).addScaledVector(this.normal, -r.cos);
    return true;
  }

  get ok() {
    return this.anchors.filter(Boolean).length > this.anchors.length * 0.6;
  }

  update(dt) {
    const s = this.ctx.scale;
    const pos = this.geo.attributes.position;
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    let fallback = null;
    if (this.fix) this.turn.setFromMatrix4(this.ctx.faceMesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      const a = this.anchors[i];
      if (a) { a.world(p, n); fallback = fallback || p.clone(); } else if (fallback) p.copy(fallback);
      if (this.fix?.[i]) p.add(_v.copy(this.fix[i]).applyMatrix3(this.turn));
      // peel from the left edge: lifted height grows with how far the peel has passed this column
      const lifted = this.round ? Math.max(0, this.peel * 1.25 - this.u[i]) : 0;
      const h = (this.round ? 0.0004 : 0.00055) * s + lifted * lifted * this.curl + this.lift * 0.0015 * s;
      // close to the skin it follows the skin; the part that is up moves as one piece
      const free = Math.min(1, lifted * 4);
      _n.copy(n.lengthSq() ? n : this.normal).lerp(this.normal, free).normalize();
      p.addScaledVector(_n, h);
      this.skin[i].copy(p);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    if (!this.round && this.peel > 0) for (let i = 0; i < pos.count; i++) {
      if (this.point(this.u[i], 1 - Math.floor(i / this.nx) / (this.ny - 1), p, n)) pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
    if (this.fly >= 0) {
      this.fly += dt;
      this.flyVel.y -= dt * 0.25 * s;
      this.mesh.position.addScaledVector(this.flyVel, dt);
      this.mat.opacity = Math.max(0, 1 - this.fly / 0.9);
      this.mat.transparent = true;
      if (this.mat2) this.mat2.opacity = this.mat.opacity;
      if (this.fly > 0.95) this.dispose();
    }
  }

  /** Peeled: it drops out of its tool's hands, so the controller moves it until it is gone. */
  flyOff(dir) {
    this.fly = 0;
    this.ctx.loose.push(this);
    this.flyVel.copy(dir);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.removeFromParent();
    this.geo.dispose();
    dropMap(this.mat);
    this.mat.dispose();
    if (this.mat2) dropMap(this.mat2);
    this.mat2?.dispose();
  }
}

/* ------------------------------------------------------------------ tweezers */

const STINGS = ['Ow! That one had roots.', 'Ah! My eyes are watering.', 'Ouch, that tickles and stings!', 'Eek! Got it?', 'Whoa, that was a deep one.'];

export class TweezersTool extends ExtractorTool {
  constructor(ctx) {
    super(ctx);
    this.id = 'tweezers';
    this.noun = 'tweezers';
    this.toolKey = 'tweezers';
    this.cue = { press: 'tweezerGrab', pluck: 'tweezerPluck', slip: 'tweezerSlip' };
  }

  canTreat(b) {
    return b && !b.done && b.def.tools.includes('tweezers');
  }

  /* ---------- hairs: one for each grab. Take one, pull until the skin comes along, and out it goes ---------- */

  down() {
    const { ctx } = this;
    const b = ctx.hover;
    if (b?.cyst && !b.done && b.cyst.step === 'sac') return this.takeSac(b);
    if (!b?.hairs || b.done) return super.down();
    this.release();
    const { width, height } = ctx.size;
    const px = ((ctx.pointer.x + 1) / 2) * width;
    const py = ((1 - ctx.pointer.y) / 2) * height;
    const x = b.hairs.closest(px, py, ctx.pointer.type === 'mouse' ? 46 : 64);
    b.state = 'working';
    b.inspected = true;
    ctx.startWork(b);
    this.held = true;
    ctx.sfx.play('tweezerGrab', { volume: x ? 0.6 : 0.3, rate: 0.95 + Math.random() * 0.12, gap: 60 });
    if (!x) { ctx.hint('Press right on a hair, then drag it away.', 'hair-miss'); this.grab = { b, x: null, px, py, tip: ctx.hit.point.clone(), from: ctx.hit.point.clone() }; return true; }
    const from = b.hairs.point(x, 0.7, new THREE.Vector3());
    this.grab = { b, x, px, py, from, tip: from.clone(), got: false, heard: 0 };
    return true;
  }

  /** The empty sac of a cyst: grab it in the opening and draw it out, not too fast. */
  takeSac(b) {
    const { ctx } = this;
    this.release();
    b.state = 'working';
    b.inspected = true;
    ctx.startWork(b);
    this.held = true;
    const { sac } = b.cyst;
    const from = sac.out > 0.06 ? sac.tip.clone() : b.cyst.top(new THREE.Vector3());
    this.grab = { b, sac, px: ((ctx.pointer.x + 1) / 2) * ctx.size.width, py: ((1 - ctx.pointer.y) / 2) * ctx.size.height, from, tip: from.clone(), got: false, next: 0 };
    ctx.sfx.play('tweezerGrab', { volume: 0.6, gap: 60 });
    ctx.sfx.play('squish', { volume: 0.4, rate: 1.2, gap: 100 });
    return true;
  }

  drawing(dt) {
    const { ctx, grab } = this;
    const { b, sac } = grab;
    if (grab.got) { sac.tip.copy(grab.tip); sac.held = true; return; }
    const before = sac.out;
    const out = b.cyst.pull(grab.tip, dt, ctx.upgrade('tweezers').speed * ctx.prepBonus);
    const going = Math.min(1, ((sac.out - before) / Math.max(dt, 1e-3)) * 2.2);
    ctx.sfx.follow('stretchLoop', Math.max(0.55 * going, 0.5 * sac.stretch), 0.7 + 0.35 * sac.out);
    grab.next -= dt * (0.4 + going);
    if (going > 0.12 && grab.next <= 0) { grab.next = 0.3; ctx.sfx.play('sacSlide', { volume: 0.4 + 0.3 * going, rate: 0.85 + 0.3 * sac.out + Math.random() * 0.08, gap: 120 }); }
    if (!sac.stretch && going < 0.05 && this.ctx.time - (this.toldSlow || -9) > 8 && sac.out < 0.1) { this.toldSlow = ctx.time; ctx.hint('Drag the tweezers away, slowly.', 'sac-pull'); }
    ctx.cueState = { mode: 1, b, progress: sac.out, arrow: 0 };
    if (!out) return;
    grab.got = true;
    b.cyst.free();
    ctx.sfx.unfollow('stretchLoop');
    ctx.sfx.play('sacOut', { volume: 1, gap: 100 });
    haptic(24);
    ctx.fx.burst(b.cyst.top(_w), b.normal, { count: 14, color: 0xf0dfb8, speed: 0.09 * ctx.scale, r: 0.0007 * ctx.scale, spread: 0.9, gravity: -0.6, life: 0.7 });
    ctx.fx.sparkle(b.pos, b.normal, 7, b.r * 1.8);
    ctx.complete(b, b.quality);
  }

  /** While a hair is in hand the tweezers go where the pointer goes, on a plane through the grab. */
  plucking(dt) {
    const { ctx, grab } = this;
    const { x, b } = grab;
    const px = ((ctx.pointer.x + 1) / 2) * ctx.size.width - grab.px;
    const py = ((1 - ctx.pointer.y) / 2) * ctx.size.height - grab.py;
    const w = ctx.worldPerPx(grab.from);
    const far = Math.hypot(px, py) * w;
    _v.set(px * w, -py * w, Math.min(far * 0.45, 0.006 * ctx.scale)).applyQuaternion(ctx.camera.quaternion).add(grab.from);
    grab.tip.lerp(_v, Math.min(1, dt * 30));
    if (grab.sac) { this.drawing(dt); return; }
    if (!x) return;
    b.hairs.tip = grab.tip;
    if (!grab.got) {
      const over = b.hairs.pull(x, grab.tip, Math.hypot(px, py));
      const k = Math.min(1, over);
      ctx.sfx.follow('stretchLoop', k > 0.05 ? 0.12 + 0.4 * k : 0, 1.25 + 0.5 * k);
      if (k - grab.heard > 0.28) { grab.heard = k; ctx.sfx.play('hairTug', { volume: 0.35 + 0.35 * k, rate: 0.9 + 0.35 * k, gap: 60 }); }
      if (k < grab.heard) grab.heard = k;
      if (over >= 1) {
        grab.got = true;
        const thick = Math.min(1, Math.max(0, (x.mm - 4.5) / 6));
        b.hairs.pluck(x);
        ctx.sfx.unfollow('stretchLoop');
        ctx.sfx.play('hairPluck', { volume: 0.85, rate: 1.1 - 0.25 * thick + Math.random() * 0.1, gap: 30 });
        haptic(12);
        // now and then it stings. Never a mistake: this is what it feels like
        if (!b.done && Math.random() < 0.13 && ctx.time - (this.stung || -9) > 6) { this.stung = ctx.time; ctx.react('wince', STINGS[Math.floor(Math.random() * STINGS.length)]); }
      }
    }
  }

  up() {
    super.up();
    this.letGoHair();
  }

  release() {
    this.letGoHair();
    super.release();
  }

  letGoHair() {
    const g = this.grab;
    if (!g) return;
    this.grab = null;
    this.held = false;
    this.ctx.sfx.unfollow('stretchLoop');
    if (!g.b.done) g.b.state = 'active';
    if (g.sac) g.b.cyst?.letGo();
    if (g.x) { g.b.hairs.drop(g.x); g.b.hairs.fall(g.x); g.b.hairs.tip = null; }
  }

  update(dt) {
    if (this.grab) this.plucking(dt); else super.update(dt);
    const parts = this.ctx.ghostParts('tweezers');
    if (parts) {
      const close = this.held ? 1 : 0;
      this.closeAmt = (this.closeAmt || 0) + (close - (this.closeAmt || 0)) * Math.min(1, dt * 18);
      // squeezed, the arms turn in until their tips touch
      for (const a of parts.arms) a.rotation.z = -a.userData.side * 0.022 * (1 - this.closeAmt);
      for (const a of parts.arms) a.position.x = a.userData.side * (0.0016 * (1 - this.closeAmt) - 0.00026);
    }
  }
}

/* ------------------------------------------------------------------ cotton swabs */

export class SwabsTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'swabs';
    this.t = null;
    this.held = false;
    this.squeeze = 0;
    this.nextSquish = 0;
  }

  down() {
    const { ctx } = this;
    const b = ctx.hover;
    if (!b || b.done || !b.def.tools.includes('swabs')) {
      if (b && !b.done) ctx.wrongTool(b);
      return false;
    }
    this.t = b;
    this.held = true;
    b.state = 'working';
    b.inspected = true;
    ctx.startWork(b);
    ctx.sfx.play('swabPress', { volume: 0.6, rate: 0.95 + Math.random() * 0.1, gap: 120 });
    return true;
  }

  move() {}

  up() {
    this.held = false;
    this.ctx.sfx.unfollow('holdLoop');
    const b = this.t;
    if (b && !b.done) { b.state = 'active'; b.pressTarget = 0; }
  }

  release() {
    this.up();
    this.t = null;
  }

  update(dt) {
    const { ctx } = this;
    const b = this.t;
    const parts = ctx.ghostParts('swabs');
    const target = this.held ? 1 : 0;
    this.squeeze += (target - this.squeeze) * Math.min(1, dt * (this.held ? 4 : 10));
    // one on each side of the spot, coming together as it is squeezed: what comes out stays in view
    if (parts) for (const s of parts.swabs) s.position.x = s.userData.side * (b ? (b.cyst ? (b.r / ctx.scale) * (1.12 - 0.3 * this.squeeze) : (b.def.content === 'plug' ? 0.0034 : 0.0021) + (b.r / ctx.scale) * (1.05 - 0.32 * this.squeeze)) : 0.0062);
    if (!b) return;
    if (b.done) { this.t = null; return; }
    if (b.cyst) { this.empty(b, dt); return; }
    if (this.held) ctx.sfx.follow('holdLoop', 0.25 + 0.6 * b.progress, 0.85 + 0.35 * b.progress);
    // drifting off the pimple stops the squeeze
    if (this.held && ctx.hit && ctx.hit.point.distanceTo(b.pos) > b.r * 4) this.up();
    const up = ctx.upgrade('swabs');
    if (this.held) {
      const rate = (0.42 / (0.8 + 0.2 * b.difficulty)) * up.speed * ctx.prepBonus * (ctx.auto ? 1 + 0.6 * (ctx.rush || 0) : 1);
      b.progress = Math.min(1, b.progress + dt * rate * (0.4 + 0.6 * this.squeeze));
      b.pressTarget = 0.4 + 0.6 * this.squeeze;
      b.swell = 0.35 * b.progress;
      this.nextSquish -= dt;
      if (this.nextSquish <= 0) {
        this.nextSquish = 0.32 - b.progress * 0.12;
        ctx.sfx.play(Math.random() < 0.5 ? 'swabRoll' : 'squish', { volume: 0.35 + b.progress * 0.4, rate: 0.85 + b.progress * 0.4, gap: 120 });
      }
    } else if (b.progress > 0) {
      b.progress = Math.max(0, b.progress - dt * 0.05);
    }
    b.emerge = smooth(b.def.content === 'plug' ? 0.12 : 0.45, 1, b.progress) * (b.def.content === 'plug' ? 1 : 0.85); // a blackhead comes out slowly, its dark head first
    ctx.cueState = { mode: 1, b, progress: b.progress, arrow: 0 };
    if (b.progress >= 1) this.pop(b);
  }

  /** A cyst that was opened: hold, and it empties in thick surges. What is out stays out. */
  empty(b, dt) {
    const { ctx } = this;
    const c = b.cyst;
    if (c.step !== 'squeeze') { this.t = null; this.held = false; return; }
    if (this.held && ctx.hit && ctx.hit.point.distanceTo(b.pos) > b.r * 2.6) this.up();
    if (!this.held) return;
    const surge = 0.55 + 0.9 * Math.max(0, Math.sin(ctx.time * 3.4)) ** 2;
    c.squeezed = Math.min(1, c.squeezed + dt * 0.185 * ctx.upgrade('swabs').speed * ctx.prepBonus * this.squeeze * surge);
    b.pressTarget = (0.45 + 0.55 * this.squeeze) * (0.75 + 0.25 * surge);
    c.within(c.squeezed);
    ctx.sfx.follow('holdLoop', 0.35 + 0.4 * surge, 0.72 + 0.2 * c.squeezed);
    this.nextSquish -= dt;
    if (this.nextSquish <= 0) {
      this.nextSquish = 0.42;
      ctx.sfx.play(Math.random() < 0.45 ? 'ooze' : 'squish', { volume: 0.5 + 0.2 * surge, rate: 0.75 + Math.random() * 0.18, gap: 160 });
    }
    ctx.cueState = { mode: 1, b, progress: c.squeezed, arrow: 0 };
    if (c.squeezed >= 1) {
      ctx.sfx.unfollow('holdLoop');
      this.t = null;
      this.held = false;
      haptic(16);
      c.emptied();
    }
  }

  pop(b) {
    const { ctx } = this;
    ctx.sfx.unfollow('holdLoop');
    const n = b.normal;
    if (b.strand) ctx.fx.fling(b.strand, n.clone().multiplyScalar(0.1 * ctx.scale));
    ctx.fx.burst(b.pos.clone().addScaledVector(n, b.r * 0.6), n, { count: b.def.content === 'plug' ? 5 : 14, color: 0xf1e3b2, speed: 0.1 * ctx.scale, r: Math.min(b.r * 0.15, 0.0007 * ctx.scale), spread: 0.85 });
    ctx.fx.sparkle(b.pos, n, 5, b.r * 2.2);
    ctx.sfx.play(b.def.id === 'giantPimple' ? 'popGiant' : 'popJuicy', { volume: 1, rate: 0.96 + Math.random() * 0.08, gap: 30 });
    ctx.complete(b, b.quality);
    this.t = null;
    this.held = false;
  }
}

/* ------------------------------------------------------------------ pore strip */

export class StripTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'strip';
    this.sheet = null;
    this.targets = [];
    this.set = 0;
    this.peel = 0;
    this.held = false;
    this.phase = 'none'; // none | setting | ready | peeling
    this.tug = 0; // how much the hand is peeling right now
  }

  near(p) {
    return this.ctx.blemishes.find((b) => !b.done && b.def.id === 'noseCongestion' && b.pos.distanceTo(p) < b.r * 2.2) || null;
  }

  down() {
    const { ctx } = this;
    if (this.phase === 'ready' || this.phase === 'peeling' || this.phase === 'setting') {
      // press on the strip again: keep setting it, or start peeling
      if (ctx.hit && this.sheet && ctx.hit.point.distanceTo(this.centre) < this.size * 1.2) {
        this.held = true;
        if (this.phase === 'ready') { this.phase = 'peeling'; ctx.sfx.play('stripGrab', { volume: 0.5, gap: 200 }); }
        return true;
      }
      ctx.hint('Peel the strip that is on the nose first.', 'strip-busy');
      return false;
    }
    const pack = ctx.hit && ctx.packedAt(ctx.hit.point);
    const hairy = !pack && ctx.hit && ctx.hairyAt(ctx.hit.point);
    const b = pack || hairy || (ctx.hover && ctx.hover.def.id === 'noseCongestion' && !ctx.hover.done ? ctx.hover : null) || (ctx.hit && this.near(ctx.hit.point));
    if (!b) {
      if (ctx.hover && !ctx.hover.done) ctx.wrongTool(ctx.hover);
      return false;
    }
    this.pack = pack || hairy;
    this.hairy = hairy || null;
    this.size = pack ? 0.0215 * ctx.scale : hairy ? 0.02 * ctx.scale : Math.max(b.r * 2.6, 0.018 * ctx.scale);
    // over a packed nose it goes where the player presses, across the middle of the nose
    this.centre = hairy ? ctx.hit.point.clone() : pack ? _w.copy(ctx.hit.point).setX(THREE.MathUtils.lerp(ctx.hit.point.x, b.pos.x, 0.7)).clone() : b.pos.clone();
    const mid = this.pack ? castOnto(ctx.faceMesh, _w.copy(this.centre).setZ(this.centre.z + 0.04 * ctx.scale), _n.set(0, 0, -1), 0.1 * ctx.scale) : null;
    if (mid) this.centre.copy(mid.point);
    const facing = mid ? _n.copy(mid.wn).setX(mid.wn.x * 0.3).normalize().clone() : b.normal;
    const sheet = new SkinSheet(ctx, this.centre, facing, { w: this.size * 1.7, h: this.size * (hairy ? 0.92 : 0.75), sx: 20, sy: 8, map: stripTexture(), map2: stripDotsTexture(Math.floor(b.seed * 1000)) });
    if (!sheet.ok) { sheet.dispose(); ctx.hint('Put the strip on the nose.', 'strip-place'); return false; }
    this.sheet = sheet;
    this.flat = null;
    this.wet = new THREE.Color(hairy ? '#d99a45' : '#dfe8ea'); // on hairs it is a wax strip
    this.dry = new THREE.Color(hairy ? '#f3d29a' : '#ffffff');
    sheet.mat.color.copy(this.wet);
    sheet.mat.transparent = true;
    sheet.mat.opacity = 0.82;
    // everything under the strip comes off with it
    this.stuck = [];
    this.caught = null;
    this.toLocal = null;
    this.targets = ctx.blemishes.filter((x) => !x.done && !x.field && !x.hairs && (x === b || (x.def.tools.includes('strip') && x.pos.distanceTo(b.pos) < this.size * 0.95)));
    this.targets.forEach((x) => { x.state = 'working'; x.inspected = true; });
    this.set = 0;
    this.peel = 0;
    this.phase = 'setting';
    this.held = true;
    ctx.startWork(b);
    ctx.sfx.play('stripPlace', { volume: 0.7, gap: 150 });
    ctx.hint('Hold it down until the strip sets.', 'strip-hold');
    return true;
  }

  move(dx, dy, speedPx) {
    if (this.phase !== 'peeling' || !this.held) return;
    const { ctx } = this;
    const d = Math.hypot(dx, dy);
    const up = ctx.upgrade('strip');
    if (speedPx > 1900 * up.grace && ctx.pointer.type !== 'auto') { // (a slow computer isn't a rough hand)
      this.tooFast = (this.tooFast || 0) + d;
      if (this.tooFast > 60) {
        this.tooFast = 0;
        [...this.targets, this.pack].forEach((x) => { if (x) { x.quality = Math.max(0.4, x.quality - 0.15); x.redness = Math.min(1, x.redness + 0.1); } });
        ctx.flashWarn();
        ctx.mistake('strip', this.targets[0] || this.pack, 'Too fast! Peel the strip off slowly.');
      }
      return;
    }
    this.peel = Math.min(1, this.peel + (d / 320) * up.speed);
    this.tug = Math.min(1, this.tug + d * 0.05);
    if (this.peel >= 1) this.finish();
  }

  up() {
    this.held = false;
  }

  release() {
    this.held = false;
  }

  update(dt) {
    const { ctx } = this;
    const sh = this.sheet;
    if (!sh) return;
    if (this.phase === 'setting' && this.held) {
      const up = ctx.upgrade('strip');
      this.set = Math.min(1, this.set + (dt / 1.4) * up.speed * ctx.prepBonus);
      sh.mat.color.lerpColors(this.wet, this.dry, this.set);
      sh.mat.opacity = 0.82 + 0.18 * this.set;
      if (this.set >= 1) {
        this.phase = 'ready';
        sh.mat.transparent = !!this.hairy; // (the empty pores under wax would show through a solid one)
        ctx.sfx.play('sparkle', { volume: 0.3, gap: 200 });
        ctx.hint('Set! Now drag to peel the strip off slowly.', 'strip-ready');
      }
    }
    if (this.alone) { this.tug = 0.6; this.peel = Math.min(1, this.peel + dt * 0.75); if (this.peel >= 1) return this.finish(); }
    if (this.hairy && this.phase === 'setting') {
      this.flat ||= this.hairy.hairs.hairs.filter((x) => x.state === 'in' && sh.under(this.hairy.hairs.point(x, 0, _w)));
      this.hairy.hairs.flatten(this.flat, Math.min(1, dt * 14));
    }
    sh.peel = this.peel;
    this.tug = Math.max(0, this.tug - dt * 3.5);
    if (this.phase === 'peeling') ctx.sfx.follow('stripPeelLoop', this.tug, 0.88 + 0.3 * this.peel);
    if (sh.mat2) sh.mat2.opacity = this.pack ? 0 : smooth(0, 0.05, this.peel); // over a packed nose the real strands show
    for (const b of this.targets) {
      if (b.done) continue;
      b.progress = this.set * 0.4 + this.peel * 0.6;
      b.amount = 1 - smooth(0.1, 1, this.peel);
    }
    sh.update(dt);
    if (this.phase === 'peeling') this.lift();
    if (this.pack && !this.pack.done && this.phase !== 'none') ctx.cueState = { mode: 1, b: this.pack, progress: this.set * 0.4 + this.peel * 0.6, arrow: 0 };
    if (this.phase !== 'none' && this.targets[0] && !this.targets[0].done) {
      ctx.cueState = { mode: 1, b: this.targets[0], progress: this.targets[0].progress, arrow: 0 };
    }
  }

  /** "Just watch" moves on: a strip that is still on the nose comes off by itself, with all that sticks to it. */
  comeOff() {
    if (!this.sheet) return;
    this.set = 1;
    this.sheet.mat.opacity = 1;
    this.sheet.mat.transparent = !!this.hairy;
    this.phase = 'peeling';
    this.held = false;
    this.alone = true;
  }

  /** Peeling: everything under the sheet comes up with it, stretching out of its pore first. */
  lift() {
    const { ctx } = this;
    const sh = this.sheet;
    if (!this.caught) {
      this.caught = [];
      const field = this.pack?.field;
      if (field) for (const x of field.pores) {
        if (x.done || !x.strand) continue;
        const at = sh.under(_w.copy(x.p).applyMatrix4(ctx.faceMesh.matrixWorld));
        // a strip can't get every stuck one: some of them stay in, more loosened for the next tool
        if (at && field.plugs.hard && field.holdOf(x) * (0.55 + 0.9 * Math.random()) > 0.42) { x.loose += field.holdOf(x) * 0.6; continue; }
        if (at) this.caught.push({ ...at, x, it: x.strand });
      }
      for (const it of ctx.yard.items) {
        if (it.state !== 'lie') continue;
        const at = sh.under(_w.copy(it.p).applyMatrix4(ctx.faceMesh.matrixWorld));
        if (at) this.caught.push({ ...at, it });
      }
      if (this.hairy) for (const x of this.hairy.hairs.hairs) {
        if (x.state !== 'in') continue;
        const at = sh.under(this.hairy.hairs.point(x, 0, _w));
        if (at) this.caught.push({ ...at, hair: x });
      }
      this.caught.sort((a, b) => a.u - b.u);
    }
    const toLocal = (this.toLocal ||= new THREE.Matrix4()).copy(ctx.faceMesh.matrixWorld).invert();
    for (const c of this.caught) {
      if (!sh.point(c.u, c.v, _p, _under)) continue;
      if (c.hair) {
        if (this.hairy.hairs.wax(c.hair, _p, _under)) { this.tug = 1; ctx.sfx.play('hairPluck', { volume: 0.75, rate: 0.9 + Math.random() * 0.3, gap: 28 }); }
        continue;
      }
      const { it } = c;
      if (!c.off) {
        c.off = true;
        if (c.x) {
          this.pack.field.pop(c.x, 'strip');
          ctx.sfx.play('strandPull', { volume: 0.4, rate: 0.95 + Math.random() * 0.3, gap: 45 });
        }
        it.state = 'stuck';
        it.base = it.p.clone();
        it.owner = null;
        this.stuck.push(c);
      }
      // its head holds on to the sheet: first it is drawn out of its pore like a thread, then it hangs from the paper
      it.lay = Math.max(0, it.lay - 0.2);
      _p.applyMatrix4(toLocal);
      _under.transformDirection(toLocal);
      c.lean ||= _w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).clone();
      _w.copy(_p).addScaledVector(_under, it.len).addScaledVector(c.lean, it.len * 0.9); // its root when it hangs free
      const gap = _p.distanceTo(it.base);
      c.free = gap > it.len || c.free ? Math.min(1, (c.free || 0) + 0.12) : 0;
      it.p.copy(it.base).lerp(_w, c.free);
      it.n.subVectors(_p, it.p);
      const reach = it.n.length();
      if (reach > 1e-9) it.n.divideScalar(reach);
      it.out = Math.max(0.05, Math.min(1.15, reach / it.len));
      ctx.yard.turn(it, it.side);
    }
  }

  /** The strip turns around to show everything that sticks to it. */
  show() {
    const { ctx } = this;
    const sh = this.sheet;
    let list = this.stuck.map(({ u, v, it }) => ({ u: u - 0.5, v: v - 0.5, len: it.len / it.unit, rad: it.rad / it.unit, dark: it.dark, pale: it.pale, tone: it.tone }));
    this.stuck.forEach(({ it }) => ctx.yard.drop(it));
    if (!this.pack) {
      // a small cluster is painted on the skin: its plugs only show up on the strip
      list = list.concat(Array.from({ length: 46 }, () => {
        const a = Math.random() * 6.2831;
        const r = Math.sqrt(Math.random());
        return { u: Math.cos(a) * r * 0.24, v: Math.sin(a) * r * 0.42, len: (0.0008 + 0.0022 * Math.random() ** 2) * ctx.scale, rad: (0.0002 + 0.00016 * Math.random()) * ctx.scale, dark: 1, pale: Math.random() };
      }));
    }
    const map = sh.mat.map?.userData?.shared ? sh.mat.map : stripTexture();
    const haul = new Haul(ctx, { kind: 'strip', w: sh.w, h: sh.h, map, strands: list, from: this.centre.clone().addScaledVector(sh.normal, 0.012 * ctx.scale) });
    ctx.showHaul(haul);
    if (this.hairy) {
      const list = this.caught.filter((c) => c.hair);
      for (const { hair } of list) if (hair.state !== 'waxed') this.hairy.hairs.outNow(hair, 'waxed');
      haul.wax(list.map(({ u, v, hair: x }) => ({ u: u - 0.5, v: v - 0.5, len: x.len / x.unit, rad: x.rad / x.unit, shade: x.shade, seed: x.seed })), this.hairy.hairs.color, this.dry);
      this.hairy.hairs.waxed(list.map((c) => c.hair), this.centre);
    }
    sh.dispose();
  }

  finish() {
    const { ctx } = this;
    const sh = this.sheet;
    sh.peel = 1;
    this.lift();
    this.show();
    for (const b of this.targets) {
      if (b.done) continue;
      ctx.fx.burst(b.pos, b.normal, { count: 8, color: 0x2a1f19, speed: 0.05 * ctx.scale, r: Math.max(0.0004 * ctx.scale, b.r * 0.06), spread: 0.9 });
      b.amount = 0;
      b.residue = 0.3;
      ctx.complete(b, b.quality);
    }
    ctx.fx.sparkle(this.centre, sh.normal, 16, this.size);
    this.tug = 0;
    this.alone = false;
    ctx.sfx.unfollow('stripPeelLoop');
    if (this.hairy) { ctx.hurt = 0.7; ctx.react('wince', STINGS[Math.floor(Math.random() * STINGS.length)]); }
    ctx.sfx.play(this.hairy ? 'waxRip' : 'stripRip', { volume: this.hairy ? 1 : 0.9, rate: 0.95 + Math.random() * 0.1, gap: 60 });
    if (!this.hairy) ctx.react('relief');
    this.sheet = null;
    this.stuck = [];
    this.caught = null;
    this.pack = null;
    this.hairy = null;
    this.targets = [];
    this.phase = 'none';
    this.held = false;
    this.peel = 0;
    this.set = 0;
  }

  dispose() {
    this.ctx.sfx.unfollow('stripPeelLoop');
    this.sheet?.dispose();
    Object.assign(this, { sheet: null, stuck: [], caught: null, pack: null, hairy: null, targets: [], phase: 'none', held: false, alone: false, peel: 0, set: 0, tug: 0 });
  }
}

/* ------------------------------------------------------------------ clay mask */

export class MaskTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'mask';
    this.held = false;
    this.mode = 'paint';
    this.lastPos = new THREE.Vector3();
    this.cool = 0;
  }

  cases() {
    return this.ctx.blemishes.filter((b) => !b.done && b.def.tools.includes('mask'));
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    const p = ctx.hit.point;
    const onCase = this.cases().some((b) => b.pos.distanceTo(p) < b.r * 1.8);
    const onMask = ctx.blobs.some((bl) => bl.kind === 'mask' && bl.pos.distanceTo(p) < bl.r * 1.1);
    if (!onCase && !onMask) {
      if (ctx.hover && !ctx.hover.done) ctx.wrongTool(ctx.hover);
      else ctx.hint('Paint the clay over the congested patches.', 'mask-bare');
      return false;
    }
    const dryHere = ctx.blobs.some((bl) => bl.kind === 'mask' && (bl.dry || 0) >= 1 && bl.pos.distanceTo(p) < bl.r * 1.1);
    this.mode = dryHere ? 'wipe' : 'paint';
    this.held = true;
    this.lastPos.copy(p);
    ctx.sfx.play(this.mode === 'wipe' ? 'maskWipe' : 'maskDab', { volume: 0.55, gap: 120 });
    this.loopOn = !!ctx.sfx.loop(this.mode === 'wipe' ? 'maskWipeLoop' : 'maskLoop', { volume: 0.35 });
    return true;
  }

  move() {}

  up() {
    this.held = false;
    if (this.loopOn) { this.ctx.sfx.stopLoop('maskWipeLoop'); this.ctx.sfx.stopLoop('maskLoop'); }
    this.loopOn = false;
  }

  release() {
    this.up();
  }

  update(dt) {
    const { ctx } = this;
    const s = ctx.scale;
    const up = ctx.upgrade('mask');
    // painting and wiping
    if (this.held && ctx.hit) {
      const p = ctx.hit.point;
      const moved = p.distanceTo(this.lastPos);
      this.lastPos.copy(p);
      if (this.mode === 'paint') {
        if (moved > 0.0002 * s || Math.random() < dt * 6) ctx.addBlob('mask', ctx.hit, dt * 2.4 * up.speed, 0.006 * s, 0.013 * s);
        for (const bl of ctx.blobs) if (bl.kind === 'mask' && bl.dry === undefined) bl.dry = 0;
      } else {
        const R = 0.009 * s;
        for (const bl of ctx.blobs) {
          if (bl.kind !== 'mask' || (bl.dry || 0) < 1) continue;
          if (bl.pos.distanceTo(p) < bl.r + R) bl.amount = Math.max(0, bl.amount - dt * (0.6 + moved / (0.004 * s)) * up.speed);
        }
        ctx.blobs = ctx.blobs.filter((bl) => !(bl.kind === 'mask' && bl.amount <= 0.02));
        if (moved > 0.0004 * s && Math.random() < 0.5) ctx.fx.burst(p, ctx.hit.wn, { count: 1, color: 0xc9d1bf, speed: 0.02 * s, r: 0.0005 * s, life: 0.6 });
      }
    }
    // drying: clay that is not being worked dries over a couple of seconds
    for (const bl of ctx.blobs) {
      if (bl.kind !== 'mask') continue;
      if (bl.dry === undefined) bl.dry = 0;
      const working = this.held && this.mode === 'paint' && ctx.hit && bl.pos.distanceTo(ctx.hit.point) < bl.r * 1.5;
      if (!working && bl.dry < 1) {
        bl.dry = Math.min(1, bl.dry + (dt / 2.6) * up.speed);
        if (bl.dry >= 1 && this.cool <= 0) {
          this.cool = 4;
          ctx.hint('The mask is dry. Wipe it off.', 'mask-dry');
          ctx.sfx.play('sparkle', { volume: 0.25, gap: 300 });
        }
      }
    }
    this.cool -= dt;
    // case progress: covered by mask (first half), then wiped clean (second half)
    for (const b of this.cases()) {
      const near = ctx.blobs.filter((bl) => bl.kind === 'mask' && bl.pos.distanceTo(b.pos) < bl.r + b.r * 0.6);
      const cover = Math.min(1, near.reduce((a, bl) => a + bl.amount * (bl.r / b.r) ** 2 * 0.55, 0));
      if (!b.masked && cover >= 0.95) { b.masked = true; b.state = 'working'; ctx.startWork(b); }
      if (!b.masked) {
        b.progress = Math.max(b.progress, cover * 0.45);
        continue;
      }
      const dry = near.length ? near.reduce((a, bl) => a + (bl.dry || 0), 0) / near.length : 1;
      if (dry >= 1) b.dried = true;
      if (!b.dried) {
        b.progress = 0.45 + 0.1 * dry;
        continue;
      }
      // wiped: what is left of the mask on this case
      const left = Math.min(1, near.reduce((a, bl) => a + bl.amount * (bl.r / b.r) ** 2 * 0.55, 0));
      b.progress = Math.max(b.progress, 0.55 + 0.45 * (1 - left));
      b.amount = Math.min(b.amount, Math.max(0, left * 1.2));
      if (left <= 0.08) {
        ctx.blobs = ctx.blobs.filter((bl) => !near.includes(bl));
        b.amount = 0;
        ctx.fx.sparkle(b.pos, b.normal, 12, b.r * 1.5);
        ctx.sfx.play('scrubDone', { volume: 0.6, gap: 120 });
        ctx.complete(b, b.quality);
      }
    }
  }
}

/* ------------------------------------------------------------------ pimple patch */

export class PatchTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'patch';
    this.on = new Map(); // blemish -> { sheet, t, peel }
    this.peeling = null;
  }

  down() {
    const { ctx } = this;
    const b = ctx.hover;
    // press on a patch that is already on: peel it
    for (const [pb, st] of this.on) {
      if (ctx.hit && ctx.hit.point.distanceTo(pb.pos) < pb.r * 2.6) {
        this.peeling = pb;
        // not ready yet: keep the press (so the face doesn't turn away) and peel once it is
        if (st.t < 1) { ctx.hint('Give the patch a moment to work.', 'patch-wait'); return true; }
        ctx.sfx.play('patchGrab', { volume: 0.5, gap: 120 });
        return true;
      }
    }
    if (!b || b.done || !b.def.tools.includes('patch')) {
      if (b && !b.done) ctx.wrongTool(b);
      return false;
    }
    const sheet = new SkinSheet(ctx, b.pos, b.normal, { w: b.r * 3.4, h: b.r * 3.4, sx: 14, sy: 14, round: true, map: patchTexture(), map2: gunkTexture(), opacity: 1 });
    if (!sheet.ok) { sheet.dispose(); return false; }
    sheet.mat.roughness = 0.25;
    toolTexture(SHEET_TEXTURES.patchClean).then((t) => { if (t && !sheet.disposed) wear(sheet.mat, t); });
    toolTexture(SHEET_TEXTURES.patchUsed).then((t) => { if (t && !sheet.disposed && sheet.mat2) wear(sheet.mat2, t); });
    this.on.set(b, { sheet, t: 0 });
    b.state = 'working';
    b.inspected = true;
    ctx.startWork(b);
    ctx.sfx.play('patchStick', { volume: 0.7, gap: 120 });
    ctx.hint('Patch on. Wait for it to turn white, then peel it off.', 'patch-on');
    return false; // a tap sticks it; the camera stays free
  }

  move(dx, dy) {
    const b = this.peeling;
    if (!b) return;
    const st = this.on.get(b);
    if (!st || st.t < 1) return;
    st.peel = Math.min(1, (st.peel || 0) + Math.hypot(dx, dy) / 140);
    if (st.peel >= 1) this.finish(b);
  }

  up() {
    const b = this.peeling;
    if (b) {
      const st = this.on.get(b);
      if (st && st.peel < 1) st.peel = Math.max(0, (st.peel || 0) * 0.5);
    }
    this.peeling = null;
  }

  release() {
    this.peeling = null;
  }

  update(dt) {
    const { ctx } = this;
    for (const [b, st] of this.on) {
      if (st.t < 1) {
        st.t = Math.min(1, st.t + (dt / 2.4) * ctx.upgrade('patch').speed * ctx.prepBonus);
        b.progress = 0.7 * st.t;
        b.redness = Math.max(b.def.redness * 0.45, b.def.redness * (1 - 0.55 * st.t));
        b.swell = -0.2 * st.t;
        if (st.t >= 1) ctx.sfx.play('sparkle', { volume: 0.25, gap: 200 });
      }
      st.sheet.mat2.opacity = smooth(0.2, 1, st.t);
      st.sheet.peel = st.peel || 0;
      st.sheet.update(dt);
      if (st.t >= 1 && b !== ctx.hover && Math.random() < dt * 0.5) ctx.fx.sparkle(b.pos, b.normal, 1, b.r * 2);
    }
    if (this.peeling && this.on.get(this.peeling)?.t >= 1) {
      const b = this.peeling;
      ctx.cueState = { mode: 1, b, progress: 0.7 + 0.3 * (this.on.get(b)?.peel || 0), arrow: 0 };
    }
  }

  finish(b) {
    const { ctx } = this;
    const st = this.on.get(b);
    this.on.delete(b);
    this.peeling = null;
    st.sheet.peel = 1;
    st.sheet.flyOff(b.normal.clone().multiplyScalar(0.1 * ctx.scale).add(new THREE.Vector3(0.02 * ctx.scale, 0.04 * ctx.scale, 0)));
    b.amount = 0;
    b.redness = b.def.redness * 0.35;
    ctx.fx.sparkle(b.pos, b.normal, 10, b.r * 2);
    ctx.sfx.play('patchPeel', { volume: 0.8, rate: 0.95 + Math.random() * 0.1, gap: 60 });
    ctx.complete(b, b.quality);
  }

  dispose() {
    for (const st of this.on.values()) st.sheet.dispose();
    this.on.clear();
  }
}

function gunkTexture() {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d');
  const grd = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.24);
  grd.addColorStop(0, 'rgba(250,244,214,1)');
  grd.addColorStop(0.6, 'rgba(240,226,180,0.95)');
  grd.addColorStop(1, 'rgba(240,226,180,0)');
  c.fillStyle = grd;
  c.beginPath();
  c.arc(s / 2, s / 2, s * 0.26, 0, Math.PI * 2);
  c.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
