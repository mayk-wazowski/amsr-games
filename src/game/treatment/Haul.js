// The show-off moment after a strip or a tissue comes off: it floats up in front of the player and
// turns, so everything it pulled out can be seen, then drifts away. Nothing waits for it.

import * as THREE from 'three';
import { StrandSet } from './Strands.js';
import { HairSet, HOLD, restAt } from './HairField.js';

const _f = new THREE.Vector3();
const _u = new THREE.Vector3();
const _r = new THREE.Vector3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

const IN = 0.5;
const SHOW = 3.1;
const OUT = 0.45;
const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

export const haulMaterial = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide });

let _paper = null; // the clean paper is drawn once
function cleanPaper(s) {
  if (_paper) return _paper;
  _paper = document.createElement('canvas');
  _paper.width = _paper.height = s;
  const c = _paper.getContext('2d');
  c.fillStyle = '#fbfaf7';
  c.fillRect(0, 0, s, s);
  c.fillStyle = 'rgba(120,120,130,0.09)';
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) c.fillRect(x * 8 + (y % 2) * 4, y * 8, 2, 2);
  return _paper;
}

/** Soft paper with what was wiped up: blood 0..1, wax 0..1. */
export function tissueTexture(blood = 0, wax = 0) {
  const s = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d');
  c.drawImage(cleanPaper(s), 0, 0);
  const blot = (x, y, r, color, a) => {
    for (let k = 0; k < 9; k++) {
      const px = x + (Math.random() - 0.5) * r * 1.3;
      const py = y + (Math.random() - 0.5) * r * 1.1;
      const pr = r * (0.35 + Math.random() * 0.5);
      const h = c.createRadialGradient(px, py, 0, px, py, pr);
      h.addColorStop(0, `rgba(${color},${a})`);
      h.addColorStop(0.75, `rgba(${color},${a * 0.8})`);
      h.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = h;
      c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
  };
  const at = () => [s * (0.32 + Math.random() * 0.36), s * (0.34 + Math.random() * 0.32)];
  if (wax > 0.02) for (let i = 0; i < 2 + wax * 3; i++) blot(...at(), s * (0.07 + 0.08 * wax), '226,200,128', 0.16 + 0.12 * wax);
  if (blood > 0.02) for (let i = 0; i < 1 + blood * 2.5; i++) blot(...at(), s * (0.06 + 0.11 * blood), '150,12,16', 0.3 + 0.2 * blood);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The same, but drawn only the first time it looks like this: two of each kind, kept for the next tissues. */
const _looks = new Map();
export function tissueLook(blood = 0, wax = 0) {
  const b = Math.ceil(Math.min(1, blood) * 3);
  const w = Math.ceil(Math.min(1, wax) * 2);
  const key = `${b} ${w} ${Math.random() < 0.5 ? 1 : 2}`;
  if (!_looks.has(key)) {
    const t = tissueTexture(b / 3, w / 2);
    t.userData.shared = true;
    _looks.set(key, t);
  }
  return _looks.get(key);
}

export class Haul {
  /**
   * kind: 'strip' | 'tissue'. w, h: its real size. from: where it leaves the skin (world).
   * strands: [{ u, v, len, rad, dark, pale }], u and v -0.5..0.5 on the sheet, sizes in world metres.
   */
  constructor(ctx, { kind, w, h, map, strands, from, piles = [] }) {
    this.ctx = ctx;
    this.kind = kind;
    this.w = w;
    this.t = 0;
    this.from = from.clone();
    this.turn = Math.random() < 0.5 ? 1 : -1;
    this.group = new THREE.Group();
    this.group.name = 'Haul';
    this.group.userData.hideInSnapshot = true;
    const flat = kind === 'tissue';
    const wave = (x, y) => (flat
      ? 0.035 * Math.sin(x * 9 + 1) * Math.cos(y * 7) + 0.03 * Math.sin(y * 13 + x * 4) + 0.05 * Math.abs(x * y) * 4
      : -0.16 * x * x * 4 * 0.5 + 0.012 * Math.sin(x * 14)) * w;
    this.size = { w, h };
    this.wave = wave;
    const geo = new THREE.PlaneGeometry(w, h, flat ? 18 : 16, flat ? 18 : 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, wave(pos.getX(i) / w, pos.getY(i) / h));
    geo.computeVertexNormals();
    this.sheet = new THREE.Mesh(geo, haulMaterial(map));
    this.sheet.frustumCulled = false;
    this.group.add(this.sheet);
    this.set = new StrandSet(Math.max(1, strands.length), ctx.quality);
    strands.forEach((k, i) => {
      _p.set(k.u * w, k.v * h, wave(k.u, k.v));
      if (flat) _n.set(0, 0, 1);
      else _n.set((Math.random() - 0.5) * 0.7 + k.u * 0.35, (Math.random() - 0.5) * 0.7, 1).normalize();
      const a = Math.random() * 6.2831;
      _r.set(Math.cos(a), Math.sin(a), 0).addScaledVector(_n, -(Math.cos(a) * _n.x + Math.sin(a) * _n.y)).normalize();
      // the dark head stuck to the strip: it stands on its head, the pale root in the air
      this.set.set(i, _p, _n, _r, k.len, k.rad, flat ? 0 : 0.3 + Math.random() * 1.1, flat ? 1 : 0, Math.random(), flat ? k.dark : 0, k.pale, 0, k.tone ?? 0.5);
    });
    this.set.flush(strands.length);
    this.group.add(this.set.mesh);
    this.piles = piles;
    piles.forEach(({ mesh, size }, i) => {
      mesh.scale.multiplyScalar(Math.min(1, (w * 0.62) / size)); // a huge one is pressed together to fit
      mesh.position.set(((i % 2) - (piles.length > 1 ? 0.5 : 0)) * w * 0.3 + (Math.random() - 0.5) * w * 0.08, (Math.random() - 0.5) * w * 0.1, 0.0002 * ctx.scale);
      this.group.add(mesh);
    });
    this.group.traverse((o) => { o.renderOrder = 6; });
    ctx.group.add(this.group);
    this.update(0);
  }

  /** A wax strip: hairs lie on it, stuck by their tips, their pale roots in the air. */
  wax(list, color, tint) {
    this.sheet.material.color.copy(tint);
    const { w, h } = this.size;
    this.hairs = new HairSet(Math.max(1, list.length), this.ctx.quality);
    list.forEach((k, i) => {
      const a = Math.random() * 6.2831;
      const n = 0.25 + Math.random() * 0.75; // some stand up, some lie flat
      const x = {
        p: new THREE.Vector3(k.u * w + Math.cos(a) * k.len * 0.35, k.v * h + Math.sin(a) * k.len * 0.35, this.wave(k.u, k.v) + k.len * 0.62 * n),
        dir: new THREE.Vector3(-Math.cos(a) * 0.7, -Math.sin(a) * 0.7, -0.62 * n).normalize(), bend: new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.12),
        hold: new THREE.Vector3(), tight: 0, len: k.len, rad: k.rad * 1.15, seed: k.seed, out: 1, left: 1, shade: k.shade,
      };
      restAt(x, HOLD, x.hold);
      this.hairs.set(i, x, color);
    });
    this.hairs.flush(list.length);
    this.hairs.mesh.renderOrder = 6;
    this.group.add(this.hairs.mesh);
  }

  update(dt) {
    this.t += dt;
    const { ctx, t } = this;
    const cam = ctx.camera;
    const a = smooth(t / IN);
    const z = smooth((t - IN - SHOW) / OUT);
    cam.getWorldDirection(_f);
    _u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const d = 0.62 * Math.max(0.05, cam.position.distanceTo(this.from));
    const tall = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const wide = Math.min(tall * (cam.aspect || 1), tall * 0.75);
    const size = (wide * (this.kind === 'tissue' ? 0.46 : 0.74)) / this.w;
    _p.copy(cam.position).addScaledVector(_f, d).addScaledVector(_u, tall * (0.17 + 0.03 * Math.sin(t * 1.3) + 0.55 * z));
    this.group.position.lerpVectors(this.from, _p, a);
    this.group.scale.setScalar(THREE.MathUtils.lerp(1, size, a) * (1 - 0.6 * z));
    // first the full view, then turned on edge so the strands stand up against the light, and back
    const k = Math.max(0, Math.min(1, (t - IN * 0.6) / SHOW));
    const swing = Math.sin(k * Math.PI * 2 - 0.4);
    _e.set(-0.25 - 0.5 * Math.sin(k * Math.PI), this.turn * 0.95 * swing, this.turn * 0.12 * Math.sin(k * 5), 'YXZ');
    this.group.quaternion.copy(cam.quaternion).multiply(_q.setFromEuler(_e));
    if (t > IN + SHOW + OUT) this.dispose();
  }

  /** Something new to show: this one makes room at once. */
  hurry() {
    this.t = Math.max(this.t, IN + SHOW);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    this.sheet.geometry.dispose();
    if (!this.sheet.material.map?.userData?.shared) this.sheet.material.map?.dispose();
    this.sheet.material.dispose();
    this.set.dispose();
    this.hairs?.dispose();
    this.piles.forEach(({ mesh }) => mesh.geometry.dispose()); // (the material is shared by every pile)
  }
}
