// The popping itself: one canvas, fingers, springs and particles. It only draws while something moves.
import { hideGifts } from './sheets.js';
import { backing, pictures, stamp, JELLY, LOOKS } from './draw.js';
import { sound } from './sound.js';
import { buzz } from '../../extras/prefs.js';

const SLIDE = 520; // ms for one sheet to leave and the next to arrive
const GLITTER = ['#ff6fa8', '#ffd23f', '#5cc8ff', '#a77bff', '#7ee0a1', '#ffffff'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => 1 - (1 - t) ** 3;

export class PopEngine {
  /** on: { pop(), toy(icon), cleared(), onward() } onward: a tap on a sheet that is already empty */
  constructor(canvas, on) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.on = on;
    this.fingers = new Map();
    this.bits = [];
    this.toys = [];
    this.now = null; // the sheet in play
    this.old = null; // the sheet sliding away
    this.awake = 0;
    this.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this.box = { x: 0, y: 0, w: 1, h: 1 };
    this.tick = this.tick.bind(this);
    const events = { pointerdown: this.down, pointermove: this.move, pointerup: this.up, pointercancel: this.up, keydown: this.key, blur: this.blur };
    this.off = Object.entries(events).map(([type, fn]) => {
      const run = fn.bind(this);
      canvas.addEventListener(type, run);
      return () => canvas.removeEventListener(type, run);
    });
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.nudge);
    clearTimeout(this.ahead);
    clearTimeout(this.finish);
    this.off.forEach((f) => f());
  }

  // ------------------------------------------------------------ sheets
  build(sheet, theme) {
    const { w, h } = this.box;
    const shape = sheet.layout(w, h);
    shape.bubbles.forEach((b) => Object.assign(b, { popped: 0, press: 0, dx: 0, dy: 0, vx: 0, vy: 0, look: 1 + Math.floor(Math.random() * LOOKS) }));
    return {
      sheet, theme, bubbles: shape.bubbles, r: shape.bubbles[0]?.r || 20,
      back: backing(sheet, theme, shape, w, h, this.scale),
      pics: pictures(sheet, theme, shape.bubbles[0]?.r || 20, this.scale),
      w, h,
    };
  }

  /** Brings in a sheet. `toy` hides that toy in one of its bubbles; `random` puts the gifts where it says. */
  show(sheet, theme, toy, random) {
    clearTimeout(this.finish);
    this.fingers.clear();
    this.old = this.now;
    this.now = this.build(sheet, theme);
    hideGifts(this.now.bubbles, toy, random);
    this.focus = null;
    this.slideAt = this.old ? performance.now() : 0;
    this.toys = [];
    this.bits = [];
    if (this.old) sound.play('peel', { volume: 0.5 });
    this.wake(SLIDE + 100);
    this.remind();
    this.prepare();
  }

  /** Draws the burst bubbles one by one while nothing is happening yet. */
  prepare() {
    clearTimeout(this.ahead);
    const { pics } = this.now;
    const step = () => {
      if (pics.ahead()) this.ahead = setTimeout(step, 30);
    };
    this.ahead = setTimeout(step, this.old ? SLIDE * 0.6 : 60);
  }

  resize(width, height, box) {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    if (this.width === width && this.height === height && this.scale === scale && this.box.y === box.y) return;
    Object.assign(this, { width, height, scale, box });
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    this.old = null;
    this.focus = null;
    if (this.now) {
      // keep what was popped: every new bubble copies the old one nearest to its place
      const was = this.now;
      const over = this.ended === was;
      this.now = this.build(was.sheet, was.theme);
      const near = (all, b, from, to) => all.reduce((best, o) => {
        const d = Math.hypot(o.x / from.w - b.x / to.w, o.y / from.h - b.y / to.h);
        return !best || d < best.d ? { o, d } : best;
      }, null)?.o;
      this.now.bubbles.forEach((b) => {
        const o = near(was.bubbles, b, was, this.now);
        if (o?.popped) Object.assign(b, { popped: 1, jelly: o.jelly });
      });
      was.bubbles.forEach((o) => {
        if (!o.gift || o.popped) return;
        const b = near(this.now.bubbles.filter((n) => !n.popped && !n.gift), o, this.now, was);
        if (b) b.gift = o.gift;
      });
      if (over) this.ended = this.last = this.now; // turning the phone must not finish the same sheet twice
      else this.check();
    }
    this.wake(50);
  }

  get left() {
    return this.now ? this.now.bubbles.reduce((n, b) => n + (b.popped ? 0 : 1), 0) : 0;
  }

  /** The last finished sheet as a picture on its own: full of bubbles, or popped. */
  photo(popped) {
    const s = this.last;
    if (!s) return null;
    const c = document.createElement('canvas');
    c.width = s.back.c.width;
    c.height = s.back.c.height;
    const g = c.getContext('2d');
    g.drawImage(s.back.c, 0, 0);
    g.scale(this.scale, this.scale);
    g.translate(s.back.room, s.back.room);
    for (const b of s.bubbles) {
      stamp(g, popped ? s.pics.flat(b) : s.pics.full(b), b.x, b.y);
      if (popped && b.jelly) stamp(g, s.pics.jelly(JELLY.indexOf(b.jelly)), b.x, b.y);
    }
    return c;
  }

  // ------------------------------------------------------------ fingers
  at(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left - this.box.x, y: e.clientY - r.top - this.box.y };
  }

  get ready() {
    return this.now && !this.paused && (!this.old || performance.now() - this.slideAt > SLIDE * 0.7);
  }

  down(e) {
    if (e.button > 0) return;
    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.focus = null;
    if (this.ended === this.now) this.on.onward?.();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* the finger is already gone */
    }
    const p = this.at(e);
    this.fingers.set(e.pointerId, p);
    this.touch(p.x, p.y, Math.max(this.now?.r * 1.15 || 0, 24));
  }

  move(e) {
    const from = this.fingers.get(e.pointerId);
    if (!from) return;
    const to = this.at(e);
    const reach = Math.max(this.now?.r || 0, 18);
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (reach * 0.6));
    for (let i = 1; i <= steps; i++) this.touch(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, reach);
    this.fingers.set(e.pointerId, to);
  }

  up(e) {
    this.fingers.delete(e.pointerId);
  }

  touch(x, y, reach) {
    if (!this.ready) return;
    let best = null;
    let near = reach;
    for (const b of this.now.bubbles) {
      if (b.popped || b.press) continue;
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < near) {
        near = d;
        best = b;
      }
    }
    if (best) this.press(best);
  }

  /** Arrow keys move a ring between the bubbles that are left; Space or Enter pops. */
  key(e) {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir && e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!this.ready) return;
    const open = this.now.bubbles.filter((b) => !b.popped && !b.press);
    if (!open.length) return;
    const nearest = (list, from, cost) => list.reduce((a, b) => (!a || cost(b, from) < cost(a, from) ? b : a), null);
    const plain = (b, f) => Math.hypot(b.x - f.x, b.y - f.y);
    if (!this.focus) {
      this.focus = open[0];
    } else if (dir) {
      const ahead = open.filter((b) => b !== this.focus && (b.x - this.focus.x) * dir[0] + (b.y - this.focus.y) * dir[1] > this.now.r * 0.5);
      this.focus = nearest(ahead, this.focus, (b, f) => Math.hypot(b.x - f.x, b.y - f.y) + Math.abs(dir[0] ? b.y - f.y : b.x - f.x) * 2) || this.focus;
    } else if (!this.focus.popped && !this.focus.press) {
      const was = this.focus;
      this.press(was);
      this.focus = nearest(open.filter((b) => b !== was), was, plain);
    }
    this.wake(50);
  }

  blur() {
    this.focus = null;
    this.wake(50);
  }

  // ------------------------------------------------------------ popping
  press(b) {
    b.press = performance.now();
    this.wake(this.now.sheet.hold + 60);
    if (this.now.sheet.hold > 100) sound.play('squeeze', { volume: 0.35, rate: 1.1 });
    if (!this.now.sheet.hold) this.pop(b);
  }

  pop(b) {
    const { sheet, r, bubbles } = this.now;
    const t = performance.now();
    b.popped = t;
    b.press = 0;
    const pan = clamp((this.box.x + b.x) / this.width, 0, 1) * 1.2 - 0.6;
    sound.play(sheet.id === 'tiny' ? 'small' : 'pop', { rate: sheet.pitch, volume: sheet.id === 'tiny' ? 0.6 : 0.8, pan });
    buzz(sheet.id === 'giant' ? 18 : 8);
    if (!this.calm) {
      for (const n of bubbles) {
        // the bubbles around it get a little shove
        const d = Math.hypot(n.x - b.x, n.y - b.y);
        if (n === b || d > r * 4.6) continue;
        const push = (1 - d / (r * 4.6)) * r * 0.028;
        n.vx += ((n.x - b.x) / d) * push;
        n.vy += ((n.y - b.y) / d) * push;
      }
    }
    if (b.gift) this.open(b, pan);
    this.wake(700);
    this.on.pop();
    this.remind();
    this.check();
  }

  /** What was inside. */
  open(b, pan) {
    const { r } = this.now;
    if (b.gift.type === 'glitter') {
      sound.play('glitter', { volume: 0.45, rate: 1.1, pan });
      this.sprinkle(b.x, b.y, this.calm ? 8 : 34, r);
    } else if (b.gift.type === 'jelly') {
      sound.play('jelly', { volume: 0.8, pan });
      b.jelly = JELLY[b.gift.hue];
      const n = this.calm ? 0 : 7;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 0.05 + Math.random() * 0.12;
        this.bits.push({ x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.08, size: r * (0.1 + Math.random() * 0.13), color: b.jelly, drop: true, spin: 0, turn: 0, age: 0, life: 520 });
      }
      this.wake(900);
    } else {
      sound.play('toy', { volume: 0.7 });
      this.sprinkle(b.x, b.y, this.calm ? 0 : 16, r);
      this.toys.push({ icon: b.gift.icon, x: b.x, y: b.y, at: performance.now() });
      this.on.toy(b.gift.icon);
      this.wake(TOY_TIME + 50);
    }
  }

  sprinkle(x, y, n, r) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.06 + Math.random() * 0.28;
      this.bits.push({
        x: x + Math.cos(a) * r * 0.4, y: y + Math.sin(a) * r * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.14,
        size: 3 + Math.random() * 5, color: GLITTER[i % GLITTER.length], spin: Math.random() * 6, turn: (Math.random() - 0.5) * 0.02, age: 0, life: 800 + Math.random() * 600,
      });
    }
    if (n) this.wake(1450);
  }

  check() {
    if (this.left || this.ended === this.now) return;
    this.ended = this.last = this.now;
    clearTimeout(this.nudge);
    sound.play('done', { volume: 0.45 });
    const { w, h, r } = this.now;
    if (!this.calm) for (let i = 0; i < 5; i++) this.sprinkle(w * (0.15 + 0.175 * i), h * (0.3 + 0.12 * (i % 2)), 12, r);
    // a toy still flying gets its moment first
    this.finish = setTimeout(() => this.on.cleared(), this.toys.length ? TOY_TIME : 900);
  }

  /** When only a few are left and hard to spot, they wiggle. */
  remind() {
    clearTimeout(this.nudge);
    this.nudge = setTimeout(() => {
      const open = this.now?.bubbles.filter((b) => !b.popped) || [];
      if (!open.length) return;
      if (open.length <= 6 && !this.paused) {
        open.forEach((b) => { b.wiggle = performance.now(); });
        this.wake(650);
      }
      this.remind();
    }, 2400);
  }

  // ------------------------------------------------------------ drawing
  wake(ms) {
    this.awake = Math.max(this.awake, performance.now() + ms);
    if (!this.frame && !this.dead) {
      this.then = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  tick() {
    const t = performance.now();
    const dt = Math.min(34, t - this.then);
    this.then = t;
    this.frame = 0;
    if (this.now) {
      const { hold } = this.now.sheet;
      for (const b of this.now.bubbles) if (b.press && t - b.press >= hold) this.pop(b);
    }
    this.draw(t, dt);
    // a pop in this frame has already asked for the next one: asking again would draw everything twice, three times, ... with every pop
    if (!this.frame && t < this.awake && !this.dead) this.frame = requestAnimationFrame(this.tick);
  }

  draw(t, dt) {
    const { g, box, scale } = this;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, this.width, this.height);
    const k = this.old ? clamp((t - this.slideAt) / SLIDE, 0, 1) : 1;
    if (this.old) {
      g.save();
      if (this.calm) {
        g.globalAlpha = 1 - k;
        g.translate(box.x, box.y);
      } else {
        // the used sheet is pulled off to the left
        const e = k * k;
        g.translate(box.x - e * this.width * 1.15, box.y - e * 60);
        g.rotate(-e * 0.14);
      }
      this.drawSheet(this.old, t, dt);
      g.restore();
      if (k >= 1) this.old = null;
    }
    if (!this.now) return;
    g.save();
    if (this.calm) g.globalAlpha = k;
    g.translate(box.x + (this.calm ? 0 : (1 - ease(k)) * this.width * 1.1), box.y);
    this.drawSheet(this.now, t, dt);
    this.drawBits(dt);
    this.drawToys(t);
    g.restore();
  }

  drawSheet(s, t, dt) {
    const { g } = this;
    const { back, pics, r } = s;
    g.drawImage(back.c, -back.room, -back.room, s.w + back.room * 2, s.h + back.room * 2);
    const steps = Math.max(1, Math.round(dt / 8));
    for (const b of s.bubbles) {
      if (b.vx || b.vy || b.dx || b.dy) {
        for (let i = 0; i < steps; i++) {
          b.vx = (b.vx - b.dx * 0.16) * 0.84;
          b.vy = (b.vy - b.dy * 0.16) * 0.84;
          b.dx += b.vx;
          b.dy += b.vy;
        }
        if (Math.abs(b.dx) + Math.abs(b.dy) + Math.abs(b.vx) + Math.abs(b.vy) < 0.02) b.vx = b.vy = b.dx = b.dy = 0;
      }
      const x = b.x + b.dx;
      const y = b.y + b.dy;
      if (b.popped) {
        const age = t - b.popped;
        const spring = this.calm || age > 420 ? 0 : Math.exp(-age / 75) * Math.cos(age / 26) * 0.17;
        stamp(g, pics.flat(b), x, y, 1 - spring);
        if (b.jelly) {
          const grow = this.calm ? 1 : clamp(age / 130, 0, 1);
          const wob = this.calm || age > 850 ? 0 : Math.exp(-age / 210) * Math.sin(age / 38) * 0.17;
          stamp(g, pics.jelly(JELLY.indexOf(b.jelly)), x, y, grow * (1 + wob), grow * (1 - wob));
        }
        if (age < 200 && !this.calm) {
          // the skin flies open and a puff of air leaves
          const f = age / 200;
          if (age < 80) {
            g.globalAlpha = 1 - age / 80;
            stamp(g, pics.full(b), x, y, 1 + age / 400);
          }
          g.globalAlpha = (1 - f) * 0.75;
          g.beginPath();
          g.arc(x, y, r * (0.95 + f * 0.5), 0, Math.PI * 2);
          g.lineWidth = r * 0.12 * (1 - f) + 0.5;
          g.strokeStyle = '#ffffff';
          g.stroke();
          g.globalAlpha = 1;
        }
        continue;
      }
      let sx = 1;
      let sy = 1;
      if (b.press) {
        const p = clamp((t - b.press) / Math.max(1, s.sheet.hold), 0, 1);
        sx = 1 + p * 0.05;
        sy = 1 - p * 0.13;
      } else if (b.wiggle && t - b.wiggle < 600) {
        const p = (t - b.wiggle) / 600;
        sx = 1 + Math.sin(p * Math.PI * 4) * 0.12 * (1 - p);
        sy = 2 - sx;
      }
      stamp(g, pics.full(b), x, y, sx, sy);
      if (b.gift?.type === 'toy') this.icon(b.gift.icon, x, y, r * 0.85, 0.42);
      if (b === this.focus && s === this.now) {
        g.beginPath();
        g.arc(x, y, r + 3, 0, Math.PI * 2);
        g.lineWidth = 4;
        g.strokeStyle = '#0b2e28';
        g.stroke();
      }
    }
  }

  drawBits(dt) {
    const { g } = this;
    this.bits = this.bits.filter((p) => (p.age += dt) < p.life);
    for (const p of this.bits) {
      p.vy += 0.0007 * dt;
      const drag = 0.997 ** dt;
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += p.turn * dt;
      g.globalAlpha = clamp((p.life - p.age) / 250, 0, 1);
      g.fillStyle = p.color;
      if (p.drop) {
        g.beginPath();
        g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        g.fill();
      } else {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.spin);
        g.scale(1, Math.cos(p.spin * 2.3)); // flakes turn over as they fall
        g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  /** A found toy jumps out, shows itself, then flies to the sheets button in the top corner. */
  drawToys(t) {
    const { g, box } = this;
    this.toys = this.toys.filter((o) => t - o.at < TOY_TIME);
    for (const o of this.toys) {
      const age = t - o.at;
      const inn = this.calm ? 1 : clamp(age / 420, 0, 1);
      const out = clamp((age - 1050) / (TOY_TIME - 1050), 0, 1) ** 2;
      const pop = inn < 1 ? 1 + Math.exp(-inn * 5) * Math.cos(inn * 13) * -1 : 1;
      const midX = clamp(o.x, 60, box.w - 60);
      const midY = clamp(o.y - 50, 60, box.h - 60);
      const x = o.x + (midX - o.x) * ease(inn) + (this.width - box.x - 36 - midX) * out;
      const y = o.y + (midY - o.y) * ease(inn) + (-box.y + 34 - midY) * out;
      const size = 78 * Math.max(0.05, pop) * (1 - out * 0.72);
      g.beginPath();
      g.arc(x, y, size * 0.72, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.fill();
      this.icon(o.icon, x, y, size, 1);
    }
  }

  icon(text, x, y, size, alpha) {
    const { g } = this;
    g.globalAlpha *= alpha;
    g.font = `${Math.max(1, size)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#000';
    g.fillText(text, x, y + size * 0.06);
    g.globalAlpha = 1;
  }
}

const TOY_TIME = 1500;

/** A small still picture of a sheet for the picker. */
export function preview(canvas, sheet, theme, size) {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = size * scale;
  const g = canvas.getContext('2d');
  // laid out at a normal size, then shrunk, so it looks like the real sheet
  const full = sheet.kind === 'film' ? 210 : 300;
  const shape = sheet.id === 'tiny' ? sheet.layout(150, 150) : sheet.layout(full, full);
  const w = sheet.id === 'tiny' ? 150 : full;
  const list = shape.bubbles;
  const k = (size * scale) / w;
  const back = backing(sheet, theme, shape, w, w, k);
  const pics = pictures(sheet, theme, list[0].r, k);
  g.scale(k * 0.88, k * 0.88); // leaves room for the soft shadow
  g.translate(w * 0.068, w * 0.05);
  g.drawImage(back.c, -back.room, -back.room, w + back.room * 2, w + back.room * 2);
  list.forEach((b, i) => stamp(g, i % 7 === 3 ? pics.flat({ ...b, look: 1 + (i % 5) }) : pics.full(b), b.x, b.y));
}
