// Foam cleanser. Held on the hole a pop left, it cleans the gunk out and closes it. It also
// washes the whole face: Rub the sponge over the glowing zones: foam
// builds up in the skin shader with real bubbles on top. Once every zone is
// lathered the foam rinses away on its own, taking the glossy residue and some
// of the redness with it.

import * as THREE from 'three';

const _v = new THREE.Vector3();

export class CleanserTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'cleanser';
    this.active = false;
    this.lastPos = new THREE.Vector3();
    this.speed = 0;
    this.trail = 0;
    this.loopOn = false;
    this.rinsing = -1;
    this.done = false;
    this.wobble = 0;
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit || this.rinsing >= 0) return false;
    this.onHole = !!ctx.holeAt(ctx.hit.point);
    if (this.done && !this.onHole) return false;
    this.active = true;
    this.lastPos.copy(ctx.hit.point);
    ctx.sfx.play('pump', { volume: 0.5, gap: 400 });
    this.loopOn = !!ctx.sfx.loop('latherLoop', { volume: 0.45 });
    return true;
  }

  move() {}

  up() {
    if (!this.active) return;
    this.active = false;
    if (this.loopOn) this.ctx.sfx.stopLoop('latherLoop');
    this.loopOn = false;
  }

  update(dt) {
    const { ctx } = this;
    const parts = ctx.ghostParts('cleanser');
    if (this.active && ctx.hit && this.rinsing < 0) {
      const p = ctx.hit.point;
      const n = ctx.hit.wn;
      const travel = p.distanceTo(this.lastPos);
      this.speed = this.speed * 0.75 + (travel / Math.max(dt, 1e-3)) * 0.25;
      this.lastPos.copy(p);
      const move = THREE.MathUtils.clamp(this.speed / (0.05 * ctx.scale), 0.15, 1);
      if (this.onHole) {
        if (ctx.holeAt(p, 1.4)) ctx.addBlob('foam', ctx.hit, dt * 1.4, 0.0055 * ctx.scale, 0.009 * ctx.scale); // a dab
      } else if (!this.done) ctx.addBlob('foam', ctx.hit, dt * 1.6 * move * ctx.upgrade('cleanser').speed, 0.011 * ctx.scale, 0.019 * ctx.scale);
      ctx.careAt(p, dt, 'foam');
      this.trail += travel;
      while (this.trail > 0.003 * ctx.scale) {
        this.trail -= 0.003 * ctx.scale;
        _v.copy(p);
        _v.x += (Math.random() - 0.5) * 0.016 * ctx.scale;
        _v.y += (Math.random() - 0.5) * 0.016 * ctx.scale;
        ctx.fx.bubbles.spawn(_v, n, (0.0008 + Math.random() * 0.0016) * ctx.scale, 2.5 + Math.random() * 3);
      }
      if (!this.loopOn && travel > 0) ctx.sfx.play('lather', { volume: 0.4, rate: 0.9 + Math.random() * 0.2, gap: 260 });
      // foam lifts the residue it covers
      for (const b of ctx.blemishes) {
        if (b.residue > 0 && b.pos.distanceTo(p) < 0.014 * ctx.scale) b.residue = Math.max(0, b.residue - dt * 1.2);
      }
      if (!this.done) {
        const cov = ctx.coverage('foam');
        ctx.stageProgress('clean', cov);
        if (cov >= 1) this.rinse();
      }
    }
    if (parts) {
      this.wobble += dt * (this.active ? 14 : 2);
      parts.sponge.scale.set(1 + 0.04 * Math.sin(this.wobble), 1 - 0.06 * Math.sin(this.wobble) * (this.active ? 1 : 0.2), 1);
    }
    if (this.rinsing >= 0) {
      this.rinsing += dt;
      const k = Math.min(1, this.rinsing / 1.4);
      ctx.fadeBlobs('foam', 1 - k);
      if (ctx.overlay) {
        const g = ctx.overlay.uniforms.uPPG.value;
        g.x = Math.max(g.x, 0.9 * Math.sin(Math.PI * Math.min(1, k * 1.2)));
      }
      // water running down
      if (Math.random() < 0.6 && k < 0.8) {
        const z = ctx.zones[Math.floor(Math.random() * ctx.zones.length)];
        if (z) {
          _v.copy(z.pos);
          _v.x += (Math.random() - 0.5) * z.r * 1.5;
          _v.y += (Math.random() - 0.3) * z.r;
          ctx.fx.droplets.spawn(_v, new THREE.Vector3(0, -0.02, 0.01).multiplyScalar(ctx.scale), { r: 0.0012 * ctx.scale, life: 0.9, color: 0xeaf6ff, gravity: -0.25 * ctx.scale, stretch: 1 });
        }
      }
      if (k >= 1) {
        this.rinsing = -1;
        this.done = true;
        ctx.removeBlobs('foam');
        for (const b of ctx.blemishes) {
          b.residue = 0;
          if (b.done) b.redness *= 0.5;
        }
        ctx.closeAllHoles();
        ctx.sfx.play('sparkle', { volume: 0.5, gap: 200 });
        for (const z of ctx.zones) ctx.fx.sparkle(z.pos, z.normal, 6, z.r);
        ctx.react('happy', 'So fresh!');
        ctx.stageDone('clean');
      }
    }
  }

  rinse() {
    const { ctx } = this;
    this.up();
    this.rinsing = 0;
    ctx.fx.bubbles.popAll(1.0);
    ctx.sfx.play('rinse', { volume: 0.8, gap: 400 });
  }
}
