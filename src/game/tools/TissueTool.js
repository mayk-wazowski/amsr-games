// Tissue: wipes up what is lying around after the popping. Loose strands and blood stick to it, and
// when it comes off it turns around to show the lot. It does not close the holes: that is the
// cleanser's and the serum's job.

import * as THREE from 'three';
import { Haul, tissueTexture } from '../treatment/Haul.js';

const _v = new THREE.Vector3();

export class TissueTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'tissue';
    this.held = false;
    this.last = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.strands = [];
    this.blood = 0;
    this.wax = 0;
    this.speed = 0;
  }

  get radius() {
    return 0.0085 * this.ctx.scale;
  }

  /** Something to wipe near p? */
  wanted(p) {
    const { ctx } = this;
    return ctx.yard.near(p, this.radius * 1.5).length > 0 || ctx.blood.near(p, this.radius * 1.2)
      || ctx.blemishes.some((b) => b.paste?.near(p, this.radius))
      || ctx.blemishes.some((b) => b.done && b.residue > 0.3 && b.pos.distanceTo(p) < this.radius + b.r);
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    if (!this.wanted(ctx.hit.point)) {
      ctx.hint('The tissue wipes up what the pops leave on the skin.', 'tissue-bare');
      return false;
    }
    this.reset();
    this.held = true;
    this.last.copy(ctx.hit.point);
    ctx.sfx.play('tissueTouch', { volume: 0.6, gap: 120 });
    return true;
  }

  move() {}

  up() {
    if (!this.held) return;
    this.held = false;
    const { ctx } = this;
    ctx.sfx.unfollow('tissueLoop');
    ctx.sfx.play('tissueLift', { volume: 0.6, gap: 200 });
    if (this.strands.length + this.blood * 8 + this.wax * 4 < 2.5) return;
    const w = 0.026 * ctx.scale;
    ctx.showHaul(new Haul(ctx, {
      kind: 'tissue', w, h: w, map: tissueTexture(Math.min(1, this.blood * 0.8), Math.min(1, this.wax * 0.5 + this.strands.length * 0.02)),
      strands: this.strands, from: this.last.clone().addScaledVector(ctx.hit?.wn || _v.set(0, 0, 1), 0.004 * ctx.scale),
    }));
  }

  release() {
    this.up();
  }

  update(dt) {
    if (!this.held || !this.ctx.hit) return;
    const { ctx } = this;
    const p = ctx.hit.point;
    const went = p.distanceTo(this.last);
    this.speed = this.speed * 0.7 + (went / Math.max(dt, 1e-3)) * 0.3;
    ctx.sfx.follow('tissueLoop', Math.min(1, this.speed / (0.09 * ctx.scale)) * 0.8, 0.9 + Math.min(0.3, this.speed / ctx.scale));
    // a fast swipe must not jump over anything
    const steps = Math.min(5, 1 + Math.floor(went / (this.radius * 0.8)));
    for (let i = 1; i <= steps; i++) {
      _v.lerpVectors(this.last, p, i / steps);
      for (const it of ctx.yard.near(_v, this.radius)) {
        ctx.yard.drop(it);
        if (this.strands.length < 160) {
          const a = Math.random() * 6.2831;
          const r = Math.sqrt(Math.random()) * 0.27;
          this.strands.push({ u: Math.cos(a) * r, v: Math.sin(a) * r, len: it.len / it.unit, rad: it.rad / it.unit, dark: it.dark, pale: it.pale, tone: it.tone });
        }
      }
      this.blood = Math.min(1.5, this.blood + ctx.blood.wipe(_v, this.radius, dt / steps, 9));
    }
    for (const b of ctx.blemishes) {
      if (b.done && b.residue > 0 && b.pos.distanceTo(p) < this.radius + b.r * 0.5) {
        const d = Math.min(b.residue, dt * 1.6);
        b.residue -= d;
        this.wax += d * 0.5;
      }
    }
    for (const b of ctx.blemishes) {
      if (!b.paste?.near(p, this.radius) || b.paste.moving) continue;
      b.paste.fade = 5;
      this.wax += 1.2;
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * 6.2831;
        const r = Math.random() * 0.15;
        this.strands.push({ u: Math.cos(a) * r, v: Math.sin(a) * r, len: (0.008 + 0.006 * Math.random()) * ctx.scale, rad: 0.0014 * ctx.scale, dark: 0, pale: 0.3 });
      }
    }
    this.last.copy(p);
  }
}

/** The tissue in the hand: a soft folded square with a fingertip dent. */
export function makeTissue() {
  const g = new THREE.Group();
  g.name = 'TissueTool';
  const geo = new THREE.PlaneGeometry(0.021, 0.019, 24, 22);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.011;
    const z = p.getZ(i) / 0.01;
    const r = Math.min(1.4, Math.hypot(x, z));
    // pulled in between the folds, so it is not a neat square
    const fold = 1 - 0.1 * Math.max(0, r - 0.6) * (1 + Math.sin(Math.atan2(z, x) * 6));
    p.setX(i, p.getX(i) * fold);
    p.setZ(i, p.getZ(i) * fold);
    p.setY(i, 0.0008 + 0.0034 * Math.max(0, r - 0.45) ** 1.5 * (1 + 0.5 * Math.sin(Math.atan2(z, x) * 5 + 1)) + 0.0005 * Math.sin(x * 6 + z * 4) * Math.sin(z * 7 - x * 2) + 0.0002 * Math.sin(x * 15 + z * 11));
  }
  geo.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ map: tissueTexture(), roughness: 1, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(geo, m));
  g.userData.parts = {};
  return g;
}
