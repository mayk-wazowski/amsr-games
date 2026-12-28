// Pore vacuum. Hold the nozzle on the face and move it over blackheads and
// clogged pores. It only pulls when a real target is under the glass: the LED
// glows teal and plugs lift out and shoot up the nozzle. Parking it on bare
// skin turns the LED amber and, if held there, counts as a small mistake.

import * as THREE from 'three';
import { StrandSet } from '../treatment/Strands.js';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _s = new THREE.Vector3();
const PILE = 70; // strands that fit in the glass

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
    this.caught = 0; // strands in the glass
    this.shown = 0;
    this.rest = 0;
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
      on = this.pull(p, R, dt * up.speed);
      for (const b of ctx.blemishes) {
        if (b.done || b.field || !b.def.tools.includes('vacuum')) continue;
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
          b.emerge = smooth(0.2, 0.95, b.progress);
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
    this.fillGlass(dt);
    ctx.showSuction(this.active ? this.onTarget : 0, on > 0);
  }

  /** Loose strands and full pores under the nozzle, a few at a time. Returns how much there is to pull. */
  pull(p, R, dt) {
    const { ctx } = this;
    const field = ctx.packedAt(p, 1.1)?.field;
    const loose = ctx.yard.near(p, R * 1.25, ['lie']);
    for (const b of ctx.blemishes) if (b.paste?.near(p, R) && !b.paste.moving) { b.paste.fade = 1.1; this.caught += 14; ctx.sfx.play('suckPop', { volume: 0.8, rate: 0.8, gap: 200 }); }
    const full = field ? field.near(p, R) : [];
    if (field) { field.b.state = 'working'; field.b.inspected = true; }
    if (!loose.length && !full.length) return field ? 0.3 : 0;
    const plugs = field?.plugs;
    // stuck ones have to be sucked at for a moment before they shoot up
    if (plugs?.hard) for (let i = full.length - 1; i >= 0; i--) if (!field.work(full[i], dt, 0.8)) full.splice(i, 1);
    if (!loose.length && !full.length) { ctx.sfx.play('plugTug', { volume: 0.3, rate: 1.1 + Math.random() * 0.2, gap: 220 }); return 1; }
    this.pace = (this.pace || 0) + dt * (18 + 0.9 * (loose.length + full.length)) * (plugs && full.length ? plugs.pace : 1);
    for (let i = 0; i < 6 && this.pace >= 1; i++) {
      this.pace -= 1;
      // now and then something loose, otherwise the nearest pore: it empties from the middle out
      const x = full.length && (!loose.length || Math.random() < 0.6) ? full.shift() : null;
      let mm = 0;
      if (x) { mm = x.strand?.mm || 0; field.pop(x, 'suck'); } else if (loose.length) {
        const it = loose.shift();
        mm = it.mm;
        ctx.yard.suck([it], ctx.mouth);
      } else break;
      this.caught += 1;
      ctx.sfx.play('poreSuck', { volume: 0.45 + 0.08 * Math.min(4, mm), rate: 1.2 - 0.09 * Math.min(4, mm) + Math.random() * 0.12, gap: 45 });
    }
    this.pace = Math.min(this.pace, 2);
    return 1;
  }

  /** What was pulled in piles up behind the glass, and is tipped out a moment after the vacuum stops. */
  fillGlass(dt) {
    const { ctx } = this;
    const g = ctx.ghosts.vacuum;
    if (!g) return;
    this.rest = this.active ? 0 : this.rest + dt;
    if (this.rest > 1.1 && this.caught) {
      if (this.caught > 25) ctx.sfx.play('vacuumEmpty', { volume: 0.5, gap: 500 });
      this.caught = 0;
    }
    if (!this.pile) {
      if (!this.caught) return;
      this.pile = new StrandSet(PILE, 'low');
      this.pile.mesh.userData.solid = true; // the glass is see-through, what is in it is not
      for (let i = 0; i < PILE; i++) {
        const a = i * 2.4;
        const h = (i / PILE) ** 0.8;
        const r = Math.sqrt(((i * 7) % PILE) / PILE) * (0.0026 + 0.0022 * h);
        _v.set(Math.cos(a) * r, 0.0032 + h * 0.0108, Math.sin(a) * r);
        _n.set((Math.random() - 0.5) * 0.8, 1, (Math.random() - 0.5) * 0.8).normalize();
        _s.set(-Math.sin(a), 0.1, Math.cos(a)).addScaledVector(_n, -(-Math.sin(a) * _n.x + 0.1 * _n.y + Math.cos(a) * _n.z)).normalize();
        this.pile.set(i, _v, _n, _s, 0.0028 + Math.random() * 0.0022, 0.00034 + Math.random() * 0.00016, 0, 1, Math.random(), Math.random() < 0.6 ? 0.9 : 0, Math.random(), 0, ctx.plugs?.color ?? 0.5);
      }
      this.pile.mesh.renderOrder = 1;
      g.add(this.pile.mesh);
    }
    const want = PILE * (1 - Math.exp(-this.caught / 70));
    this.shown += (want - this.shown) * Math.min(1, dt * (want < this.shown ? 7 : 12));
    this.pile.flush(Math.min(PILE, Math.floor(this.shown + 0.3)));
  }

  finish(b) {
    const { ctx } = this;
    if (b.strand) ctx.fx.fling(b.strand, b.normal.clone().multiplyScalar(0.05 * ctx.scale), ctx.mouth);
    ctx.fx.burst(b.pos, b.normal, { count: 5, color: 0x3a2b1f, speed: 0.03 * ctx.scale, r: b.r * 0.2 });
    // it lets go with a pop of its own, not only the slurp: nobody should miss it
    ctx.sfx.play('suckPop', { volume: 1, rate: 0.9 + Math.random() * 0.2, gap: 40 });
    ctx.sfx.play('strandLong', { volume: 0.7, rate: 1.15 + Math.random() * 0.15, gap: 40 });
    ctx.sfx.play('pop', { volume: 0.6, rate: 1.08 + Math.random() * 0.12, gap: 40 });
    ctx.fx.sparkle(b.pos, b.normal, 6, b.r * 3);
    b.amount = 0;
    ctx.complete(b, 1);
  }
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
