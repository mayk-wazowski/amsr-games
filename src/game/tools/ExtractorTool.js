// Extraction loop. Two feels:
//  - pull (whiteheads, milia, ingrown hairs, blackheads): seat the loop, press,
//    then drag along the arrow. Steady strokes along the arrow fill the ring;
//    sliding sideways or yanking too fast slips (a small, forgiving mistake).
//  - pressure (deep bumps): hold to build pressure, let go to ease off. Keep the
//    needle in the green arc to work the bump loose; too much makes them wince.
// Fictional and cosmetic: a game interaction, not instructions.

import * as THREE from 'three';

const _v2 = new THREE.Vector2();

export class ExtractorTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.id = 'extractor';
    this.t = null; // current target
    this.held = false;
    this.seat = 0;
    this.slip = 0;
    this.idle = 0;
    this.overT = 0;
    this.tug = 0;
    this.inZone = false;
  }

  canTreat(b) {
    return b && !b.done && b.def.tools.includes('extractor');
  }

  down() {
    const { ctx } = this;
    const b = ctx.hover;
    if (this.t && !this.t.done && b === this.t) {
      // pressing again on the same bump continues the work
    } else if (this.canTreat(b)) {
      this.release();
      this.t = b;
      this.slip = 0;
      this.overT = 0;
      b.pressure = b.pressure || 0;
    } else {
      if (b && !b.done) ctx.wrongTool(b);
      else if (ctx.hit && !this.noun) ctx.hint('Centre the loop on a bump, then press and pull.', 'ext-bare');
      return false;
    }
    const b2 = this.t;
    this.held = true;
    this.seat = 0;
    this.idle = 0;
    b2.state = 'working';
    b2.inspected = true;
    ctx.sfx.play(this.cue?.press || 'press', { volume: 0.7, rate: 0.95 + Math.random() * 0.1, gap: 120 });
    ctx.startWork(b2);
    return true;
  }

  move(dx, dy, speedPx) {
    const b = this.t;
    if (!b || !this.held || b.done) return;
    const mode = b.def.interaction === 'pressure' ? 'pressure' : 'pull';
    if (mode !== 'pull' || this.seat < 0.6) return;
    const { ctx } = this;
    const arrow = ctx.screenDir(b.pos, b.pullDir, _v2);
    const along = dx * arrow.x + dy * arrow.y;
    const perp = Math.abs(dx * arrow.y - dy * arrow.x);
    const up = ctx.upgrade('extractor');
    // a thumb has less room than a mouse, so the pull is shorter by touch
    const reach = ctx.pointer.type === 'touch' ? 0.72 : 1;
    const need = (reach * (95 + 28 * b.difficulty * (b.def.id === 'blackhead' ? 0.4 : 1))) / (up.speed * ctx.prepBonus);
    if (along > 0) b.progress = Math.min(1, b.progress + along / need);
    else b.progress = Math.max(0, b.progress + along / (need * 3));
    // slipping: sideways wander or a yank
    const tolerance = up.grace * (b.def.id === 'milia' ? 0.75 : 1);
    this.slip += (perp * 0.011) / tolerance - Math.max(0, along) * 0.004;
    this.slip = Math.max(0, this.slip);
    if (speedPx > 2600 * tolerance) this.slip += 0.5;
    if (this.slip > 1) this.slipped();
    b.lean = Math.min(1, b.progress * 1.3);
    if (along > 0) this.tug = Math.min(1, this.tug + along * 0.05); // the pull is heard as long as the hand moves
    if (b.progress >= 1) this.complete();
  }

  slipped() {
    const b = this.t;
    const { ctx } = this;
    if (this.cue?.slip) ctx.sfx.play(this.cue.slip, { volume: 0.7, gap: 200 });
    this.slip = 0;
    b.progress = Math.max(0, b.progress - 0.14);
    b.redness = Math.min(1, b.redness + 0.08);
    b.quality = Math.max(0.3, b.quality - 0.18);
    ctx.flashWarn();
    ctx.mistake('slip', b, this.noun ? `The ${this.noun} slipped. Pull slowly along the arrow.` : 'The loop slipped. Pull slowly along the arrow.');
  }

  stopLoop() {
    this.tug = 0;
    this.ctx.sfx.unfollow('stretchLoop');
    this.ctx.sfx.unfollow('holdLoop');
  }

  up() {
    this.held = false;
    this.stopLoop();
    const b = this.t;
    if (b && !b.done) {
      b.pressTarget = 0;
      if (b.def.interaction !== 'pressure') b.state = 'active';
    }
  }

  release() {
    this.stopLoop();
    const b = this.t;
    if (b && !b.done) {
      b.state = 'active';
      b.pressTarget = 0;
    }
    this.t = null;
    this.held = false;
  }

  update(dt) {
    const b = this.t;
    const { ctx } = this;
    if (!b) return;
    if (b.done) { this.t = null; return; }
    const mode = b.def.interaction === 'pressure' ? 'pressure' : 'pull';
    const up = ctx.upgrade('extractor');
    if (mode === 'pull') {
      if (this.held) {
        this.seat = Math.min(1, this.seat + dt / 0.28);
        b.pressTarget = 0.35 + 0.65 * this.seat - b.progress * 0.15;
        ctx.sfx.follow('holdLoop', 0.4 * this.seat * (1 - this.tug), 0.95);
        this.tug = Math.max(0, this.tug - dt * 3.5);
        ctx.sfx.follow('stretchLoop', this.tug * (0.5 + 0.5 * b.progress), 0.85 + 0.4 * b.progress);
        this.idle = 0;
      } else {
        this.idle += dt;
        if (this.idle > 1.2) b.progress = Math.max(0, b.progress - dt * 0.12);
        if (this.idle > 2.5 && b.progress <= 0) { this.release(); return; }
      }
      const c = b.def.content;
      b.emerge = c === 'hair' ? smooth(0.12, 1, b.progress) : c === 'pearl' ? smooth(0.6, 1, b.progress) * 0.7 : smooth(0.3, 1, b.progress) * 0.9;
      ctx.showPull(b, this.held ? this.seat : 0);
    } else {
      const zone = this.zone(b, up);
      if (this.held) {
        b.pressure = Math.min(1.05, b.pressure + dt * (0.5 + 0.05 * b.difficulty));
        ctx.sfx.follow('holdLoop', 0.3 + 0.6 * b.pressure, 0.8 + 0.4 * b.pressure);
      } else {
        b.pressure = Math.max(0, b.pressure - dt * 0.75);
        this.idle += dt;
        if (this.idle > 3 && b.pressure <= 0) { this.release(); return; }
      }
      b.pressTarget = b.pressure;
      const inZone = b.pressure >= zone[0] && b.pressure <= zone[1];
      if (inZone) {
        b.progress = Math.min(1, b.progress + dt * 0.26 * up.speed * ctx.prepBonus);
        if (!this.inZone) ctx.sfx.play('squish', { volume: 0.55, rate: 0.9 + b.progress * 0.25, gap: 200 });
      }
      this.inZone = inZone;
      if (b.pressure > zone[1]) {
        this.overT += dt;
        if (this.overT > 0.4) {
          this.overT = 0;
          b.pressure = 0.2;
          b.redness = Math.min(1, b.redness + 0.12);
          b.quality = Math.max(0.3, b.quality - 0.2);
          ctx.flashWarn();
          ctx.mistake('pressure', b, 'Too much pressure. Ease off in the green.');
        }
      } else this.overT = Math.max(0, this.overT - dt);
      b.swell = 0.3 * b.progress;
      b.emerge = smooth(0.55, 1, b.progress) * 0.75;
      ctx.showPressure(b, zone);
      if (b.progress >= 1) this.complete();
    }
  }

  zone(b, up) {
    const w = (0.24 - 0.02 * (b.difficulty - 1)) * up.grace;
    const lo = 0.5;
    return [lo, Math.min(0.97, lo + w)];
  }

  complete() {
    const b = this.t;
    if (!b || b.done) return;
    const { ctx } = this;
    const big = b.def.id === 'deepBump';
    const c = b.def.content;
    const n = b.normal;
    const vel = n.clone().multiplyScalar((big ? 0.11 : 0.09) * ctx.scale).addScaledVector(b.pullDir, 0.06 * ctx.scale);
    if (b.strand) ctx.fx.fling(b.strand, vel);
    if (c === 'sebum') ctx.fx.burst(b.pos.clone().addScaledVector(n, b.r * 0.6), n, { count: big ? 16 : 10, color: 0xefe2b6, speed: 0.08 * ctx.scale, r: b.r * 0.16, spread: 0.7 });
    if (c === 'pearl') ctx.fx.burst(b.pos, n, { count: 4, color: 0xfffaf0, speed: 0.05 * ctx.scale, r: b.r * 0.12 });
    ctx.fx.sparkle(b.pos, n, big ? 16 : 10, b.r * 2.5);
    const cue = c === 'hair' ? this.cue?.pluck || 'hairPull' : c === 'pearl' ? 'pearl' : big ? 'popBig' : b.def.id === 'giantPimple' ? 'popGiant' : b.def.id === 'juicyPimple' ? 'popJuicy' : 'pop';
    ctx.sfx.play(cue, { volume: 1, rate: 0.96 + Math.random() * 0.08, gap: 30 });
    this.stopLoop();
    ctx.complete(b, b.quality);
    this.t = null;
    this.held = false;
  }
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
