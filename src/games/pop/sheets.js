// The sheets in Pop Perfect: what each one looks like and where its bubbles sit.

// page: the room behind the sheet. base/lip: the sheet and its edge. light/mid/deep: the bubbles.
export const THEMES = {
  peach: { page: '#ffe0d2', base: '#ffb59b', lip: '#d97f63', light: '#fff0e8', mid: '#ffbfa8', deep: '#ec8a6c' },
  lemon: { page: '#fff0bf', base: '#ffd873', lip: '#cf9d2d', light: '#fffbe6', mid: '#ffe08a', deep: '#e6ae3c' },
  sky: { page: '#d8edff', base: '#9ccffb', lip: '#5c9bd4', light: '#f0f8ff', mid: '#aad8ff', deep: '#6aaee6' },
  lilac: { page: '#ebdfff', base: '#c9adff', lip: '#8d6dd1', light: '#f8f2ff', mid: '#d2bbff', deep: '#a07fe6' },
  pink: { page: '#ffdbe8', base: '#ffa6c5', lip: '#d9668f', light: '#fff0f6', mid: '#ffb3ce', deep: '#ee7ba4' },
  mint: { page: '#cff5e8', base: '#8fe0c7', lip: '#4aa88b', light: '#f0fffa', mid: '#a2ead3', deep: '#58bd9e' },
};
const ROTATION = ['sky', 'pink', 'lemon', 'lilac', 'mint', 'peach'];

/** A new colour for every sheet; the shaped toys keep their own. */
export const themeFor = (sheet, n) => THEMES[sheet.theme || ROTATION[n % ROTATION.length]];

const RAINBOW = ['#ff8f9c', '#ffb27a', '#ffdc6e', '#93e0a4', '#86cbff', '#b9a2ff', '#f7a3dc'];
const row = (y, top, bottom) => RAINBOW[Math.max(0, Math.min(RAINBOW.length - 1, Math.floor(((y - top) / (bottom - top)) * RAINBOW.length)))];

/** Bubble wrap: `cols` bubbles across, every second row shifted, filling the whole box. */
function wrap(w, h, count) {
  const pad = 12;
  const iw = w - pad * 2;
  const ih = h - pad * 2;
  const more = Math.max(1, Math.min(2.8, (w * h) / 270000)); // big screens get more bubbles, not only bigger ones
  const ideal = Math.sqrt((iw * ih) / (count * more * 3.7));
  const cols = Math.max(3, Math.round(iw / (ideal * 2.12)));
  const r = (iw / cols / 2) * 0.94;
  const stepX = iw / cols;
  const rows = Math.max(2, Math.floor((ih - r * 2) / (stepX * 0.87)) + 1);
  const stepY = Math.min((ih - r * 2) / (rows - 1), stepX);
  const top = (h - stepY * (rows - 1)) / 2;
  const bubbles = [];
  for (let y = 0; y < rows; y++) {
    const odd = y % 2;
    for (let x = 0; x < cols - odd; x++) bubbles.push({ x: pad + stepX * (x + 0.5 + odd / 2), y: top + y * stepY, r });
  }
  return { bubbles, outline: null };
}

/** Bubbles packed inside a shape, the same on the left and the right. */
function fill(path, box, r, shift = 0) {
  const test = document.createElement('canvas').getContext('2d');
  const fits = (x, y) => {
    for (let a = 0; a < 12; a++) if (!test.isPointInPath(path, x + Math.cos((a * Math.PI) / 6) * r * 1.14, y + Math.sin((a * Math.PI) / 6) * r * 1.14)) return false;
    return true;
  };
  const stepX = r * 2.2;
  const stepY = r * 1.95;
  const bubbles = [];
  let line = 0;
  for (let y = box.top + r * 1.2 + shift * r; y < box.bottom; y += stepY, line++) {
    const from = line % 2 ? stepX / 2 : 0;
    for (let x = from; x < box.right; x += stepX) {
      if (fits(x, y)) bubbles.push({ x, y, r });
      if (x > 0 && fits(-x, y)) bubbles.push({ x: -x, y, r });
    }
  }
  return bubbles;
}

const centred = (bubbles, w, h) => bubbles.map((b) => ({ ...b, x: b.x + w / 2, y: b.y + h / 2 }));
const moved = (path, w, h) => {
  const p = new Path2D();
  p.addPath(path, new DOMMatrix().translate(w / 2, h / 2));
  return p;
};

function heart(w, h) {
  const s = Math.min(w - 20, (h - 30) * 1.08) / 2;
  const p = new Path2D();
  p.moveTo(0, -0.5 * s);
  p.bezierCurveTo(0.12 * s, -0.86 * s, 0.42 * s, -0.94 * s, 0.6 * s, -0.9 * s);
  p.bezierCurveTo(0.9 * s, -0.84 * s, s, -0.58 * s, s, -0.32 * s);
  p.bezierCurveTo(s, 0.2 * s, 0.42 * s, 0.62 * s, 0.12 * s, 0.88 * s);
  p.quadraticCurveTo(0, 0.98 * s, -0.12 * s, 0.88 * s);
  p.bezierCurveTo(-0.42 * s, 0.62 * s, -s, 0.2 * s, -s, -0.32 * s);
  p.bezierCurveTo(-s, -0.58 * s, -0.9 * s, -0.84 * s, -0.6 * s, -0.9 * s);
  p.bezierCurveTo(-0.42 * s, -0.94 * s, -0.12 * s, -0.86 * s, 0, -0.5 * s);
  const bubbles = fill(p, { top: -s, bottom: s, right: s }, s * 0.1, 0);
  bubbles.forEach((b) => { b.color = row(b.y, -0.8 * s, 0.75 * s); });
  return { bubbles: centred(bubbles, w, h), outline: moved(p, w, h) };
}

function cat(w, h) {
  const s = Math.min(w - 20, h - 40) / 2;
  const p = new Path2D();
  p.moveTo(-0.42 * s, -0.6 * s);
  p.quadraticCurveTo(0, -0.7 * s, 0.42 * s, -0.6 * s);
  p.lineTo(0.72 * s, -0.94 * s);
  p.quadraticCurveTo(0.84 * s, -1.04 * s, 0.88 * s, -0.88 * s);
  p.quadraticCurveTo(0.98 * s, -0.42 * s, 0.98 * s, 0.08 * s);
  p.bezierCurveTo(0.98 * s, 0.66 * s, 0.5 * s, 0.9 * s, 0, 0.9 * s);
  p.bezierCurveTo(-0.5 * s, 0.9 * s, -0.98 * s, 0.66 * s, -0.98 * s, 0.08 * s);
  p.quadraticCurveTo(-0.98 * s, -0.42 * s, -0.88 * s, -0.88 * s);
  p.quadraticCurveTo(-0.84 * s, -1.04 * s, -0.72 * s, -0.94 * s);
  p.closePath();
  const bubbles = fill(p, { top: -s, bottom: s, right: s }, s * 0.098, 0.4);
  const paint = (x, y, color) => {
    const near = bubbles.reduce((a, b) => (Math.hypot(b.x - x * s, b.y - y * s) < Math.hypot(a.x - x * s, a.y - y * s) ? b : a));
    near.color = color;
    return near;
  };
  const eye = paint(0.42, -0.06, '#4b3b52');
  paint(-eye.x / s, eye.y / s, '#4b3b52');
  const nose = paint(0, 0.2, '#ff8fae');
  bubbles.forEach((b) => {
    if (b.color) return;
    const cheek = Math.abs(Math.abs(b.x) - 0.62 * s) < 0.13 * s && Math.abs(b.y - nose.y - 0.1 * s) < 0.13 * s;
    const ear = b.y < -0.58 * s && Math.abs(b.x) > 0.55 * s;
    const stripe = b.y < -0.3 * s && Math.abs(b.x) < 0.12 * s;
    b.color = cheek || ear ? '#ffb9c9' : stripe ? '#f0964a' : '#ffc583';
  });
  return { bubbles: centred(bubbles, w, h), outline: moved(p, w, h) };
}

function donut(w, h) {
  const s = Math.min(w - 20, h - 40) / 2;
  const p = new Path2D();
  p.arc(0, 0, s, 0, Math.PI * 2);
  p.moveTo(s * 0.25, 0);
  p.arc(0, 0, s * 0.25, 0, Math.PI * 2, true);
  const icing = new Path2D();
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const d = s * (0.9 + 0.035 * Math.sin(a * 9) + 0.02 * Math.sin(a * 5 + 1));
    icing[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d);
  }
  icing.closePath();
  icing.moveTo(s * 0.3, 0);
  icing.arc(0, 0, s * 0.3, 0, Math.PI * 2, true);
  const sprinkles = ['#fff3cf', '#9fd8ff', '#ffe07a', '#b7f0c8', '#cdb4ff'];
  const r = s * 0.1;
  const bubbles = [];
  [0.42, 0.635, 0.85].forEach((d, ring) => {
    const n = Math.floor((Math.PI * 2 * d * s) / (r * 2.18));
    for (let i = 0; i < n; i++) {
      const a = ((i + ring * 0.5) / n) * Math.PI * 2 - Math.PI / 2;
      bubbles.push({ x: Math.cos(a) * d * s, y: Math.sin(a) * d * s, r, color: (i + ring) % 3 ? '#ff9db8' : sprinkles[(i + ring * 2) % sprinkles.length] });
    }
  });
  return { bubbles: centred(bubbles, w, h), outline: moved(p, w, h), icing: moved(icing, w, h) };
}

// hold: how long a bubble resists the finger before it gives, in ms. pitch: playback speed of the pop.
export const SHEETS = [
  { id: 'wrap', name: 'Bubble wrap', kind: 'film', hold: 35, pitch: 1, layout: (w, h) => wrap(w, h, 74) },
  { id: 'giant', name: 'Giant bubbles', kind: 'film', hold: 150, pitch: 0.66, layout: (w, h) => wrap(w, h, 17) },
  { id: 'heart', name: 'Rainbow heart', kind: 'toy', hold: 45, pitch: 0.86, theme: 'pink', layout: heart },
  { id: 'tiny', name: 'Tiny bubbles', kind: 'film', hold: 0, pitch: 1.32, layout: (w, h) => wrap(w, h, 200) },
  { id: 'cat', name: 'Cat', kind: 'toy', hold: 45, pitch: 0.9, theme: 'sky', base: '#ffa85c', lip: '#d17a2f', layout: cat },
  { id: 'donut', name: 'Donut', kind: 'toy', hold: 45, pitch: 0.82, theme: 'mint', base: '#e9b374', lip: '#b87d40', icing: '#ff86a8', layout: donut },
];

/** Today's sheet: a pop-it whose colours and pattern come from the seed. The same for everybody, on any screen. */
export function dailySheet(random) {
  const pickOne = (list) => list.splice(Math.floor(random() * list.length), 1)[0];
  const left = [...RAINBOW];
  const colors = [pickOne(left), pickOne(left), pickOne(left)];
  const [cx, cy] = [0.25 + random() * 0.5, 0.25 + random() * 0.5];
  const wide = 0.09 + random() * 0.06;
  const pattern = pickOne([
    (x, y) => (x + y) / wide, // slanted stripes
    (x, y) => Math.hypot(x - cx, y - cy) / wide, // rings
    (x, y) => (y + Math.sin(x * 9) * 0.05) / wide, // waves
    (x, y) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) / wide, // boxes
  ]);
  const theme = pickOne(Object.keys(THEMES));
  const layout = (w, h) => {
    const s = wrap(w, h, 74);
    const m = Math.min(w, h);
    s.bubbles.forEach((b) => { b.color = colors[((Math.floor(pattern(b.x / m, b.y / m)) % 3) + 3) % 3]; }); // (the pattern goes below nothing in places)
    return s;
  };
  return { id: 'daily', name: 'Today’s sheet', kind: 'toy', hold: 45, pitch: 0.95, theme, layout };
}

// The tiny toys that hide inside bubbles.
export const TOYS = [
  ['🦆', 'duck'], ['🐸', 'frog'], ['🐙', 'octopus'], ['🍓', 'strawberry'], ['🍄', 'mushroom'], ['🚀', 'rocket'],
  ['🐳', 'whale'], ['🌵', 'cactus'], ['🧸', 'teddy bear'], ['🦄', 'unicorn'], ['👑', 'crown'], ['🦖', 'dinosaur'],
].map(([icon, name]) => ({ icon, name }));

/** Hides glitter and jelly in a few bubbles, and sometimes one toy (`toy` is its icon). */
export function hideGifts(bubbles, toy, random = Math.random) {
  const order = bubbles.map((_, i) => [random(), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  if (toy) bubbles[order.pop()].gift = { type: 'toy', icon: toy };
  const n = Math.max(2, Math.min(12, Math.round(bubbles.length * 0.13)));
  for (let i = 0; i < n && order.length; i++) bubbles[order.pop()].gift = { type: i % 2 ? 'jelly' : 'glitter', hue: Math.floor(random() * 5) };
}
