// Draws the bubbles once into small pictures; the game then only stamps them. Light comes from the top left.
const TAU = Math.PI * 2;
export const LOOKS = 7; // ways a burst bubble can be crumpled
export const JELLY = ['#ff5f8f', '#59c8ff', '#8ee04e', '#ffb224', '#b57bff'];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a, b, t) => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
export const fade = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;

/** Same "random" numbers every time for the same seed. */
const seeded = (s) => () => {
  s = (s * 16807 + 11) % 2147483647;
  return s / 2147483647;
};

function picture(r, scale, paint) {
  const half = Math.ceil(r * 1.4);
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(half * 2 * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  g.translate(half, half);
  paint(g);
  return { c, half };
}

const disc = (g, r) => {
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
};
const glow = (g, x, y, r, stops) => {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([t, c]) => f.addColorStop(t, c));
  return f;
};
/** A curved window reflection between two radii. */
function pane(g, r0, r1, a0, a1, color) {
  g.beginPath();
  g.arc(0, 0, r1, a0, a1);
  g.arc(0, 0, r0, a1, a0, true);
  g.closePath();
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = r1 * 0.09;
  g.lineJoin = 'round';
  g.stroke();
  g.fill();
}

function fullFilm(g, r, t, gift) {
  g.fillStyle = glow(g, r * 0.12, r * 0.2, r * 1.2, [[0.6, fade(t.lip, 0.55)], [1, fade(t.lip, 0)]]);
  g.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
  g.save();
  disc(g, r);
  g.clip();
  g.fillStyle = glow(g, -r * 0.3, -r * 0.34, r * 1.45, [[0, t.light], [0.38, mix(t.light, t.mid, 0.75)], [0.72, mix(t.mid, t.deep, 0.35)], [1, t.deep]]);
  g.fillRect(-r, -r, r * 2, r * 2);
  if (gift) giftInside(g, r, gift);
  // light gathered on the far side, as in clear plastic
  g.fillStyle = glow(g, r * 0.36, r * 0.46, r * 0.62, [[0, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
  disc(g, r * 0.975);
  g.lineWidth = r * 0.05;
  g.strokeStyle = fade(t.lip, 0.55);
  g.stroke();
  pane(g, r * 0.58, r * 0.78, 3.52, 4.3, 'rgba(255,255,255,0.94)');
  pane(g, r * 0.62, r * 0.74, 4.58, 4.76, 'rgba(255,255,255,0.85)');
  pane(g, r * 0.84, r * 0.87, 0.35, 1.25, 'rgba(255,255,255,0.4)');
}

function giftInside(g, r, gift) {
  const rand = seeded(97);
  if (gift === 'glitter') {
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU;
      const d = Math.sqrt(rand()) * r * 0.82;
      const s = r * (0.05 + rand() * 0.07);
      g.fillStyle = ['#ff6fa8', '#ffd23f', '#5cc8ff', '#a77bff', '#ffffff'][i % 5];
      g.save();
      g.translate(Math.cos(a) * d, Math.sin(a) * d);
      g.rotate(a * 3);
      g.fillRect(-s / 2, -s / 2, s, s);
      g.restore();
    }
  } else {
    g.fillStyle = glow(g, 0, r * 0.15, r * 0.95, [[0, fade(gift, 0.95)], [0.7, fade(gift, 0.75)], [1, fade(gift, 0)]]);
    g.fillRect(-r, -r, r * 2, r * 2);
  }
}

/**
 * A burst bubble: a shallow cup with the loose film crumpled across it. The film is folded along
 * a few random, slightly bent lines, as paper is, and every facet is lit by the way it leans.
 */
function flatFilm(g, r, t, seed) {
  const rand = seeded(seed * 7919 + 13);
  const folds = Array.from({ length: 8 }, (_, i) => {
    const a = rand() * TAU;
    return { nx: Math.cos(a), ny: Math.sin(a), at: (rand() - 0.5) * 1.3, bend: (rand() - 0.5) * 0.9, deep: (i < 3 ? 0.6 : 0.3) * (rand() < 0.5 ? -1 : 1) };
  });
  const [dark, mid, light] = [mix(t.base, t.lip, 0.75), mix(t.base, t.mid, 0.4), t.light].map(rgb);
  // take out the lean all the folds share, so no bubble comes out all white or all dark
  let ax = 0;
  let ay = 0;
  for (const f of folds) {
    const mean = Math.max(-1, Math.min(1, -f.at * 1.27)) * f.deep;
    ax += mean * f.nx;
    ay += mean * f.ny;
  }
  const n = Math.min(150, Math.max(24, Math.ceil(r * 2 * (g.getTransform().a || 1)))); // soft shading: no need for more
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const cg = c.getContext('2d');
  const img = cg.createImageData(n, n);
  for (let j = 0, o = 0; j < n; j++) {
    for (let i = 0; i < n; i++, o += 4) {
      const x = ((i + 0.5) / n) * 2 - 1;
      const y = ((j + 0.5) / n) * 2 - 1;
      const d = Math.hypot(x, y);
      if (d > 1) continue;
      // which way the film leans here
      let gx = -ax;
      let gy = -ay;
      for (const f of folds) {
        const along = x * -f.ny + y * f.nx;
        const side = Math.tanh((x * f.nx + y * f.ny - f.at + f.bend * along * along) * 16) * f.deep;
        gx += side * f.nx;
        gy += side * f.ny;
      }
      const loose = 1 - d ** 4; // the rim still holds it tight
      const wall = d ** 5 * 1.5;
      const lean = (gx * loose - x * wall) * -0.62 + (gy * loose - y * wall) * -0.78;
      const shine = Math.max(0, 1 - Math.abs(lean - 0.62) * 4.5) ** 2 * 0.75 * loose;
      const lit = Math.max(-1, Math.min(1, lean * 0.62 - 0.08));
      const to = lit > 0 ? light : dark;
      for (let k = 0; k < 3; k++) {
        const v = mid[k] + (to[k] - mid[k]) * Math.abs(lit);
        img.data[o + k] = v + (255 - v) * shine;
      }
      img.data[o + 3] = 255;
    }
  }
  cg.putImageData(img, 0, 0);
  g.save();
  disc(g, r * 0.97);
  g.clip();
  g.drawImage(c, -r, -r, r * 2, r * 2);
  g.restore();
  disc(g, r * 0.96);
  g.lineWidth = r * 0.045;
  g.strokeStyle = fade(t.lip, 0.5);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, r * 0.99, 0.2, 1.4);
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.stroke();
}

/** Soft silicone, pushed out or pushed in. */
function silicone(g, r, color, out, gift) {
  const light = mix(color, '#ffffff', 0.55);
  const deep = mix(color, '#3a1838', 0.3);
  if (out) {
    g.fillStyle = glow(g, r * 0.14, r * 0.24, r * 1.22, [[0.55, 'rgba(60,20,50,0.36)'], [1, 'rgba(60,20,50,0)']]);
    g.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
  }
  g.save();
  disc(g, r);
  g.clip();
  g.fillStyle = out
    ? glow(g, -r * 0.32, -r * 0.38, r * 1.5, [[0, light], [0.45, color], [1, deep]])
    : glow(g, r * 0.34, r * 0.42, r * 1.55, [[0, mix(color, '#ffffff', 0.25)], [0.5, mix(color, deep, 0.3)], [1, mix(color, '#3a1838', 0.5)]]);
  g.fillRect(-r, -r, r * 2, r * 2);
  if (out && gift) giftInside(g, r * 0.8, gift);
  g.restore();
  g.lineWidth = r * 0.06;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, r * 0.98, out ? 3.3 : 0.1, out ? 5 : 1.6);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.stroke();
  if (out) {
    pane(g, r * 0.5, r * 0.66, 3.6, 4.25, 'rgba(255,255,255,0.72)');
  } else {
    disc(g, r * 0.5);
    g.lineWidth = r * 0.05;
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.stroke();
  }
}

/** Every picture a sheet needs, made the first time it is asked for. */
export function pictures(sheet, theme, r, scale) {
  const made = new Map();
  const get = (key, paint) => {
    if (!made.has(key)) made.set(key, picture(r, scale, paint));
    return made.get(key);
  };
  const film = sheet.kind === 'film';
  return {
    /** The next crumpled look not made yet, so it can be drawn before it is needed. */
    ahead: () => {
      for (let look = 1; film && look <= LOOKS; look++) {
        if (made.has(`p${look}`)) continue;
        get(`p${look}`, (g) => flatFilm(g, r, theme, look));
        return true;
      }
      return false;
    },
    full: (b) => {
      const gift = b.gift?.type === 'glitter' ? 'glitter' : b.gift?.type === 'jelly' ? JELLY[b.gift.hue] : null;
      return get(`f${b.color}${gift}`, (g) => (film ? fullFilm(g, r, theme, gift) : silicone(g, r, b.color, true, gift)));
    },
    flat: (b) => (film ? get(`p${b.look}`, (g) => flatFilm(g, r, theme, b.look)) : get(`p${b.color}`, (g) => silicone(g, r, b.color, false))),
    jelly: (hue) => get(`j${hue}`, (g) => jellySplat(g, r, JELLY[hue])),
  };
}

function jellySplat(g, r, color) {
  g.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * TAU;
    const d = r * (0.72 + 0.07 * Math.sin(a * 5 + 0.6) + 0.05 * Math.sin(a * 3));
    g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d);
  }
  g.closePath();
  g.fillStyle = glow(g, r * 0.2, r * 0.28, r, [[0, mix(color, '#ffffff', 0.45)], [0.5, color], [1, mix(color, '#3a1838', 0.28)]]);
  g.shadowColor = 'rgba(60,20,50,0.4)';
  g.shadowBlur = r * 0.2;
  g.shadowOffsetY = r * 0.1;
  g.fill();
  g.shadowColor = 'transparent';
  pane(g, r * 0.4, r * 0.5, 3.6, 4.4, 'rgba(255,255,255,0.85)');
  pane(g, r * 0.42, r * 0.46, 0.6, 1.1, 'rgba(255,255,255,0.4)');
}

/** The sheet itself, without bubbles. */
export function backing(sheet, theme, { outline, icing }, w, h, scale) {
  const c = document.createElement('canvas');
  const room = 24;
  c.width = Math.ceil((w + room * 2) * scale);
  c.height = Math.ceil((h + room * 2) * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  g.translate(room, room);
  let path = outline;
  if (!path) {
    path = new Path2D();
    path.roundRect(2, 2, w - 4, h - 10, 28);
  }
  const base = sheet.base || theme.base;
  const lip = sheet.lip || theme.lip;
  g.save();
  g.translate(0, 7);
  g.shadowColor = fade(theme.lip, 0.5);
  g.shadowBlur = 16 * scale;
  g.shadowOffsetY = 8 * scale;
  g.fillStyle = lip;
  g.fill(path, 'evenodd');
  g.restore();
  const f = g.createLinearGradient(0, 0, w * 0.5, h);
  f.addColorStop(0, mix(base, '#ffffff', 0.22));
  f.addColorStop(0.5, base);
  f.addColorStop(1, mix(base, lip, 0.16));
  g.fillStyle = f;
  g.fill(path, 'evenodd');
  if (icing) {
    g.save();
    g.translate(0, 3);
    g.fillStyle = fade(lip, 0.8);
    g.fill(icing, 'evenodd');
    g.restore();
    g.fillStyle = sheet.icing;
    g.fill(icing, 'evenodd');
  }
  g.save();
  g.clip(path, 'evenodd');
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.stroke(path);
  if (sheet.kind === 'film') {
    // long soft shine across the plastic
    g.globalAlpha = 0.16;
    g.fillStyle = '#ffffff';
    for (const [x, wide] of [[0.12, 0.13], [0.3, 0.04], [0.74, 0.09]]) {
      g.beginPath();
      g.moveTo(w * x + h * 0.18, 0);
      g.lineTo(w * (x + wide) + h * 0.18, 0);
      g.lineTo(w * (x + wide) - h * 0.18, h);
      g.lineTo(w * x - h * 0.18, h);
      g.fill();
    }
  }
  g.restore();
  return { c, room };
}

export function stamp(g, pic, x, y, sx = 1, sy = sx) {
  const s = pic.half * 2;
  g.drawImage(pic.c, x - pic.half * sx, y - pic.half * sy, s * sx, s * sy);
}
