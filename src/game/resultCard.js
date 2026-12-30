// The picture a player can keep after a round, for every game: before and after, with what came out.
// Drawn on a plain canvas, wide for a computer and tall for a phone. No React and no 3D. src/extras/picture.js saves and shares it.

const INK = '#0d2b27';
const FONT = "'Nunito Variable', 'Segoe UI', system-ui, sans-serif";
const TITLE = `'Bagel Fat One', ${FONT}`;

/** What the round is worth telling, the best first: [{ value, label }], four at most. */
export function cardFacts(result) {
  const r = result || {};
  const n = (x) => Math.max(0, Math.round(Number(x) || 0));
  const out = [];
  if (n(r.pores)) {
    out.push({ value: n(r.pores).toLocaleString('en-US'), label: n(r.pores) === 1 ? 'pore cleared' : 'pores cleared' });
    if (Number(r.longest) > 0) out.push({ value: `${Number(r.longest).toFixed(1)} mm`, label: 'the longest one' });
  }
  if (n(r.hairs)) out.push({ value: n(r.hairs).toLocaleString('en-US'), label: n(r.hairs) === 1 ? 'hair plucked' : 'hairs plucked' });
  const spots = n(r.completed ?? r.stats?.completed);
  if (spots && out.length < 4) out.push({ value: spots.toLocaleString('en-US'), label: spots === 1 ? 'spot treated' : 'spots treated' });
  return out;
}

const SHAPES = {
  wide: { w: 1600, h: 900, pics: [[40, 150, 750, 560], [810, 150, 750, 560]], facts: [40, 738, 1520, 122] },
  tall: { w: 1080, h: 1350, pics: [[36, 164, 494, 760], [550, 164, 494, 760]], facts: [36, 956, 1008, 300] },
  // square pictures on a phone stand above each other, so nothing is cut off
  stack: { w: 1080, h: 1920, pics: [[150, 150, 780, 780], [150, 950, 780, 780]], facts: [36, 1752, 1008, 88] },
};

/** Fills the box with the picture, cut to fit, or whole on its own colour. */
function picture(g, im, [x, y, w, h], label, whole, back) {
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 34);
  g.clip();
  g.fillStyle = back || '#17413b';
  g.fillRect(x, y, w, h);
  if (im) {
    if (whole) {
      const top = 80; // room for the label
      const s = Math.min((w - 24) / im.width, (h - top - 12) / im.height);
      g.drawImage(im, x + (w - im.width * s) / 2, y + top + (h - top - 12 - im.height * s) / 2, im.width * s, im.height * s);
    } else {
      const s = Math.max(w / im.width, h / im.height);
      g.drawImage(im, (im.width - w / s) / 2, (im.height - h / s) / 2, w / s, h / s, x, y, w, h);
    }
  }
  g.restore();
  g.font = `900 30px ${FONT}`;
  const wide = g.measureText(label).width + 44;
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(x + 20, y + 20, wide, 54, 27);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  g.fillText(label, x + 42, y + 48);
}

/** The largest size, up to `most`, at which the text is no wider than `room`. */
function fit(g, text, font, most, room) {
  g.font = font(most);
  const w = g.measureText(text).width;
  return w > room ? Math.floor((most * room) / w) : most;
}

/**
 * Draws the card. before, after: loaded pictures (either may be missing). name: whose face it is. tall: for a phone.
 * game, facts, note, back: another game's title, numbers ([{ value, label }]), small line and background colour.
 * square: the pictures are square. whole: show them uncut on picBack. makeCanvas(w, h) can be given where there is no document.
 */
export function drawResultCard({ before, after, result, name, stars = 0, tall = false, square = false, whole = false, game = 'Pore Perfect', facts = cardFacts(result), note = 'A made-up face in a skincare game', back = '#c9f0e2', picBack }, makeCanvas) {
  const shape = tall ? (square ? SHAPES.stack : SHAPES.tall) : SHAPES.wide;
  const { w: W, h: H } = shape;
  const cv = makeCanvas ? makeCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = cv.getContext('2d');
  g.fillStyle = back;
  g.fillRect(0, 0, W, H);
  // one soft drop of light behind the title
  const glow = g.createRadialGradient(W * 0.2, 0, 0, W * 0.2, 0, W * 0.6);
  glow.addColorStop(0, 'rgba(255,255,255,0.75)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = INK;
  g.font = `400 72px ${TITLE}`;
  g.fillText(game, Math.min(shape.pics[0][0], 40) + 4, tall ? 78 : 80);
  g.textAlign = 'right';
  const who = [name, stars > 0 ? '★'.repeat(stars) : ''].filter(Boolean).join('  ');
  g.font = `900 ${fit(g, who, (s) => `900 ${s}px ${FONT}`, 38, W * 0.4)}px ${FONT}`;
  g.fillText(who, W - Math.min(shape.pics[0][0], 40) - 4, tall ? 82 : 84);
  g.textAlign = 'left';
  picture(g, before, shape.pics[0], 'Before', whole, picBack);
  picture(g, after, shape.pics[1], 'After', whole, picBack);

  const [fx, fy, fw, fh] = shape.facts;
  if (facts.length) {
    const gap = 20;
    const cols = tall && !square ? Math.min(2, facts.length) : facts.length;
    const rows = Math.ceil(facts.length / cols);
    const bw = (fw - gap * (cols - 1)) / cols;
    const bh = Math.min(170, (fh - gap * (rows - 1)) / rows);
    facts.forEach((f, i) => {
      const x = fx + (i % cols) * (bw + gap);
      const y = fy + Math.floor(i / cols) * (bh + gap);
      const last = i === facts.length - 1 && i % cols === 0 && cols > 1; // a single one in the last row takes the whole row
      const w = last ? fw : bw;
      const first = i === 0;
      g.fillStyle = first ? INK : '#ffffff';
      g.beginPath();
      g.roundRect(x, y, w, bh, 30);
      g.fill();
      // the number and what it counts, side by side in the middle of the box
      const big = Math.min(bh * 0.6, 78);
      const small = Math.min(bh * 0.3, 32);
      g.font = `400 ${big}px ${TITLE}`;
      const nw = g.measureText(f.value).width;
      g.font = `800 ${small}px ${FONT}`;
      const lw = g.measureText(f.label).width;
      const k = Math.min(1, (w - 48) / (nw + 16 + lw));
      const left = x + (w - (nw + 16 + lw) * k) / 2;
      g.fillStyle = first ? '#ffffff' : INK;
      g.font = `400 ${big * k}px ${TITLE}`;
      g.fillText(f.value, left, y + bh / 2 + 2);
      g.font = `800 ${small * k}px ${FONT}`;
      g.fillText(f.label, left + (nw + 16) * k, y + bh / 2 + 5);
    });
  }
  if (tall && note) {
    g.fillStyle = INK;
    g.font = `800 28px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(note, W / 2, H - (square ? 36 : 46));
    g.textAlign = 'left';
  }
  return cv;
}
