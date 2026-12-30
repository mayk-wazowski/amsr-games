// The boss on the face (boss.js has its health): one giant pimple as big as fits, that swells, reddens and splits open as
// it gets weaker, shakes at the end and goes with one huge pop. It is an ordinary giant pimple of the game with `boss`
// on it, so every tool that squeezes works on it; the game asks frame() how it looks and lets it live while `holds`.
import { Vector3 } from 'three';

const SIZE = 3.1; // next to an ordinary giant one
const PLACES = ['forehead', 'leftCheek', 'rightCheek'];
const SQUEEZE = 0.233; // of its progress a second: how fast the cotton buds work on a giant one with nobody helping
const SHAKE = 1.7; // seconds it trembles before it goes
const LOOK = 3.4; // seconds to look at what is left before the next ones land
const TRIES = 6; // free places looked for, half a second apart, before the face is made ready again
const CREAM = 0xf3e2b0;
const _p = new Vector3();
const _n = new Vector3();

export class BossFight {
  /** c: the treatment controller. giveBack(spots): what made way for it goes to the front of the line again. */
  constructor(c, boss, { giveBack = () => {} } = {}) {
    Object.assign(this, { c, boss, giveBack, b: null, phase: 'place', t: 0, tries: 0, shown: 0, jolt: 0, last: 0, thump: 0 });
    this.face = c.faceMesh;
  }

  /** The face it is on is still there. */
  canGoOn() {
    return !!this.c.ready && this.c.faceMesh === this.face && (!this.b || this.c.blemishes.includes(this.b));
  }

  /** It is never over before its health is gone. */
  get holds() {
    return this.phase !== 'gone';
  }

  /** The small spots make way, and it rises where there is most room. True when it stands. */
  place(layer) {
    const { c } = this;
    if (c.stroke && !c.auto && this.t < 4) return false; // the player is in the middle of a pop: that one first
    if (!this.cleared) {
      this.cleared = true;
      c.auto?.leave(0.6);
      const off = c.blemishes.filter((b) => !b.done && !b.field && !b.hairs && !b.cyst);
      for (const b of off) {
        if (b.out) c.yard?.fade([b.out], 3); // what was half out goes with it
        b.out = null;
        c.fx.sparkle(b.pos, b.normal, 3, b.r * 1.5);
        Object.assign(b, { state: 'done', healed: 1, popT: 99 }); // off the face without a pop
      }
      if (off.length) this.giveBack(off);
      c.closeAllHoles?.();
    }
    const area = PLACES[this.tries % PLACES.length];
    this.tries += 1;
    const before = c.blemishes.length;
    if (!layer.addLiveSpot([{ type: 'giantPimple', area, count: 1, boss: true, size: Math.max(1.5, SIZE - 0.3 * Math.floor(this.tries / PLACES.length)) }]) || c.blemishes.length < before) return false;
    const b = c.blemishes.at(-1);
    this.b = b;
    b.boss = this;
    b.domeH = 0.56; // it stands out much more
    this.rest = { r: b.r, restR: b.restR };
    c.ripple?.(b.pos, b.normal, b.r * 1.3);
    c.fx.sparkle(b.pos, b.normal, 22, b.r * 1.4, 0xffd98a);
    c.sfx.play('stageDone', { volume: 0.5 });
    c.film?.(b, 'close');
    this.next('fight');
    return true;
  }

  next(phase) {
    this.phase = phase;
    this.t = 0;
  }

  /** A hit from the chat or a gift: it jumps, and a little comes out. big: 0..1. */
  hit(big = 0) {
    const { b, c } = this;
    if (!b || this.phase !== 'fight') return;
    this.jolt = Math.min(1, Math.max(this.jolt, 0.35 + 0.65 * big));
    const now = c.time;
    if (now - this.last < (big ? 0.12 : 0.22)) return; // a flood is one long tremble, not a thousand splashes
    this.last = now;
    this.splash(big ? 10 + Math.round(big * 22) : 3, 0.05 + 0.07 * big);
    if (big) c.ripple?.(b.pos, b.normal, b.r * 1.25);
    c.sfx.play(big > 0.4 ? 'popBig' : 'squish', { volume: big ? 0.45 + 0.3 * big : 0.24, rate: 0.72 + Math.random() * 0.2, gap: big ? 120 : 260 });
  }

  splash(count, speed, spread = 0.9) {
    const { b, c } = this;
    _p.copy(b.pos).addScaledVector(b.normal, b.r * 0.5);
    c.fx.burst(_p, b.normal, { count, color: CREAM, speed: speed * c.scale, r: 0.00075 * c.scale, spread, gravity: -0.45, life: 1 });
  }

  /** The skin gives way a little more. */
  crack() {
    const { b, c } = this;
    if (!b) return;
    this.jolt = 1;
    this.splash(26, 0.11);
    c.ripple?.(b.pos, b.normal, b.r * 1.4);
    c.sfx.play('cystOpen', { volume: 0.7, rate: 0.8 });
    c.react?.('wince');
  }

  /** Every frame, asked by the game before it draws the spot: takes in the squeezing and gives it its looks. */
  frame(dt) {
    const { b, boss } = this;
    if (!b) return;
    if (b.done) { // the skin falls back around the hole
      if (!this.rest || this.phase !== 'gone') return;
      const to = 0.62 * this.rest.r;
      const r = b.r + (to - b.r) * Math.min(1, dt * 3);
      b.restR *= r / b.r;
      b.r = r;
      return;
    }
    // the tools push its progress on as with any other one: here that is what the hands did, and nothing is popped by it
    if (this.phase === 'fight' && b.progress > this.shown) boss.squeeze(Math.min(b.progress - this.shown, 0.03) / SQUEEZE);
    const hurt = this.phase === 'fight' ? 1 - boss.left : 1;
    this.look = (this.look ?? hurt) + (hurt - (this.look ?? hurt)) * Math.min(1, dt * 3);
    const k = this.look;
    this.shown = b.progress = 0.1 + 0.6 * k;
    this.jolt = Math.max(0, this.jolt - dt * 2.6);
    this.thump += dt * (3 + 9 * k); // its pulse, faster the weaker it is
    const shake = this.phase === 'shake' ? Math.min(1, this.t / SHAKE) : 0;
    const beat = Math.max(0, Math.sin(this.thump)) ** 6;
    const big = 0.86 + 0.14 * k + 0.02 * beat * k + 0.05 * Math.sin(this.jolt * 9) * this.jolt + shake * (0.08 + 0.025 * Math.sin(this.t * 70));
    b.r = this.rest.r * big;
    b.restR = this.rest.restR * big;
    b.swell = 0.12 + 0.25 * k + 0.35 * this.jolt + 0.35 * shake;
    b.redness = Math.min(1, 0.62 + 0.38 * k);
    const u = b.dome?.material.userData.u;
    if (!u) return;
    u.uCrack.value = Math.max(0, (k - 0.12) / 0.88) * (1 + 0.25 * shake);
    u.uHeadStart.value = 0.62 - 0.2 * k;
  }

  /** The huge pop. */
  burst() {
    const { b, c } = this;
    this.next('gone');
    this.splash(90, 0.3, 1.1);
    c.sfx.play('popGiant', { volume: 1, rate: 0.82, gap: 0 });
    c.sfx.play('popBig', { volume: 0.9, rate: 0.7, gap: 0 });
    c.complete(b, 1);
    c.ripple?.(b.pos, b.normal, b.r * 1.6);
    c.fx.sparkle(b.pos, b.normal, 40, b.r * 2.4, 0xffe2a0);
    this.after = 0;
  }

  /** Step by step, a few times a second. Returns 'burst' at the moment it pops, 'over' when everything can go on, or null. */
  step(seconds, layer) {
    const { c, boss } = this;
    this.t += seconds;
    if (this.phase === 'place') {
      if (this.t < 0.5 * this.tries) return null;
      if (this.place(layer)) return 'risen';
      if (this.tries >= TRIES * PLACES.length) return 'noroom';
      return null;
    }
    if (this.phase === 'fight') {
      const what = boss.step(seconds);
      if (what === 'crack') this.crack();
      if (what === 'down') {
        this.next('shake');
        c.sfx.play('squish', { volume: 0.8, rate: 0.6, gap: 0 });
        c.film?.(this.b, 'creep');
        return 'down';
      }
      return what;
    }
    if (this.phase === 'shake') {
      this.jolt = Math.max(this.jolt, 0.5);
      if (Math.random() < seconds * 7) this.splash(6, 0.12);
      if (this.t < SHAKE) return null;
      this.burst();
      return 'burst';
    }
    // a few more gushes after the first
    this.after += 1;
    if (this.after < 9 && this.after % 2 === 0) {
      _n.copy(this.b.normal);
      c.fx.burst(_p.copy(this.b.pos).addScaledVector(_n, this.b.r * 0.2), _n, { count: 26 - this.after * 2, color: CREAM, speed: (0.24 - this.after * 0.016) * c.scale, r: 0.0008 * c.scale, spread: 1.1, gravity: -0.5, life: 1.1 });
      c.sfx.play('popJuicy', { volume: 0.7 - this.after * 0.05, rate: 0.75 + Math.random() * 0.15, gap: 0 });
    }
    return this.t >= LOOK ? 'over' : null;
  }

  /** It can't go on here (another face, a new round), or it was sent away. */
  stop() {
    const { b, c } = this;
    if (b && !b.done) {
      this.phase = 'gone';
      Object.assign(b, { state: 'done', healed: 1, popT: 99, boss: null });
      b.paste?.dispose();
      b.paste = null;
      b.pasteGone = true;
      c.auto?.leave(0.3);
    }
    this.b = null;
  }
}
