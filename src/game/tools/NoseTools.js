// The lancet for a big cyst (Cyst.js), the spatula that sweeps several plugs out at once, and the cold cotton
// that closes pores. They work like the other tools: down() takes the press when it starts on
// something the tool can treat, move() gets the drag, up() ends it, update(dt) runs every frame.
// Fictional and cosmetic: a game interaction, not instructions.

import * as THREE from 'three';
import { haptic } from '../treatment/sfx.js';
import { StrandSet } from '../treatment/Strands.js';
import { Haul, tissueLook } from '../treatment/Haul.js';

const _p = new THREE.Vector3();
const _plane = new THREE.Plane();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Vector3();
const _u = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

const steel = () => new THREE.MeshPhysicalMaterial({ color: '#dfe3e8', metalness: 0.9, roughness: 0.2, clearcoat: 0.5 });
const satin = (c, r = 0.4) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.5, clearcoatRoughness: 0.3 });

/** Puts a mesh made along +Y at `from`, pointing along dir. */
function along(mesh, from, dir, len) {
  mesh.quaternion.setFromUnitVectors(UP, dir);
  mesh.position.copy(from).addScaledVector(dir, len / 2);
  return mesh;
}

/* ------------------------------------------------------------------ the lancet */

export function makeLancet() {
  const g = new THREE.Group();
  g.name = 'LancetTool';
  const dir = new THREE.Vector3(0, Math.sin(0.72), -Math.cos(0.72));
  const at = (d) => new THREE.Vector3().addScaledVector(dir, d);
  const metal = steel();
  // a small leaf-shaped tip on a thin neck
  const leaf = new THREE.SphereGeometry(1, 14, 12);
  leaf.scale(0.00085, 0.0036, 0.00022);
  const lp = leaf.attributes.position;
  for (let i = 0; i < lp.count; i++) { const k = lp.getY(i) / 0.0036; lp.setX(i, lp.getX(i) * (k < 0 ? 1 - 0.35 * k * k : 1 - 0.5 * k * k)); }
  leaf.computeVertexNormals();
  g.add(
    along(new THREE.Mesh(leaf, metal), at(0), dir, 0.0068),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.00045, 0.009, 10), metal), at(0.0055), dir, 0.009),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0008, 0.007, 18), metal), at(0.014), dir, 0.007),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0022, 0.022, 18), satin('#8fd3c8')), at(0.021), dir, 0.022),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0025, 0.05, 18), satin('#f4f1ea')), at(0.043), dir, 0.05),
  );
  for (let i = 0; i < 4; i++) g.add(along(new THREE.Mesh(new THREE.TorusGeometry(0.00238, 0.00022, 6, 20).rotateX(Math.PI / 2), satin('#5fb3a6')), at(0.024 + i * 0.0045), dir, 0));
  g.userData.parts = {};
  g.userData.iconFat = 1.9;
  return g;
}

export class LancetTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'lancet';
    this.grab = null; // { b, tip }: while it cuts, the tool in hand rests on the line
  }

  down() {
    const { ctx } = this;
    const b = ctx.hover;
    if (!b || b.done || b.cyst?.step !== 'cut') {
      if (b && !b.done) ctx.wrongTool(b);
      return false;
    }
    b.state = 'working';
    b.inspected = true;
    ctx.startWork(b);
    this.grab = { b, tip: new THREE.Vector3(), still: 0, heard: 0, k: 0 };
    this.follow(0);
    ctx.sfx.play('skinPrick', { volume: 0.5, gap: 120 });
    return true;
  }

  move() {}

  /** Where the pointer is along the dotted line, on a plane through the top of the bump. */
  where() {
    const { ctx, grab } = this;
    const c = grab.b.cyst;
    _plane.setFromNormalAndCoplanarPoint(grab.b.normal, c.top(_p));
    return ctx.raycaster.ray.intersectPlane(_plane, _p) ? c.along(_p) : null;
  }

  follow(dt) {
    const { ctx, grab } = this;
    const { b } = grab;
    const c = b.cyst;
    const at = this.where();
    if (!at) return;
    const k = Math.max(-1, Math.min(1, at.k));
    if (!c.cut) {
      // it starts at the end that is nearer
      const from = k < -0.35 ? -1 : k > 0.35 ? 1 : k;
      c.cut = [from, from];
      grab.k = from;
    }
    const moved = Math.abs(k - (grab.last ?? k));
    grab.last = k;
    grab.still = moved > 0.004 ? 0 : grab.still + dt;
    let to = k;
    let speed = 2.4;
    if (at.off > 0.7) to = grab.k; // off the line: it waits
    else if (grab.still > 0.45) {
      // only holding: it goes on slowly by itself, to the end that is left
      to = c.cut[1] < 0.97 && (c.cut[0] <= -0.97 || grab.k >= 0) ? 1 : c.cut[0] > -0.97 ? -1 : 1;
      speed = 0.55;
    }
    const before = c.cut[1] - c.cut[0];
    grab.k += Math.max(-speed * dt, Math.min(speed * dt, to - grab.k));
    c.cut[0] = Math.min(c.cut[0], grab.k);
    c.cut[1] = Math.max(c.cut[1], grab.k);
    const len = c.cut[1] - c.cut[0];
    c.wantGape = 0.05 + 0.1 * (len / 2);
    c.within(len / 2);
    c.onLine(grab.k, grab.tip);
    if (len > before + 1e-4) {
      grab.heard += len - before;
      if (grab.heard > 0.13) { grab.heard = 0; ctx.sfx.play('cystCut', { volume: 0.6, rate: 0.92 + 0.12 * len + Math.random() * 0.06, gap: 45 }); }
    }
    if (c.cut[0] <= -0.94 && c.cut[1] >= 0.94) {
      this.grab = null;
      b.state = 'active';
      haptic(16);
      c.opened();
    }
  }

  up() {
    const g = this.grab;
    this.grab = null;
    if (g && !g.b.done) g.b.state = 'active';
  }

  release() {
    this.up();
  }

  update(dt) {
    if (!this.grab) return;
    if (this.grab.b.done || this.grab.b.gone) { this.up(); return; }
    this.follow(dt);
  }
}

/* ------------------------------------------------------------------ the spatula */

const BLADE_FRONT = 60000; // so much the blade draws in front of the skin, or a round nose would poke through it
const BLADE = 0.0105; // how wide the blade is (metres at a head height of 0.24)

/** Brushed steel: fine lines along the blade, a little brighter at the edge. */
let steelCanvas = null; // drawn once
function brushed() {
  if (steelCanvas) return steelTexture();
  const cv = steelCanvas = document.createElement('canvas');
  cv.width = 128;
  cv.height = 256;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0, '#f4f7f9');
  g.addColorStop(0.035, '#dfe5e8');
  g.addColorStop(0.05, '#8e979e');
  g.addColorStop(0.4, '#9aa3aa');
  g.addColorStop(1, '#838c93');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 420; i++) {
    c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '70,84,94'},${0.015 + Math.random() * 0.045})`;
    c.fillRect(Math.random() * 128, Math.random() * 256, 0.5 + Math.random() * 0.6, 60 + Math.random() * 180);
  }
  return steelTexture();
}

function steelTexture() {
  const t = new THREE.CanvasTexture(steelCanvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Cotton: soft tangled fibres (white on grey, used as colour and as relief). */
let cottonCanvas = null; // drawn once
export function fibres() {
  if (cottonCanvas) return fibreTexture();
  const s = 384;
  const cv = cottonCanvas = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d');
  c.fillStyle = '#eaf3f8';
  c.fillRect(0, 0, s, s);
  c.lineWidth = 1.1;
  for (let i = 0; i < 1300; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const a = Math.random() * 6.2831;
    const l = 10 + Math.random() * 26;
    c.strokeStyle = Math.random() < 0.62 ? `rgba(255,255,255,${0.2 + Math.random() * 0.45})` : `rgba(160,186,202,${0.08 + Math.random() * 0.16})`;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a + 0.8) * l * 0.5, y + Math.sin(a + 0.8) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    c.stroke();
  }
  return fibreTexture();
}

function fibreTexture() {
  const t = new THREE.CanvasTexture(cottonCanvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeSpatula() {
  const g = new THREE.Group();
  g.name = 'SpatulaTool';
  const metal = steel();
  // one thin sheet: a wide rounded blade that bends up into a narrow neck. The edge is at the origin.
  const L = 0.03;
  const geo = new THREE.PlaneGeometry(1, 1, 20, 30);
  const p = geo.attributes.position;
  const half = (k) => (k < 0.42 ? BLADE / 2 : BLADE / 2 + (0.0021 - BLADE / 2) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (k - 0.42) / 0.36))));
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2; // -1..1 across
    const k = p.getY(i) + 0.5; // 0 at the edge, 1 at the neck
    const round = 0.0011 * u * u; // the edge is a little curved
    const z = -k * L - round * (1 - k);
    const lift = 0.0002 + 0.6 * L * k ** 1.4;
    p.setXYZ(i, u * half(k), lift + 0.0022 * u * u * Math.sin(Math.PI * Math.min(1, k * 1.25)) ** 1.2, z);
  }
  geo.computeVertexNormals();
  const back = geo.clone();
  back.translate(0, 0.00055, 0);
  const sheet = metal.clone();
  sheet.side = THREE.DoubleSide;
  sheet.map = brushed();
  sheet.roughnessMap = sheet.map;
  sheet.roughness = 0.5;
  sheet.metalness = 0.92;
  sheet.envMapIntensity = 1.25;
  sheet.emissive.set('#7f8b94');
  sheet.emissiveIntensity = 0.3;
  Object.assign(sheet, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -BLADE_FRONT });
  // the neck and handle draw a little in front of the face, so the nose and lips never cut through them
  const front = (m) => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -140000 });
  const collar = front(steel());
  const dir = new THREE.Vector3(0, 0.62, -0.785).normalize();
  const neck = new THREE.Vector3(0, 0.0002 + 0.6 * L, -L);
  g.add(
    new THREE.Mesh(geo, sheet), new THREE.Mesh(back, sheet),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0023, 0.012, 16), collar), neck.clone().addScaledVector(dir, -0.0015), dir, 0.012),
    along(new THREE.Mesh(new THREE.CapsuleGeometry(0.003, 0.046, 6, 18), front(satin('#8fd3c8'))), neck.clone().addScaledVector(dir, 0.0085), dir, 0.052),
    along(new THREE.Mesh(new THREE.CylinderGeometry(0.00311, 0.00311, 0.004, 20), front(satin('#f4f1ea'))), neck.clone().addScaledVector(dir, 0.016), dir, 0.004),
  );
  g.userData.parts = {};
  g.userData.lean = 0.62;
  g.userData.iconTurn = -0.35;
  g.userData.iconFat = 1.35;
  return g;
}

export class SpatulaTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'spatula';
    this.held = false;
    this.last = new THREE.Vector3();
    this.way = new THREE.Vector3(0, 1, 0); // the way the hand goes, along the skin
    this.pile = []; // what it scraped together, in the blade's own space
    this.speed = 0;
    this.wait = 0;
  }

  get wide() {
    return BLADE * this.ctx.scale;
  }

  works(b) {
    return b && !b.done && b.def.tools.includes('spatula');
  }

  /** Something to scrape near p? */
  wanted(p) {
    const { ctx } = this;
    return !!ctx.packedAt(p, 2.4) || this.works(ctx.hover) || ctx.blemishes.some((b) => this.works(b) && !b.field && b.pos.distanceTo(p) < this.wide * 0.8 + b.r) || ctx.yard.near(p, this.wide * 0.9).length > 3;
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    if (!this.wanted(ctx.hit.point)) {
      if (ctx.hover && !ctx.hover.done) ctx.wrongTool(ctx.hover);
      else ctx.hint('Slide the spatula over a packed nose or blackheads.', 'spatula-bare');
      return false;
    }
    this.held = true;
    this.moved = false;
    this.last.copy(ctx.hit.point);
    const b = ctx.packedAt(ctx.hit.point, 2.4);
    if (b) { b.inspected = true; ctx.startWork(b); }
    ctx.sfx.play('bladeTouch', { volume: 0.6, gap: 120 });
    return true;
  }

  move() {}

  up() {
    if (!this.held) return;
    this.held = false;
    const { ctx } = this;
    ctx.sfx.unfollow('scrapeLoop');
    for (const b of ctx.blemishes) if (!b.done && b.state === 'working') b.state = 'active';
    if (this.pile.length > 9) {
      // wiped off on a tissue, which shows the lot
      const w = 0.026 * ctx.scale;
      ctx.showHaul(new Haul(ctx, {
        kind: 'tissue', w, h: w, map: tissueLook(0, Math.min(1, this.pile.length * 0.012)),
        strands: this.pile.slice(-160).map((k) => ({ u: k.x * 0.62 + (Math.random() - 0.5) * 0.06, v: (Math.random() - 0.5) * 0.16 + (Math.random() - 0.5) * 0.16, len: k.len, rad: k.rad, dark: k.dark, pale: k.pale, tone: k.tone })),
        from: this.last.clone().addScaledVector(ctx.hit?.wn || _p.set(0, 0, 1), 0.004 * ctx.scale),
      }));
      ctx.sfx.play('tissueLift', { volume: 0.5, gap: 200 });
    }
    this.pile = [];
    this.show();
  }

  release() {
    this.up();
  }

  update(dt) {
    const { ctx } = this;
    if (!this.held || !ctx.hit) { if (this.set?.mesh.visible) this.show(); return; }
    const p = ctx.hit.point;
    const n = ctx.hit.wn;
    const went = p.distanceTo(this.last);
    this.speed = this.speed * 0.7 + (went / Math.max(dt, 1e-3)) * 0.3;
    if (went > 1e-6) {
      _d.subVectors(p, this.last);
      _d.addScaledVector(n, -_d.dot(n));
      if (_d.lengthSq() > 1e-14) this.way.lerp(_d.normalize(), Math.min(1, went / (0.0022 * ctx.scale))).normalize();
    }
    const steps = Math.min(8, Math.ceil(went / (0.0014 * ctx.scale)));
    let out = 0;
    let stuck = 0;
    if (steps && went > 0.00004 * ctx.scale) {
      this.moved = true;
      for (let i = 1; i <= steps; i++) {
        _q.lerpVectors(this.last, p, i / steps);
        const [a, b] = this.sweep(_q, n, went / steps, dt / steps);
        out += a;
        stuck += b;
      }
    }
    this.gather(p, n);
    const going = Math.min(1, this.speed / (0.05 * ctx.scale));
    ctx.sfx.follow('scrapeLoop', going * (0.45 + 0.4 * Math.min(1, this.pile.length / 40)), 0.88 + 0.25 * going);
    if (out) {
      const { hard, soft } = ctx.packed?.field?.plugs || { hard: 0, soft: 0 };
      ctx.sfx.play('scoopPop', { volume: Math.min(1, 0.5 + out * 0.09), rate: 1.12 - Math.min(0.24, out * 0.03) + Math.random() * 0.08, gap: 55 });
      if (out > 2) ctx.sfx.play(hard > 0.3 ? 'plugSnap' : soft > 0.3 ? 'plugSoft' : 'strandPull', { volume: 0.5, rate: 0.95 + Math.random() * 0.2, gap: 90 });
      if (out > 3) haptic(8);
    }
    if (stuck > out) ctx.sfx.play('plugTug', { volume: 0.45, rate: 0.85 + Math.random() * 0.15, gap: 170 });
    this.last.copy(p);
    this.show();
  }

  /** One small step of the blade: everything along its edge is pushed out. */
  sweep(at, n, went, dt) {
    const { ctx } = this;
    const field = ctx.packedAt(at, 1.25)?.field;
    let out = 0;
    let stuck = 0;
    _s.crossVectors(n, this.way).normalize(); // along the edge
    const half = this.wide / 2;
    if (field) {
      field.b.state = 'working';
      const m = ctx.faceMesh.matrixWorld;
      for (const x of field.near(at, half * 1.12)) {
        _p.copy(x.p).applyMatrix4(m).sub(at);
        if (Math.abs(_p.dot(this.way)) > 0.0017 * ctx.scale || Math.abs(_p.dot(_s)) > half) continue;
        // the wide edge presses on many at once, so a stuck one takes a pass more than with the loop
        if (!field.work(x, dt + went / (0.09 * ctx.scale), 0.9)) { stuck += 1; continue; }
        const it = x.strand;
        if (field.pop(x, 'pull', this.way)) { out += 1; if (it) it.speed = 2.4; }
      }
    }
    for (const b of ctx.blemishes) {
      if (b.field || !this.works(b)) continue;
      _p.subVectors(b.pos, at);
      if (Math.abs(_p.dot(_s)) > half + b.r * 0.6 || Math.abs(_p.dot(this.way)) > b.r + 0.0012 * ctx.scale) continue;
      b.state = 'working';
      b.inspected = true;
      const need = b.typeId === 'cloggedPore' ? 0.045 : 0.0085; // metres of scraping
      const before = b.progress;
      b.progress = Math.min(1, b.progress + went / (need * ctx.scale));
      b.pressTarget = 0.4;
      if (b.typeId === 'cloggedPore') b.amount = 1 - b.progress;
      else b.emerge = Math.max(0, (b.progress - 0.3) / 0.7);
      if (Math.floor(before * 9) !== Math.floor(b.progress * 9)) out += 1;
      if (b.progress >= 1) this.finish(b);
    }
    return [out, stuck];
  }

  finish(b) {
    const { ctx } = this;
    if (b.strand) ctx.fx.fling(b.strand, _u.copy(this.way).multiplyScalar(0.03 * ctx.scale).addScaledVector(b.normal, 0.03 * ctx.scale));
    for (let i = 0; i < (b.typeId === 'cloggedPore' ? 9 : 2); i++) this.keep({ len: (0.0016 + 0.0016 * Math.random()) * ctx.scale, rad: 0.0003 * ctx.scale, dark: 0.9, pale: Math.random(), tone: 0.5 }, Math.random() - 0.5);
    ctx.sfx.play('pop', { volume: 0.6, rate: 1.1, gap: 40 });
    ctx.fx.sparkle(b.pos, b.normal, 5, b.r * 3);
    b.amount = 0;
    ctx.complete(b, 1);
  }

  /** What lies in front of the blade is pushed along with it, into a little heap on its edge. */
  gather(p, n) {
    if (!this.moved) return;
    const { ctx } = this;
    _s.crossVectors(n, this.way).normalize();
    const half = this.wide / 2;
    const m = ctx.faceMesh.matrixWorld;
    for (const it of ctx.yard.near(p, half * 1.15, ['lie', 'rise'])) {
      if (it.state === 'rise' && it.out < 0.7) continue;
      _p.copy(it.p).applyMatrix4(m).sub(p);
      const x = _p.dot(_s);
      const z = _p.dot(this.way);
      if (Math.abs(x) > half || z < -0.0028 * ctx.scale || z > 0.0022 * ctx.scale) continue;
      this.keep({ len: it.len / it.unit, rad: it.rad / it.unit, dark: it.dark, pale: it.pale, tone: it.tone }, x / this.wide);
      ctx.yard.drop(it);
    }
  }

  keep(k, x) {
    if (this.pile.length >= 220) return;
    const i = this.pile.length;
    const row = Math.min(1, i / 90);
    // the heap grows from the middle outward and up the blade
    this.pile.push({ ...k, x: x * (0.98 - 0.15 * row), y: 0.0003 + 0.0034 * row * Math.random() * (1 - 1.2 * x * x), z: 0.0009 * (1 - row) - 0.0042 * row * Math.random() + (Math.random() - 0.3) * 0.0008, a: Math.random() * 6.2831, seed: Math.random() });
  }

  /** The heap rides on the blade. */
  show() {
    const { ctx } = this;
    const g = ctx.ghosts.spatula;
    if (!this.pile.length || !g) { if (this.set) this.set.flush(0); return; }
    if (!this.set) {
      this.set = new StrandSet(220, ctx.quality);
      this.set.mesh.matrixAutoUpdate = false;
      // the heap comes forward as far as the blade it lies on; the plugs on the skin share the material and stay where they are
      this.set.mesh.onBeforeRender = (r, s, c, geo, m) => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -BLADE_FRONT - 2000 });
      this.set.mesh.onAfterRender = (r, s, c, geo, m) => Object.assign(m, { polygonOffset: false, polygonOffsetUnits: 0 });
      ctx.group.add(this.set.mesh);
    }
    const s = ctx.scale;
    this.pile.forEach((k, i) => {
      _p.set(k.x * BLADE, k.y, k.z);
      _u.set(Math.sin(k.seed * 30) * 0.4, 1, 0.5).normalize();
      _s.set(Math.cos(k.a), 0, Math.sin(k.a) * 0.6).addScaledVector(_u, -(Math.cos(k.a) * _u.x + Math.sin(k.a) * 0.6 * _u.z)).normalize();
      this.set.set(i, _p, _u, _s, (k.len / s) * 0.9, k.rad / s, 0.4, 0.82, k.seed, k.dark, k.pale, 0, k.tone ?? 0.5);
    });
    this.set.flush(this.pile.length);
    this.riding = true;
  }

  /** Called once the tool in hand is in place: the heap goes with it. */
  ride(g) {
    if (!this.set?.mesh.visible) return;
    this.set.mesh.matrix.copy(g.matrix);
    this.set.mesh.matrixWorldNeedsUpdate = true;
  }

  /** The blade lies across the way the hand goes; the handle stays on the lower side of the picture. */
  pose(n, up, right, y, z) {
    y.copy(n);
    z.copy(this.held && this.moved ? this.way : up);
    if (z.dot(up) + z.dot(right) * -0.35 < 0) z.negate();
    z.addScaledVector(n, -z.dot(n)).normalize();
    // where the skin looks up (the bridge of the nose) the handle would point at the viewer and hide everything: it is held lower there
    _d.crossVectors(right, up); // to the viewer
    const near = y.dot(_d) * 0.62 - z.dot(_d) * 0.785;
    const most = 0.5;
    if (near > most) {
      const turn = Math.min(0.75, Math.asin(Math.min(1, near)) - Math.asin(most));
      _u.crossVectors(y, z);
      y.applyAxisAngle(_u, -turn);
      if (y.dot(_d) * 0.62 - z.applyAxisAngle(_u, -turn).dot(_d) * 0.785 > near) { y.applyAxisAngle(_u, turn * 2); z.applyAxisAngle(_u, turn * 2); }
    }
  }

  dispose() {
    this.pile = [];
    this.set?.dispose();
    this.set = null;
  }
}

/* ------------------------------------------------------------------ cold cotton */

export function makeCotton() {
  const g = new THREE.Group();
  g.name = 'CottonTool';
  // a round pad with a pressed ring, damp and ice cold
  const R = 0.0088;
  const profile = [];
  for (let i = 0; i <= 40; i++) {
    const r = i / 40;
    const ring = Math.exp(-(((r - 0.8) / 0.035) ** 2));
    const edge = r > 0.9 ? Math.sqrt(Math.max(0, 1 - ((r - 0.9) / 0.1) ** 2)) : 1;
    profile.push(new THREE.Vector2(R * r, 0.0003 + (0.0023 + 0.0007 * Math.cos(Math.min(1, r / 0.8) * Math.PI * 0.5) - 0.0008 * ring) * edge));
  }
  const pad = new THREE.LatheGeometry(profile, 72);
  const p = pad.attributes.position;
  const uv = pad.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z) / R;
    const a = Math.atan2(z, x);
    // pressed dimples in rings of six, and a soft, slightly uneven edge
    const dimple = r < 0.74 ? Math.max(0, Math.cos(a * 6 + (r > 0.42 ? 0.52 : 0))) ** 6 * Math.exp(-(((r - (r > 0.42 ? 0.6 : 0.27)) / 0.07) ** 2)) : 0;
    p.setY(i, p.getY(i) - 0.0006 * dimple);
    const w = 1 + r ** 6 * (0.008 * Math.sin(a * 5 + 1) + 0.006 * Math.sin(a * 11));
    p.setX(i, x * w);
    p.setZ(i, z * w);
    uv.setXY(i, 0.5 + (x / R) * 0.5, 0.5 + (z / R) * 0.5);
  }
  pad.computeVertexNormals();
  const map = fibres();
  // soft: on a round nose it bends instead of being cut by the skin, so it draws a little in front
  const soft = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -140000 };
  g.add(new THREE.Mesh(pad, new THREE.MeshStandardMaterial({ ...soft, map, bumpMap: map, bumpScale: 1.6, color: '#f3fbff', roughness: 0.9, emissive: '#8fcdf2', emissiveIntensity: 0.1, side: THREE.DoubleSide })));
  // frost: a fine sugar of ice, thick on the edge and thin in the middle
  const count = 420;
  const ice = new THREE.MeshPhysicalMaterial({ color: '#e9f8ff', roughness: 0.12, clearcoat: 1, emissive: '#9ad8ff', emissiveIntensity: 0.22, envMapIntensity: 1.8, flatShading: true });
  Object.assign(ice, soft, { polygonOffsetUnits: -141000 });
  const bits = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), ice, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const rnd = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < count; i++) {
    const a = rnd(i) * 6.2831;
    const t = i < 330 ? 1 - 0.2 * rnd(i + 900) ** 1.6 : 0.8 * Math.sqrt(rnd(i + 900));
    const y = profile[Math.min(40, Math.round(t * 40))].y;
    const k = (0.00007 + 0.00016 * rnd(i + 400) ** 3) * (i < 330 ? 1.15 : 0.8);
    m.compose(new THREE.Vector3(Math.cos(a) * R * t, y * (t > 0.96 ? 0.3 + 0.7 * rnd(i + 60) : 1) + k * 0.3, Math.sin(a) * R * t), q.setFromEuler(e.set(rnd(i + 5) * 6, rnd(i + 6) * 6, rnd(i + 7) * 6)), new THREE.Vector3(k, k * (1 + rnd(i + 61)), k));
    bits.setMatrixAt(i, m);
  }
  g.add(bits);
  g.userData.parts = {};
  g.userData.flat = true;
  return g;
}

export class CottonTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'cotton';
    this.active = false;
    this.last = new THREE.Vector3();
    this.speed = 0;
    this.mist = 0;
    this.shut = 0;
  }

  get radius() {
    return 0.0092 * this.ctx.scale;
  }

  /** Open pores or a hole near p? */
  wanted(p) {
    const { ctx } = this;
    return !!ctx.holeAt(p, 1.3) || ctx.blemishes.some((b) => b.field && !b.gone && b.field.open(p, this.radius));
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    if (!this.wanted(ctx.hit.point)) {
      ctx.hint('Cold cotton closes empty pores and holes. Pop something first.', 'cotton-bare');
      return false;
    }
    this.active = true;
    this.shut = 0;
    this.last.copy(ctx.hit.point);
    ctx.sfx.play('coldDab', { volume: 1, gap: 150 });
    ctx.fx.puffSteam(ctx.hit.point, ctx.hit.wn, 1, this.radius * 0.8);
    return true;
  }

  move() {}

  up() {
    if (!this.active) return;
    this.active = false;
    this.ctx.sfx.unfollow('coldLoop');
  }

  release() {
    this.up();
  }

  update(dt) {
    const { ctx } = this;
    if (!this.active || !ctx.hit) return;
    const p = ctx.hit.point;
    const went = p.distanceTo(this.last);
    this.speed = this.speed * 0.75 + (went / Math.max(dt, 1e-3)) * 0.25;
    ctx.sfx.follow('coldLoop', 0.3 + 0.7 * Math.min(1, this.speed / (0.06 * ctx.scale)), 0.92);
    this.last.copy(p);
    this.mist -= dt;
    if (this.mist <= 0) {
      this.mist = 0.16;
      _p.copy(p);
      _p.x += (Math.random() - 0.5) * this.radius * 1.8;
      _p.y += (Math.random() - 0.5) * this.radius * 1.8;
      ctx.fx.puffSteam(_p, ctx.hit.wn, 0.5, this.radius * 0.4);
    }
    ctx.careAt(p, dt * 1.15, 'cold', true);
    if (ctx.blemishes.some((b) => b.field && b.open)) ctx.addBlob('sheen', ctx.hit, dt * 1.1, this.radius * 0.8, this.radius * 1.3); // it leaves the skin damp and shiny
    for (const b of ctx.blemishes) {
      if (!b.field || b.gone || (b.done && b.healed >= 1)) continue;
      const closed = b.field.chill(p, this.radius, dt);
      if (!closed) continue;
      b.residue = Math.max(0, b.residue - dt * 1.2);
      b.redness = Math.max(0.02, b.redness - dt * 0.16);
      this.shut += closed;
      if (this.shut >= 1) {
        // the more are closed, the higher it rings
        const k = b.field.coldPart;
        this.shut = 0;
        ctx.sfx.play('poreClose', { volume: 0.8, rate: 0.86 + 0.4 * k + Math.random() * 0.06, gap: 70 });
        if (Math.random() < 0.4) ctx.fx.sparkle(p, ctx.hit.wn, 1, this.radius, 0xdff3ff);
      }
      if (b.done) {
        ctx.cueState = { mode: 1, b, progress: b.field.coldPart, arrow: 0, care: true };
        // nearly all of them: the skin does the rest by itself
        if (b.field.coldPart > 0.86) {
          b.healed = 1;
          b.field.all = true;
          ctx.holeClosed(b, 'cold');
          ctx.fx.sparkle(b.pos, b.normal, 14, b.r * 1.4, 0xdff3ff);
          ctx.react('happy', 'Ooh, that is cold! So smooth now.');
        }
      }
    }
  }
}
