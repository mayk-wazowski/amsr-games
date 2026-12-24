// Glow serum. A drop on the hole a pop left cleans it out and closes it. Over the whole face:
// Press to squeeze a golden drop from the dropper,
// keep holding and move to smooth it out. Each zone turns dewy where the serum
// spreads; when all zones are covered the skin gets a soft finishing glow.

import * as THREE from 'three';

export class SerumTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'serum';
    this.active = false;
    this.lastPos = new THREE.Vector3();
    this.speed = 0;
    this.pending = [];
    this.done = false;
    this.glowT = -1;
    this.squeeze = 0;
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit || (this.done && !ctx.holeAt(ctx.hit.point))) return false;
    this.active = true;
    this.onHole = !!ctx.holeAt(ctx.hit.point);
    this.lastPos.copy(ctx.hit.point);
    // the drop falls from the dropper tip and lands a moment later
    const n = ctx.hit.wn.clone();
    const from = ctx.hit.point.clone().addScaledVector(n, 0.018 * ctx.scale);
    ctx.fx.droplets.spawn(from, n.clone().multiplyScalar(-0.09 * ctx.scale), { r: 0.0016 * ctx.scale, life: 0.2, color: 0xffc46b, gravity: 0, stretch: 1.2 });
    this.pending.push({ t: 0.18, hit: { point: ctx.hit.point.clone(), wn: n, face: ctx.hit.face, barycoord: ctx.hit.barycoord?.clone(), uv: ctx.hit.uv } });
    this.squeeze = 1;
    return true;
  }

  move() {}

  up() {
    this.active = false;
  }

  update(dt) {
    const { ctx } = this;
    const parts = ctx.ghostParts('serum');
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const d = this.pending[i];
      d.t -= dt;
      if (d.t <= 0) {
        this.pending.splice(i, 1);
        ctx.addBlob('sheen', d.hit, 0.55, (this.onHole ? 0.005 : 0.008) * ctx.scale, 0.02 * ctx.scale);
        ctx.sfx.play('serumDrop', { volume: 0.7, rate: 0.9 + Math.random() * 0.2, gap: 80 });
        ctx.fx.burst(d.hit.point, d.hit.wn, { count: 4, color: 0xffd28a, speed: 0.02 * ctx.scale, r: 0.0004 * ctx.scale, gravity: -0.1, life: 0.4 });
      }
    }
    if (this.active && ctx.hit) {
      const p = ctx.hit.point;
      if (!this.pending.length) ctx.careAt(p, dt, 'sheen');
      const travel = p.distanceTo(this.lastPos);
      this.speed = this.speed * 0.75 + (travel / Math.max(dt, 1e-3)) * 0.25;
      this.lastPos.copy(p);
      if (travel > 0 && !this.onHole) {
        const move = THREE.MathUtils.clamp(this.speed / (0.05 * ctx.scale), 0, 1);
        // spreading only works where serum has landed
        if (ctx.blobNear('sheen', p, 0.006 * ctx.scale)) {
          ctx.addBlob('sheen', ctx.hit, dt * 1.4 * move * ctx.upgrade('serum').speed, 0.01 * ctx.scale, 0.02 * ctx.scale);
          if (move > 0.2) ctx.sfx.play('serumSpread', { volume: 0.35, rate: 0.9 + Math.random() * 0.2, gap: 320 });
        }
      }
      if (!this.done) {
        const cov = ctx.coverage('sheen');
        ctx.stageProgress('finish', cov);
        if (cov >= 1) this.finish();
      }
    }
    this.squeeze = Math.max(0, this.squeeze - dt * 5);
    if (parts) parts.bulb.scale.set(1 + 0.12 * this.squeeze, 1.5 - 0.25 * this.squeeze, 1 + 0.12 * this.squeeze);
    if (this.glowT >= 0 && ctx.overlay) {
      this.glowT += dt;
      const g = ctx.overlay.uniforms.uPPG.value;
      const k = Math.min(1, this.glowT / 1.6);
      g.z = Math.sin(Math.PI * Math.min(1, k * 1.4)) * 0.6 + 0.6 * k;
      if (k >= 1) this.glowT = -1;
    }
  }

  finish() {
    const { ctx } = this;
    this.done = true;
    this.active = false;
    this.glowT = 0;
    ctx.sfx.play('sparkle', { volume: 0.8, gap: 200 });
    for (const z of ctx.zones) ctx.fx.sparkle(z.pos, z.normal, 14, z.r * 1.2, 0xffe9b8);
    ctx.react('happy', 'Wow, my skin is glowing!');
    ctx.closeAllHoles();
    ctx.stageDone('finish');
  }
}
