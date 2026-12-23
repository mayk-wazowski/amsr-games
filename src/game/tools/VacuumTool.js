// Pore vacuum. Hold the nozzle on the face and move it over blackheads and
// clogged pores. It only pulls when a real target is under the glass: the LED
// glows teal and plugs lift out and shoot up the nozzle. Parking it on bare
// skin turns the LED amber and, if held there, counts as a small mistake.

import * as THREE from 'three';

const _v = new THREE.Vector3();

export class VacuumTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'vacuum';
    this.active = false;
    this.bare = 0;
    this.cool = 0;
    this.lastPos = new THREE.Vector3();
    this.speed = 0;
    this.onTarget = 0;
    this.ticks = new Map();
    this.loopOn = false;
  }

  down() {
    const { ctx } = this;
    if (!ctx.hit) return false;
    const b = ctx.hover;
    if (b && !b.done && !b.def.tools.includes('vacuum')) {
      ctx.wrongTool(b);
    }
    this.active = true;
    this.bare = 0;
    this.lastPos.copy(ctx.hit.point);
    ctx.sfx.play('vacuumStart', { volume: 0.6, gap: 200 });
    this.loopOn = !!ctx.sfx.loop('vacuumLoop', { volume: 0.5 });
    return true;
  }

  move() {}

  up() {
    if (!this.active) return;
    this.active = false;
    if (this.loopOn) this.ctx.sfx.stopLoop('vacuumLoop');
    this.loopOn = false;
    this.ctx.sfx.play('vacuumStop', { volume: 0.5, gap: 200 });
    for (const b of this.ctx.blemishes) if (b.state === 'working' && b.def.tools.includes('vacuum') && !b.done) b.state = 'active';
  }

  update(dt) {
    const { ctx } = this;
    const ghost = ctx.ghostParts('vacuum');
    let on = 0;
    if (this.active && ctx.hit) {
      const p = ctx.hit.point;
      this.speed = this.speed * 0.8 + (p.distanceTo(this.lastPos) / Math.max(dt, 1e-3)) * 0.2;
      this.lastPos.copy(p);
      const up = ctx.upgrade('vacuum');
      const R = 0.0058 * ctx.scale * up.grace;
      const still = THREE.MathUtils.clamp(1 - this.speed / (0.16 * ctx.scale), 0.35, 1);
      for (const b of ctx.blemishes) {
        if (b.done || !b.def.tools.includes('vacuum')) continue;
        const d = p.distanceTo(b.pos);
        if (b.def.id === 'cloggedPore') {
          const overlap = THREE.MathUtils.clamp((R + b.r - d) / (2 * R), 0, 1);
          if (overlap <= 0) { if (b.state === 'working') b.state = 'active'; continue; }
          on = Math.max(on, overlap);
          b.state = 'working';
          b.inspected = true;
          b.progress = Math.min(1, b.progress + dt * 0.2 * overlap * still * up.speed * ctx.prepBonus);
          b.amount = 1 - b.progress;
          const step = Math.floor(b.progress * 14);
          if (step > (this.ticks.get(b) || 0)) {
            this.ticks.set(b, step);
            ctx.sfx.play('poreTick', { volume: 0.5, rate: 0.9 + Math.random() * 0.3, gap: 60 });
            _v.copy(p).addScaledVector(b.normal, 0.0004 * ctx.scale);
            _v.x += (Math.random() - 0.5) * R;
            _v.y += (Math.random() - 0.5) * R;
            ctx.fx.droplets.spawn(_v, b.normal.clone().multiplyScalar(0.02 * ctx.scale), { r: 0.00035 * ctx.scale, life: 0.5, color: 0x3b2c22, attract: ctx.mouth });
          }
          if (b.progress >= 1) this.finish(b);
        } else {
          const reach = R + b.r;
          if (d > reach) { if (b.state === 'working') b.state = 'active'; continue; }
          const cf = 1 - (d / reach) * 0.6;
          on = Math.max(on, cf);
          b.state = 'working';
          b.inspected = true;
          b.progress = Math.min(1, b.progress + dt * 0.55 * cf * still * up.speed * ctx.prepBonus);
          b.emerge = smooth(0.35, 1, b.progress);
          b.amount = 1 - smooth(0.7, 1, b.progress) * 0.5;
          if (b.progress >= 1) this.finish(b);
        }
      }
      // bare skin
      if (on <= 0) {
        if (this.speed < 0.02 * ctx.scale) this.bare += dt; else this.bare = Math.max(0, this.bare - dt * 2);
        if (this.bare > 0.6) ctx.hint('The vacuum only pulls on blackheads and clogged pores.', 'vac-bare');
        this.cool -= dt;
        if (this.bare > 1.9 && this.cool <= 0) {
          this.bare = 0;
          this.cool = 2.5;
          ctx.flashWarn();
          ctx.mistake('suction', null, 'Too long on bare skin. Keep the nozzle on the dark spots.');
        }
      } else this.bare = 0;
    }
    this.onTarget += ((this.active ? (on > 0 ? 1 : 0.25) : 0) - this.onTarget) * Math.min(1, dt * 10);
    if (ghost) {
      const amber = this.active && on <= 0 && this.bare > 0.6;
      ghost.led.material.emissive.set(amber ? '#ffb347' : '#38d4c0');
      ghost.led.material.emissiveIntensity = 0.3 + 2.2 * this.onTarget;
      ghost.swirl.material.opacity = 0.6 * this.onTarget;
      ghost.swirl.rotation.z += dt * 25 * this.onTarget;
    }
    ctx.showSuction(this.active ? this.onTarget : 0, on > 0);
  }

  finish(b) {
    const { ctx } = this;
    if (b.strand) ctx.fx.fling(b.strand, b.normal.clone().multiplyScalar(0.05 * ctx.scale), ctx.mouth);
    ctx.fx.burst(b.pos, b.normal, { count: 5, color: 0x3a2b1f, speed: 0.03 * ctx.scale, r: b.r * 0.2 });
    ctx.sfx.play('suckPop', { volume: 0.9, rate: 0.9 + Math.random() * 0.2, gap: 40 });
    ctx.fx.sparkle(b.pos, b.normal, 6, b.r * 3);
    b.amount = 0;
    ctx.complete(b, 1);
  }
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
