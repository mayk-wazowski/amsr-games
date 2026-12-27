// Sounds that follow the hand in Ear and Smile Perfect: louder and livelier the faster it moves, silent while it rests.
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const REST = 0.012; // quieter than this is silence
// a fuller bed with fewer slips over it than Pore Perfect has: here the games add their own pops on top. [louder, how often]
const BED = { strip_peel_loop: [2.4, 0.34], stretch_loop: [1.2, 0.85], squeeze_loop: [2, 0.7], tissue_loop: [1.4, 1] };
const GAP = 0.065; // seconds: a wild hand gets no more small pops than an ear can count
const HOLD = 0.35; // seconds of silence before the sound is let go

export class Touch {
  /** fx: loop(key, id, opts) and stop(key). */
  constructor(fx) {
    this.fx = fx;
    this.on = new Map();
    this.went = {};
    this.time = 0;
  }

  /** One small pop each time the hand has gone about this far: true when one is due. Never evenly spaced. */
  due(key, went, every) {
    const s = (this.went[key] ||= { left: every * Math.random(), next: 0 });
    s.left -= went;
    if (s.left > 0 || this.time < s.next) return false;
    s.next = this.time + GAP * (0.7 + Math.random() * 0.6);
    s.left = every * (0.55 + Math.random() * 0.9);
    return true;
  }

  /** Call it on every frame that the hand does this. level 0 to 1, rate 1 = as made, pan -1 to 1. */
  play(id, level, rate = 1, pan = 0) {
    let s = this.on.get(id);
    if (!s) {
      if (level <= REST) return;
      this.on.set(id, (s = { level: 0, rate, still: 0 }));
    }
    s.want = Math.min(1, Math.max(0, level));
    s.wantRate = rate;
    s.pan = pan;
  }

  /** Once a frame, after the work. Whatever wasn't played this frame fades out. */
  step(dt) {
    this.time += dt;
    for (const [id, s] of this.on) {
      const want = s.want ?? 0;
      s.want = 0;
      // quick to start, a little slower to stop, like something with weight
      s.level = damp(s.level, want, want > s.level ? 22 : 9, dt);
      s.rate = damp(s.rate, s.wantRate, 8, dt);
      s.still = s.level < REST ? s.still + dt : 0;
      if (s.still > HOLD) {
        this.on.delete(id);
        this.fx.stop(id);
      } else this.fx.loop(id, id, { volume: s.level < REST ? 0 : s.level * (BED[id]?.[0] ?? 1), rate: s.rate, pan: s.pan, bits: BED[id]?.[1] ?? true, fresh: true, fadeIn: 0.04 });
    }
  }

  stop() {
    for (const id of this.on.keys()) this.fx.stop(id);
    this.on.clear();
  }
}
