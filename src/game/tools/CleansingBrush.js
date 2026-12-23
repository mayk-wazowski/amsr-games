// Cleansing brush. Drag the spinning head across oily, flaky, dirty or
// made-up patches; the film clears in blotches under the bristles and leaves a
// trail of foam. It needs movement: holding still barely cleans. Scrubbing a
// raised, sore bump makes the customer wince.

import * as THREE from 'three';

const _v = new THREE.Vector3();

export class CleansingBrush {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'brush';
    this.active = false;
    this.lastPos = new THREE.Vector3();
    this.speed = 0;
    this.spin = 0;
    this.trail = 0;
    this.sore = 0;
    this.cool = 0;
    this.loopOn = false;
    this.strokeAcc = 0;
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    const b = ctx.hover;
    if (b && !b.done && !b.def.tools.includes('brush') && b.def.category !== 'bump') ctx.wrongTool(b);
    this.active = true;
    this.lastPos.copy(ctx.hit.point);
    this.speed = 0;
    this.loopOn = !!ctx.sfx.loop('brushLoop', { volume: 0.45 });
    if (!this.loopOn) ctx.sfx.play('brushStroke', { volume: 0.5, gap: 120 });
    return true;
  }

  move() {}

  up() {
    if (!this.active) return;
    this.active = false;
    if (this.loopOn) this.ctx.sfx.stopLoop('brushLoop');
    this.loopOn = false;
    for (const b of this.ctx.blemishes) if (b.state === 'working' && b.def.tools.includes('brush') && !b.done) b.state = 'active';
  }

  update(dt) {
    const { ctx } = this;
    const parts = ctx.ghostParts('brush');
    let cleaning = false;
    if (this.active && ctx.hit) {
      const p = ctx.hit.point;
      const n = ctx.hit.wn;
      const travel = p.distanceTo(this.lastPos);
      this.speed = this.speed * 0.75 + (travel / Math.max(dt, 1e-3)) * 0.25;
      this.lastPos.copy(p);
      const up = ctx.upgrade('brush');
      const R = 0.0105 * ctx.scale * up.grace;
      const move = THREE.MathUtils.clamp(this.speed / (0.06 * ctx.scale), 0.12, 1);
      for (const b of ctx.blemishes) {
        if (b.done) continue;
        const d = p.distanceTo(b.pos);
        if (b.def.tools.includes('brush')) {
          const overlap = THREE.MathUtils.clamp((R + b.r - d) / (R * 1.2), 0, 1);
          if (overlap <= 0) { if (b.state === 'working') b.state = 'active'; continue; }
          cleaning = true;
          b.state = 'working';
          b.inspected = true;
          b.progress = Math.min(1, b.progress + dt * 0.3 * overlap * move * up.speed * ctx.prepBonus);
          b.amount = 1 - b.progress;
          if (b.progress >= 1) {
            ctx.fx.sparkle(b.pos, b.normal, 14, b.r * 0.8);
            ctx.sfx.play('scrubDone', { volume: 0.7, gap: 100 });
            ctx.complete(b, 1);
          }
        } else if (b.def.category === 'bump' && d < R * 0.7 + b.r && move > 0.3) {
          this.sore += dt;
        }
      }
      this.sore = Math.max(0, this.sore - dt * 0.3);
      this.cool -= dt;
      if (this.sore > 0.45 && this.cool <= 0) {
        this.sore = 0;
        this.cool = 1.6;
        const bump = ctx.blemishes.find((b) => !b.done && b.def.category === 'bump' && b.pos.distanceTo(p) < R + b.r);
        if (bump) bump.redness = Math.min(1, bump.redness + 0.1);
        ctx.flashWarn();
        ctx.mistake('sore', bump || null, 'Ouch, that bump is sore. Brush around it and use the loop.');
      }
      // foam trail
      this.trail += travel;
      const every = (cleaning ? 0.0025 : 0.0045) * ctx.scale;
      while (this.trail > every) {
        this.trail -= every;
        _v.copy(p).addScaledVector(n, 0.0003 * ctx.scale);
        _v.x += (Math.random() - 0.5) * R * 1.4;
        _v.y += (Math.random() - 0.5) * R * 1.4;
        ctx.fx.bubbles.spawn(_v, n, (0.0007 + Math.random() * 0.0012) * ctx.scale, 1.2 + Math.random() * 1.6);
      }
      this.strokeAcc += travel;
      if (!this.loopOn && this.strokeAcc > 0.02 * ctx.scale) {
        this.strokeAcc = 0;
        ctx.sfx.play('brushStroke', { volume: 0.45, rate: 0.9 + Math.random() * 0.2, gap: 140 });
      }
    }
    const target = this.active ? 28 : 0;
    this.spin += (target - this.spin) * Math.min(1, dt * 6);
    if (parts) parts.head.rotation.y += this.spin * dt;
  }
}
