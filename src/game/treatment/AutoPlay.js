// "Just watch": treats the face by itself. An invisible hand picks the next case and
// calls the same pointer functions a player's finger does, so no game rule is bypassed.
import { canSew } from '../tools/NeedleTool.js';
import { sfx } from './sfx.js';

const POINTER = -77;
const FRAME = 1 / 60;

export class AutoPlay {
  constructor(ctl) {
    this.ctl = ctl;
    this.x = 0;
    this.y = 0;
    this.script = this.run();
  }

  update(dt) {
    this.dt = dt || FRAME;
    this.script.next();
  }

  /** Leaves what it does and starts with something else: a gift just filled the face. */
  leave(pause = 0) {
    this.ctl.tools.strip.comeOff?.();
    this.release();
    this.script.return();
    if (pause) this.reach = 0; // the hand is gone
    this.script = this.run(pause);
  }

  /** Hands off for a while: a gift is all over the face. */
  rest(seconds) {
    this.leave(seconds);
  }

  stop() {
    this.release();
    this.script.return();
  }

  /* ---------- the hand ---------- */

  event() {
    return { pointerId: POINTER, pointerType: 'auto', target: this.ctl.el, button: 0, clientX: this.x, clientY: this.y, timeStamp: performance.now() };
  }

  press(b) {
    this.toCase(b);
    this.isDown = true;
    this.ctl.onPointerDown(this.event());
  }

  moveTo(x, y) {
    this.x = x;
    this.y = y;
    this.ctl.onPointerMove(this.event());
  }

  release() {
    if (!this.isDown) return;
    this.isDown = false;
    this.ctl.onPointerUp(this.event());
  }

  /** Where a case is on the screen, and its size there in pixels. */
  spot(b) {
    const { ctl } = this;
    const r = ctl.el.getBoundingClientRect();
    const q = b.pos.clone().project(ctl.camera);
    return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height, r: b.r / ctl.worldPerPx(b.pos) };
  }

  toCase(b) {
    const s = this.spot(b);
    this.x = s.x;
    this.y = s.y;
  }

  /** 1, or less while many viewers wait: shorter ways and pauses. */
  get pace() {
    return 1 - 0.42 * this.ctl.hurry;
  }

  /* ---------- the script: one step per frame ---------- */

  * wait(seconds) {
    seconds *= this.pace;
    for (let t = 0; t < seconds; t += this.dt) yield;
  }

  /** Runs step(t) every frame until done() or the time is up. */
  * until(done, limit, step) {
    for (let t = 0; t < limit && !done(); t += this.dt) {
      step?.(t);
      yield;
    }
  }

  /**
   * The hand between two cases: it stays in view, draws back a little and glides to the next one, so the tool doesn't
   * vanish after every pop. Without a case it only draws back.
   */
  * glide(b, seconds, film = false) {
    const { ctl } = this;
    seconds *= this.pace;
    // from one spot to the one beside it the camera stays close; now and then, and on the way across the face, it goes back
    this.shots = (this.shots || 0) + (film ? 1 : 0);
    const wide = film && (!this.lastAt || this.lastAt.distanceTo(b.pos) > 0.022 * ctl.scale || this.shots % 3 === 0);
    if (film) { ctl.film(b, wide ? 'wide' : 'close'); this.lastAt = b.pos.clone(); }
    let close = !wide;
    const from = { x: this.x, y: this.y };
    const w = this.ctl.el.getBoundingClientRect().height;
    this.reach = (from.x || from.y) && (b || this.reach) ? 1 : 0; // out of sight it stays out of sight until the next case
    for (let t = 0; t < seconds; t += this.dt) {
      const k = Math.min(1, (t + this.dt) / seconds);
      if (film && !close && k > 0.4) { close = true; ctl.film(b, 'close'); }
      const e = k * k * (3 - 2 * k);
      const away = b ? Math.sin(Math.PI * Math.min(1, k * 1.04)) * 0.055 : e * 0.03;
      const to = b ? this.spot(b) : from;
      if (this.reach) this.moveTo(from.x + (to.x - from.x) * e + w * away * 0.8, from.y + (to.y - from.y) * e + w * away);
      else if (b) { this.reach = 1; this.moveTo(to.x + w * 0.1, to.y + w * 0.12); from.x = this.x; from.y = this.y; }
      yield;
    }
  }

  /** Small circles over a patch, from the middle out and back. */
  circle(b, t, size = 0.7) {
    const s = this.spot(b);
    const r = Math.max(8, s.r * size) * (0.5 - 0.5 * Math.cos(t * 1.7));
    this.moveTo(s.x + Math.cos(t * 5) * r, s.y + Math.sin(t * 5) * r);
  }

  * run(pause = 0) {
    const { ctl } = this;
    for (let t = 0; t < pause; t += this.dt) yield;
    while (true) {
      yield* this.glide(null, 0.4);
      const holes = ctl.holes().length;
      const spots = ctl.blemishes.some((b) => !b.done);
      if (holes && (!spots || holes >= 9)) {
        yield* this.wipeUp();
        yield* this.care(spots ? 4 : holes);
      }
      const next = ctl.blemishes.some((b) => !b.done) && ctl.nextCase();
      if (!next) {
        if (this.lastAt) { this.lastAt = null; ctl.wholeFace(0); } // nothing to do: the whole face
        this.reach = 0;
        continue;
      }
      const b = ctl.blemishes.find((x) => x.id === next.id);
      // most blackheads are squeezed out between the cotton buds, so the whole plug is seen; the vacuum takes the others
      const squeezed = !b.mini && b.typeId === 'blackhead' && (this.heads = (this.heads || 0) + 1) % 3 !== 0;
      const tool = squeezed ? 'swabs' : next.tool;
      if (ctl.tool !== tool) {
        ctl.setTool(tool);
        ctl.emit({ type: 'toolSwitch', tool });
      }
      yield* this.glide(b, b.mini ? 0.7 : 1.35, true); // the camera comes along
      if (b.mini) { this.press(b); this.release(); yield* this.wait(0.35); if (b.done) continue; } // one touch
      // a packed nose takes a minute: when others wait, it goes on after them
      const tries = b.cyst ? 9 : b.field && ctl.blemishes.some((x) => x !== b && !x.done) ? 1 : 3;
      for (let i = 0; i < tries && !b.done; i++) {
        const how = squeezed ? this.squeeze : this[b.def.interaction]; // a big cyst goes on with another tool after each step
        if (!how) break;
        if (b.cyst && ctl.tool !== b.def.tools[0]) { ctl.setTool(b.def.tools[0]); ctl.emit({ type: 'toolSwitch', tool: b.def.tools[0] }); yield* this.wait(0.5); }
        if (!b.hairs && b.def.interaction !== 'cut') ctl.film(b, 'creep');
        yield* how.call(this, b);
        this.release();
        yield* this.glide(b.done ? null : b, 0.3);
      }
      if (b.done && b.paste) { yield* this.clearAway(b); yield* this.soothe(b); }
      if (b.done && b.field && b.open) yield* this.polish(b);
    }
  }

  /** The big one is out: a look at the pile, then the tissue takes it off in one go, before the camera leaves. */
  * clearAway(b) {
    const { ctl } = this;
    const from = this.y;
    // a crowd is waiting: a short look is enough, the pile and the hole go by themselves (soothe). The tissue comes now and then
    const quick = ctl.hurry >= 1 && (this.piles = (this.piles || 0) + 1) % 4 !== 1;
    yield* this.until(() => !b.paste?.moving, quick ? 1.4 : 3.2, () => { this.moveTo(this.x, Math.min(from + this.ctl.el.getBoundingClientRect().height * 0.09, this.y + 60 * this.dt)); });
    yield* this.wait(0.7);
    if (quick || !b.paste || b.paste.fade) return;
    ctl.setTool('tissue');
    ctl.emit({ type: 'toolSwitch', tool: 'tissue' });
    const pile = { pos: b.paste.mid(b.pos.clone()), normal: b.normal, r: b.r };
    yield* this.glide(pile, 0.8);
    if (!b.paste || !this.spot(pile)) return;
    this.press(pile);
    const a = this.spot(b);
    const z = this.spot(pile);
    const w = Math.max(14, z.r * 1.2);
    // over the pile first, then around the hole and off to the side
    yield* this.until(() => false, 1.7, (t) => {
      const k = Math.min(1, Math.max(0, t - 0.5) / 0.8);
      const e = k * k * (3 - 2 * k);
      this.moveTo(z.x + (a.x - z.x) * e + Math.sin(t * 7) * w, z.y + (a.y - z.y) * e + Math.cos(t * 3.5) * w * 0.4);
    });
    this.release();
    yield* this.glide(null, 0.3);
    yield* this.wait(1.2); // what it took off
  }

  /** The big hole that is left: cold cotton on it until it has closed, and a look at the smooth skin. */
  * soothe(b) {
    const { ctl } = this;
    if (!b.open) return;
    if (ctl.hurry > 0.4 || ctl.blemishes.filter((x) => !x.done).length >= 8) { b.selfHeal = 0.9; return; } // many are waiting: it closes by itself
    // every third one is sewn closed instead
    this.big = (this.big || 0) + 1;
    const tool = this.big % 3 === 0 && canSew(b) ? 'needle' : 'cotton';
    if (tool === 'needle') yield* this.until(() => !ctl.hauls.length, 2.5); // the tissue is out of the way first
    ctl.setTool(tool);
    ctl.emit({ type: 'toolSwitch', tool });
    ctl.film(b, 'close');
    yield* this.glide(b, 0.7);
    this.press(b);
    if (tool === 'needle') {
      yield* this.until(() => !b.open, 7);
      this.release();
      this.reach = 0;
      yield* this.wait(1.6); // the neat line
      return;
    }
    yield* this.until(() => !b.open, 4, (t) => this.circle(b, t, 0.5));
    this.release();
    this.reach = 0; // the hand is gone
    yield* this.until(() => !ctl.hauls.length, 2);
    yield* this.wait(0.9);
  }

  /** The tissue first, when a few strands or some blood lie around. */
  * wipeUp() {
    const { ctl } = this;
    for (let round = 0; round < 3; round++) {
      const loose = ctl.yard.items.filter((it) => it.state === 'lie' && it.owner);
      const bleeding = ctl.blood.list.filter((x) => x.left > 0.5 && !x.fade);
      if (loose.length + bleeding.length * 2 < 3) return;
      const b = bleeding[0]?.b || loose[0].owner;
      ctl.setTool('tissue');
      ctl.emit({ type: 'toolSwitch', tool: 'tissue' });
      yield* this.glide(b, 1.2, true);
      this.press(b);
      const size = b.field ? 0.9 : 2.2;
      yield* this.until(() => false, b.field ? 4 : 1.7, (t) => {
        const s = this.spot(b);
        this.moveTo(s.x + Math.sin(t * 5) * s.r * size, s.y + s.r * size * 0.6 * Math.sin(t * 1.9) + t * 8);
      });
      this.release();
      yield* this.wait(2.6);
    }
  }

  /** Closes a few holes in a row, with the cleanser one time and the serum the next. */
  * care(count) {
    const { ctl } = this;
    this.serum = !this.serum;
    const tool = this.serum ? 'serum' : 'cleanser';
    ctl.setTool(tool);
    ctl.emit({ type: 'toolSwitch', tool });
    for (let i = 0; i < count; i++) {
      const next = ctl.nextHole();
      if (!next) return;
      const b = ctl.blemishes.find((x) => x.id === next.id);
      yield* (b?.open ? this.glide(b, i ? 0.9 : 1.2, true) : this.wait(0.3));
      if (!b?.open) continue;
      if (b.field) { yield* this.cool(b); ctl.setTool(tool); ctl.emit({ type: 'toolSwitch', tool }); yield* this.wait(0.4); continue; }
      this.press(b);
      yield* this.until(() => !b.open, 3.5, (t) => this.circle(b, t, 0.8));
      yield* this.wait(0.15);
      this.release();
    }
  }

  /** Where a pore of a packed nose is on the screen, and whether it can be seen from here. */
  pore(x) {
    const { ctl } = this;
    const r = ctl.el.getBoundingClientRect();
    const q = x.p.clone().applyMatrix4(ctl.faceMesh.matrixWorld);
    const see = ctl.camera.position.clone().sub(q).normalize().dot(x.n.clone().transformDirection(ctl.faceMesh.matrixWorld)) > 0.12;
    q.project(ctl.camera);
    return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height, see };
  }

  /** The nose is empty: what still lies on it is wiped off, the cold cotton closes the pores, and then a good look at the clean nose. */
  * polish(b) {
    const { ctl } = this;
    const use = (tool) => { ctl.setTool(tool); ctl.emit({ type: 'toolSwitch', tool }); };
    ctl.film(b, 'close');
    yield* this.glide(null, 0.6);
    if (ctl.yard.items.filter((it) => it.state === 'lie' && it.owner === b).length > 5) {
      use('tissue');
      yield* this.glide(b, 0.7);
      this.press(b);
      yield* this.until(() => false, 2.6, (t) => {
        const s = this.spot(b);
        const k = t / 2.6;
        this.moveTo(s.x + Math.sin(t * 6) * s.r * 0.9, s.y + s.r * (0.7 - 2.1 * k));
      });
      this.release();
      yield* this.wait(0.3);
      yield* this.until(() => !ctl.hauls.length, 3.6); // what it took off
    }
    yield* this.cool(b);
    if (b.open) return;
    // the clean, shiny nose
    this.reach = 0; // the hand is gone
    yield* this.wait(0.35);
    ctl.film(b, 'creep');
    for (let i = 0; i < 5; i++) {
      // a sparkle here and there along the nose
      const x = b.field.pores[Math.floor(Math.random() * b.field.pores.length)];
      ctl.fx.sparkle(x.p.clone().applyMatrix4(ctl.faceMesh.matrixWorld), b.normal, 1, b.r * 0.2, 0xffffff);
      sfx.play('milestone', { volume: 0.3, rate: 0.85 + i * 0.09, gap: 0 });
      yield* this.wait(i ? 0.14 : 0.3);
    }
    yield* this.wait(1.5);
  }

  /** A whole nose of open pores: the cold cotton goes from one open pore to the next until all of them are closed. */
  * cool(b) {
    const { ctl } = this;
    ctl.setTool('cotton');
    ctl.emit({ type: 'toolSwitch', tool: 'cotton' });
    yield* this.glide(b, 0.5);
    this.press(b);
    const w = ctl.el.getBoundingClientRect().height;
    let goal = null;
    yield* this.until(() => !b.open, 9, () => {
      if (!goal || (goal.x.cold || 0) > 0.55) {
        let best = 1e9;
        goal = null;
        for (const x of b.field.pores) {
          if (!x.done || (x.cold || 0) > 0.3) continue;
          const s = this.pore(x);
          const d = Math.hypot(s.x - this.x, (s.y - this.y) * 1.4); // from side to side rather than up and down
          if (s.see && d < best) { best = d; goal = { x, s }; }
        }
      }
      if (!goal) return;
      const dx = goal.s.x - this.x;
      const dy = goal.s.y - this.y;
      const d = Math.hypot(dx, dy);
      const go = Math.min(d, w * 0.34 * this.dt);
      if (d > 0.5) this.moveTo(this.x + (dx / d) * go, this.y + (dy / d) * go);
    });
    this.release();
    if (b.open) b.selfHeal = 0.7; // the pores it couldn't reach from here close by themselves
    yield* this.wait(0.3);
  }

  /* ---------- one way of working for each kind ---------- */

  * pull(b) {
    this.press(b);
    yield* this.wait(0.5);
    const arrow = this.ctl.screenDir(b.pos, b.pullDir, b.pullDir.clone());
    const { x, y } = this;
    yield* this.until(() => b.done, 2.6, (t) => this.moveTo(x + arrow.x * t * 85, y + arrow.y * t * 85));
  }

  * pressure(b) {
    const { ctl } = this;
    const tool = ctl.tools[ctl.tool];
    const zone = tool.zone(b, ctl.upgrade('extractor'));
    this.press(b);
    yield* this.until(() => b.done, 14, () => {
      if (this.isDown && b.pressure > zone[1] - 0.05) this.release();
      else if (!this.isDown && b.pressure < zone[0] + 0.03) this.press(b);
    });
  }

  * squeeze(b) {
    this.press(b);
    yield* this.until(() => b.done || (b.cyst && b.cyst.step !== 'squeeze'), b.cyst ? 14 : 7);
  }

  * suction(b) {
    this.press(b);
    yield* this.until(() => b.done, 9, (t) => this.circle(b, t));
  }

  * scrub(b) {
    this.press(b);
    yield* this.until(() => b.done, 9, (t) => this.circle(b, t));
  }

  * patch(b) {
    const { patch } = this.ctl.tools;
    if (!patch.on.has(b)) {
      this.press(b);
      this.release();
    }
    yield* this.until(() => !patch.on.has(b) || patch.on.get(b).t >= 1, 5);
    yield* this.wait(0.4);
    this.press(b);
    const { x, y } = this;
    yield* this.until(() => b.done, 3, (t) => this.moveTo(x + t * 70, y - t * 30));
  }

  * strip(b, once = false, other = null) {
    const { strip } = this.ctl.tools;
    this.press(b);
    if (!strip.sheet && other) { this.release(); yield; this.press(other); } // it didn't stick there: the middle of the nose, then
    if (!strip.sheet) return;
    yield* this.until(() => strip.phase === 'ready', 4);
    yield* this.wait(0.3);
    this.release();
    this.press(b);
    const { x, y } = this;
    yield* this.until(() => b.done || (once && strip.phase === 'none'), 6, (t) => this.moveTo(x + Math.sin(t * 2.2) * 60, y + (1 - Math.cos(t * 1.1)) * 35));
    if (strip.sheet) { strip.comeOff(); this.release(); yield* this.until(() => !strip.sheet, 3); }
  }

  /** A packed nose: glide the loop along the pores, clear up with the vacuum, then a strip for the rest. */
  * pores(b) {
    const { ctl } = this;
    const { field } = b;
    const use = (tool) => { ctl.setTool(tool); ctl.emit({ type: 'toolSwitch', tool }); };
    const px = (x) => this.pore(x);
    // a pore the tool went over without getting it is left for the next tool, or the hand would wait there for good
    let missed = new Set();
    const before = field.out;
    const tour = function* tour(speed, seconds, list) {
      let goal = null;
      let from = null;
      let t = 0;
      missed = new Set();
      while (t < seconds && !b.done) {
        t += this.dt;
        if (!goal) {
          let best = 1e9;
          for (const x of list()) {
            if (missed.has(x)) continue;
            const s = px(x);
            const d = Math.hypot(s.x - this.x, (s.y - this.y) * 1.5);
            if (s.see && d < best) { best = d; goal = s; from = x; }
          }
          if (!goal) return;
        }
        const dx = goal.x - this.x;
        const dy = goal.y - this.y;
        const d = Math.hypot(dx, dy);
        const go = speed * this.dt;
        if (d <= go) { this.moveTo(goal.x, goal.y); missed.add(from); goal = null; } else this.moveTo(this.x + (dx / d) * go, this.y + (dy / d) * go);
        yield;
      }
    };
    const full = () => field.pores.filter((x) => !x.done);
    const loose = () => ctl.yard.items.filter((it) => it.state === 'lie');
    // where most of the full pores are: the view turns there, and the strip goes on there
    const place = () => {
      const list = full();
      const pos = b.pos.clone().set(0, 0, 0);
      const normal = pos.clone();
      for (const x of list) { pos.add(x.p); normal.add(x.n); }
      const near = list.length && list.reduce((a, x) => (x.p.distanceTo(pos) < a.p.distanceTo(pos) ? x : a), (pos.multiplyScalar(1 / list.length), list[0]));
      if (!near) return b;
      normal.addScaledVector(near.n, list.length * 0.5).transformDirection(ctl.faceMesh.matrixWorld);
      return { pos: near.p.clone().applyMatrix4(ctl.faceMesh.matrixWorld), normal, r: b.r, get done() { return b.done; } };
    };
    // every other nose starts with the spatula: rows of plugs at once
    this.noses = (this.noses || 0) + 1;
    const first = this.noses % 2 ? 'extractor' : 'spatula';
    use(first);
    if (field.out > field.total * 0.3) { ctl.film(place(), 'close'); yield* this.wait(1); }
    yield* this.wait(0.3);
    this.press(b);
    if (first === 'spatula') {
      // up and down, a little further to the side each time
      yield* this.until(() => b.done, 13, (t) => {
        const s = this.spot(b);
        const k = Math.min(1, t / 12.5);
        this.moveTo(s.x + s.r * (-0.95 + 1.9 * k), s.y + s.r * (-0.3 + 1.05 * Math.cos(k * Math.PI * 9)));
      });
    } else yield* tour.call(this, 75, 15 * this.pace, full);
    this.release();
    if (b.done) return;
    yield* this.wait(0.5);
    use('vacuum');
    this.press(b);
    yield* tour.call(this, 110, 8 * this.pace, () => (loose().length > 6 ? loose() : full()));
    this.release();
    if (b.done) return;
    yield* this.wait(1.2);
    use('strip');
    yield* this.wait(0.4);
    const rest = place();
    ctl.film(rest, 'close');
    yield* this.wait(0.9);
    yield* this.strip(rest, true, b);
    this.release();
    yield* this.wait(3);
    if (!b.done && (field.out - before < 3 || field.out > field.total * 0.88)) { field.ending = true; yield* this.until(() => b.done, 4); } // the last ones come out by themselves
  }

  /** A big cyst, first step: along the dotted line from its left end. */
  * cut(b) {
    const { cyst } = b;
    const at = (k) => {
      const r = this.ctl.el.getBoundingClientRect();
      const q = cyst.onLine(k, b.pos.clone()).project(this.ctl.camera);
      return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height };
    };
    const s = at(-1);
    this.x = s.x;
    this.y = s.y;
    this.ctl.onPointerMove(this.event());
    this.isDown = true;
    this.ctl.onPointerDown(this.event());
    yield* this.until(() => cyst.step !== 'cut', 4, (t) => { const q = at(Math.min(1, -1 + t * 1.3)); this.moveTo(q.x, q.y); });
    this.release();
    yield* this.wait(0.5);
  }

  /** The last step: the sac comes out upward, slowly. */
  * sac(b) {
    this.press(b);
    const { x, y } = this;
    yield* this.until(() => b.done, 7, (t) => this.moveTo(x + Math.sin(t * 2) * 10 + t * 14, y - Math.min(240, t * 60)));
    yield* this.wait(1);
  }

  /** Hairs: one after the other, the nearest first. The last ones it can't reach come out by themselves. */
  /** The strip goes where most of the hairs are left. */
  * wax(b) {
    const { ctl } = this;
    const { strip } = ctl.tools;
    ctl.setTool('strip');
    ctl.emit({ type: 'toolSwitch', tool: 'strip' });
    const list = b.hairs.hairs.filter((x) => x.state === 'in');
    const at = (x) => b.hairs.point(x, 0, b.pos.clone()).lerp(b.hairs.point(x, 0.7, b.pos.clone()), 0.7); // over the hairs, not only their roots
    let best = null;
    let most = 0;
    for (const x of list) {
      const p = at(x);
      const n = list.reduce((t, q) => { const o = at(q); return t + (Math.abs(o.x - p.x) < 0.015 * ctl.scale && Math.abs(o.y - p.y) < 0.008 * ctl.scale ? 1 : 0); }, 0);
      if (n > most) { most = n; best = p; }
    }
    if (!best) return;
    const place = { pos: best, normal: b.normal, r: b.r, get done() { return b.done; } };
    yield* this.glide(place, 0.7);
    yield* this.strip(place, true);
    this.release();
    if (strip.sheet) { strip.comeOff(); yield* this.until(() => !strip.sheet, 3); }
    yield* this.wait(b.hairs.left > 9 ? 1.7 : 2.6); // a look at the strip full of hairs
  }

  * pluck(b) {
    const { ctl } = this;
    const { hairs } = b;
    const at = (x) => {
      const r = ctl.el.getBoundingClientRect();
      const q = hairs.point(x, 0.6, b.pos.clone()).project(ctl.camera);
      return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height };
    };
    const tried = new Map();
    let single = 0;
    let strips = 0;
    while (!b.done) {
      // brows and beards: a few one by one, then the wax strip takes the rest in one go
      if (b.def.tools.includes('strip') && single >= (b.typeId === 'beardHair' ? 5 : 7) && hairs.left > 9 && strips < 3) { strips += 1; yield* this.wax(b); if (b.done) return; continue; }
      if (ctl.tool !== 'tweezers') { ctl.setTool('tweezers'); ctl.emit({ type: 'toolSwitch', tool: 'tweezers' }); yield* this.wait(0.4); }
      single += 1;
      let best = null;
      let least = 1e9;
      for (const x of hairs.hairs) {
        if (x.state !== 'in' || (tried.get(x) || 0) > 1) continue;
        const q = at(x);
        const d = Math.hypot(q.x - this.x, q.y - this.y) + (tried.get(x) || 0) * 400;
        if (d < least) { least = d; best = x; }
      }
      if (strips && single > 13) best = null; // the last few come out by themselves
      if (!best) { hairs.ending = true; yield* this.until(() => b.done, 8); return; }
      tried.set(best, (tried.get(best) || 0) + 1);
      const from = { x: this.x, y: this.y };
      yield* this.until(() => false, 0.16, (t) => this.moveTo(from.x + (at(best).x - from.x) * Math.min(1, t / 0.14), from.y + (at(best).y - from.y) * Math.min(1, t / 0.14)));
      const q = at(best);
      this.x = q.x;
      this.y = q.y;
      this.isDown = true;
      ctl.onPointerDown(this.event());
      yield* this.wait(0.08);
      // away from the root, with the hair
      const root = b.pos.clone();
      hairs.point(best, 0, root).project(ctl.camera);
      const r = ctl.el.getBoundingClientRect();
      const dx = q.x - (r.left + ((root.x + 1) / 2) * r.width);
      const dy = q.y - (r.top + ((1 - root.y) / 2) * r.height);
      const l = Math.max(1, Math.hypot(dx, dy));
      yield* this.until(() => best.state !== 'held' && best.state !== 'in', 0.9, (t) => this.moveTo(q.x + (dx / l) * t * 210, q.y + (dy / l) * t * 210));
      yield* this.wait(0.14);
      this.release();
      yield* this.wait(0.08);
    }
  }

  * mask(b) {
    const { ctl } = this;
    const near = () => ctl.blobs.filter((m) => m.kind === 'mask' && m.pos.distanceTo(b.pos) < m.r + b.r);
    if (!near().length) {
      this.press(b);
      yield* this.until(() => b.done, 3.6, (t) => this.circle(b, t, 1));
      this.release();
    }
    yield* this.until(() => near().every((m) => (m.dry || 0) >= 1), 12);
    this.press(b);
    yield* this.until(() => b.done, 7, (t) => this.circle(b, t, 1.2));
  }
}
