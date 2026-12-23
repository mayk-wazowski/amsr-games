// Warm towel (prep). Press on the face: the towel drops and drapes over the
// face (each cloth vertex is projected onto the real surface), steam curls up,
// and holding fills the warmth meter. When it is full the towel lifts away and
// the skin is softened, which makes the treatment a little easier.

import * as THREE from 'three';
import { castOnto } from '../treatment/Surface.js';
import { towelMaterial } from './ToolModels.js';

const COLS = 22;
const ROWS = 24;

export class TowelTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'towel';
    this.warmth = 0;
    this.held = false;
    this.laid = 0; // 0..1 drop animation
    this.lifting = -1;
    this.done = false;
    this.patT = 0;
    this.steamT = 0;
    this.cloth = null;
    this.ready = false;
    this.next = 0;
  }

  /** Builds the drape target a few rows per frame so there is no hitch. */
  prepare() {
    const { ctx } = this;
    if (this.cloth || !ctx.faceMesh) return;
    const s = ctx.scale;
    const areas = ctx.areas;
    const centre = new THREE.Vector3();
    const pts = ['forehead', 'nose', 'chin', 'leftCheek', 'rightCheek'].map((k) => areas[k]?.point).filter(Boolean);
    pts.forEach((p) => centre.add(p));
    centre.divideScalar(Math.max(1, pts.length));
    this.centre = centre;
    // a face cloth: covers forehead to chin and cheek to cheek, not the ears or hair
    this.w = 0.165 * s;
    this.h = 0.19 * s;
    const geo = new THREE.PlaneGeometry(this.w, this.h, COLS - 1, ROWS - 1);
    const n = geo.attributes.position.count;
    this.flat = new Float32Array(n * 3);
    this.target = new Float32Array(n * 3);
    this.hitMask = new Uint8Array(n);
    const pos = geo.attributes.position;
    for (let i = 0; i < n; i++) {
      const x = centre.x + pos.getX(i);
      const y = centre.y + pos.getY(i) + 0.01 * s;
      const z = centre.z + 0.09 * s;
      this.flat.set([x, y + 0.06 * s, z + 0.04 * s], i * 3);
      this.target.set([x, y, z - 0.02 * s], i * 3);
    }
    this.cloth = new THREE.Mesh(geo, towelMaterial());
    this.cloth.material.transparent = true;
    this.cloth.frustumCulled = false;
    this.cloth.visible = false;
    this.cloth.name = 'WarmTowel';
    ctx.group.add(this.cloth);
    this.next = 0;
  }

  /** Run a slice of the projection. Returns true when finished. */
  step(budget = 40) {
    if (!this.cloth || this.ready) return this.ready;
    const { ctx } = this;
    const pos = this.cloth.geometry.attributes.position;
    const n = pos.count;
    const o = new THREE.Vector3();
    const d = new THREE.Vector3(0, 0, -1);
    const end = Math.min(n, this.next + budget);
    for (let i = this.next; i < end; i++) {
      o.set(this.target[i * 3], this.target[i * 3 + 1], this.centre.z + 0.2 * ctx.scale);
      const hit = castOnto(ctx.faceMesh, o, d, 0.5 * ctx.scale);
      if (hit && hit.wn && hit.wn.z > -0.2) {
        const p = hit.point.addScaledVector(hit.wn, 0.0072 * ctx.scale); // clear of the lips and nose tip after smoothing
        this.target.set([p.x, p.y, p.z], i * 3);
        this.hitMask[i] = 1;
      }
    }
    this.next = end;
    if (end >= n) {
      this.fillMisses();
      this.ready = true;
    }
    return this.ready;
  }

  fillMisses() {
    // cloth outside the face hangs back and down from its nearest draped neighbour
    const s = this.ctx.scale;
    const idx = (c, r) => r * COLS + c;
    let minZ = Infinity;
    for (let i = 0; i < this.hitMask.length; i++) if (this.hitMask[i]) minZ = Math.min(minZ, this.target[i * 3 + 2]);
    if (!Number.isFinite(minZ)) minZ = this.centre.z;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = idx(c, r);
        if (this.hitMask[i]) continue;
        // walk toward the middle column to find the edge of the face
        let k = c;
        const dir = c < COLS / 2 ? 1 : -1;
        while (k >= 0 && k < COLS && !this.hitMask[idx(k, r)]) k += dir;
        if (k >= 0 && k < COLS) {
          const j = idx(k, r);
          const steps = Math.abs(k - c);
          const edgeZ = this.target[j * 3 + 2];
          this.target[i * 3 + 2] = Math.max(minZ - 0.05 * s, edgeZ - steps * 0.0075 * s);
          this.target[i * 3 + 1] -= steps * 0.0016 * s;
          this.target[i * 3] = this.target[j * 3] + (this.target[i * 3] - this.target[j * 3]) * 0.85;
        } else {
          this.target[i * 3 + 2] = minZ;
          this.target[i * 3 + 1] -= 0.01 * s;
        }
      }
    }
    // relax once so the hem is smooth
    const t = this.target.slice();
    for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) {
      const i = idx(c, r);
      if (this.hitMask[i]) continue;
      for (let a = 0; a < 3; a++) {
        t[i * 3 + a] = (this.target[idx(c - 1, r) * 3 + a] + this.target[idx(c + 1, r) * 3 + a] + this.target[idx(c, r - 1) * 3 + a] + this.target[idx(c, r + 1) * 3 + a]) / 4;
      }
    }
    this.target = t;
  }

  down() {
    const { ctx } = this;
    if (this.done) { ctx.hint('The skin is warm and ready. Pick a treatment tool.', 'towel-done'); return false; }
    if (!ctx.hit) return false;
    this.prepare();
    if (!this.cloth) return false;
    while (!this.step(200)); // finish now if the idle build has not
    this.held = true;
    this.latched = true;
    if (this.laid <= 0) {
      this.cloth.visible = true;
      ctx.sfx.play('towelPlace', { volume: 0.8, gap: 300 });
    } else ctx.sfx.play('towelPat', { volume: 0.6, gap: 300 });
    return true;
  }

  move() {}

  up() {
    this.held = false;
  }

  update(dt) {
    const { ctx } = this;
    if (ctx.stage !== 'prep' && !ctx.free && !this.cloth) return;
    // fit the cloth to the face bit by bit from the start of the round, so the first press is instant
    if ((ctx.stage === 'prep' || ctx.free) && !this.ready) {
      this.prepare();
      this.step(ctx.stage === 'prep' ? 30 : 8);
    }
    if (!this.cloth) return;
    const pos = this.cloth.geometry.attributes.position;
    if (this.cloth.visible && this.lifting < 0) {
      this.laid = Math.min(1, this.laid + dt / 0.5);
      const e = easeOutBack(this.laid);
      for (let i = 0; i < pos.count; i++) {
        // edges settle a touch later than the middle, like real cloth
        const lag = Math.min(1, e * (1 + 0.15 * (1 - (this.hitMask[i] ? 1 : 0))));
        pos.setXYZ(
          i,
          this.flat[i * 3] + (this.target[i * 3] - this.flat[i * 3]) * lag,
          this.flat[i * 3 + 1] + (this.target[i * 3 + 1] - this.flat[i * 3 + 1]) * lag,
          this.flat[i * 3 + 2] + (this.target[i * 3 + 2] - this.flat[i * 3 + 2]) * lag,
        );
      }
      pos.needsUpdate = true;
      this.cloth.geometry.computeVertexNormals();
      // one press is enough: the towel stays on and warms by itself for a moment, then lifts
      if ((this.held || this.latched) && !this.done && this.laid > 0.6) {
        const up = ctx.upgrade('towel');
        this.warmth = Math.min(1, this.warmth + (dt / 1.6) * up.speed);
        this.steamT += dt;
        if (this.steamT > 0.05) {
          this.steamT = 0;
          const i = Math.floor(Math.random() * pos.count);
          const p = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
          ctx.fx.puffSteam(p, new THREE.Vector3(0, 0, 1), 1, 0.01 * ctx.scale);
        }
        ctx.stageProgress('prep', this.warmth);
        if (this.warmth >= 1) this.finish();
      }
      // warmth shows on the skin and the towel
      ctx.overlay && (ctx.overlay.uniforms.uPPG.value.y = Math.max(ctx.overlay.uniforms.uPPG.value.y, this.warmth * 0.8));
    }
    if (this.lifting >= 0) {
      this.lifting += dt;
      const k = Math.min(1, this.lifting / 0.7);
      const e = k * k;
      for (let i = 0; i < pos.count; i++) {
        const lift = e * (0.08 + 0.03 * Math.sin(i * 0.7)) * ctx.scale;
        pos.setXYZ(i, this.target[i * 3], this.target[i * 3 + 1] + lift * 1.2, this.target[i * 3 + 2] + lift);
      }
      pos.needsUpdate = true;
      this.cloth.material.opacity = 1 - e;
      if (k >= 1) {
        this.cloth.visible = false;
        this.lifting = -1;
        this.laid = 0;
      }
    }
    // the warmth fades a little after the towel comes off, leaving a soft flush
    if (this.done && ctx.overlay) {
      const g = ctx.overlay.uniforms.uPPG.value;
      g.y += (0.25 - g.y) * Math.min(1, dt * 0.25);
      g.x += (0 - g.x) * Math.min(1, dt * 0.35);
    }
  }

  finish() {
    const { ctx } = this;
    this.done = true;
    this.held = false;
    this.lifting = 0;
    ctx.sfx.play('towelLift', { volume: 0.8, gap: 300 });
    ctx.sfx.play('steam', { volume: 0.35, gap: 300 });
    const pos = this.cloth.geometry.attributes.position;
    for (let k = 0; k < 18; k++) {
      const i = Math.floor(Math.random() * pos.count);
      ctx.fx.puffSteam(new THREE.Vector3(this.target[i * 3], this.target[i * 3 + 1], this.target[i * 3 + 2]), new THREE.Vector3(0, 0, 1), 1, 0.02 * ctx.scale);
    }
    if (ctx.overlay) ctx.overlay.uniforms.uPPG.value.x = 0.7; // dewy after the steam
    ctx.prepBonus = 1.2;
    ctx.react('relief', 'Mmm, that is so warm.');
    ctx.stageDone('prep');
  }

  /** Prep was skipped or left: hide the towel at once, no bonus. */
  leaveStage() {
    this.held = false;
    this.lifting = -1;
    if (!this.done) this.done = true;
    if (this.cloth) this.cloth.visible = false;
  }

  dispose() {
    if (this.cloth) {
      this.cloth.removeFromParent();
      this.cloth.geometry.dispose();
      this.cloth.material.dispose();
    }
  }
}

function easeOutBack(x) {
  const c1 = 1.2;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}
