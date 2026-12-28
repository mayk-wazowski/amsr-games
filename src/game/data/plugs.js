// The player's own plugs for a packed nose (Freeplay): four sliders, each 0..1. The middle is the usual game.
// Pure data and maths. The setup is kept on this device by src/app/plugs.js.

export const PLUG_DEFAULTS = { amount: 0.5, length: 0.5, hardness: 0.5, color: 0.5 };

/** The sliders, in the order they are shown. words: what each stretch of the slider is called. */
export const PLUG_SLIDERS = [
  { id: 'amount', label: 'How many', words: ['A few', 'Some', 'Normal', 'A lot', 'Packed full'] },
  { id: 'length', label: 'Length', words: ['Tiny', 'Short', 'Normal', 'Long', 'Very long'] },
  { id: 'hardness', label: 'Hardness', words: ['Runny', 'Soft', 'Normal', 'Firm', 'Stuck'] },
  { id: 'color', label: 'Color', words: ['White', 'Honey', 'Brown', 'Dark', 'Black'] },
];

export function plugWord(slider, value) {
  return slider.words[Math.max(0, Math.min(4, Math.round(value * 4)))];
}

/** Whatever was saved, made safe: four numbers from 0 to 1. */
export function cleanPlugs(saved) {
  const out = {};
  for (const [k, usual] of Object.entries(PLUG_DEFAULTS)) {
    const n = saved && typeof saved === 'object' ? saved[k] : undefined;
    out[k] = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : usual;
  }
  return out;
}

export const sameAsUsual = (p) => Object.entries(PLUG_DEFAULTS).every(([k, v]) => p[k] === v);

const mix = (a, b, t) => a + (b - a) * t;
/** lo at 0, exactly 1 in the middle, hi at the end. */
const around = (v, lo, hi) => (v < 0.5 ? mix(lo, 1, v * 2) : mix(1, hi, v * 2 - 1));

/**
 * What the sliders mean for the pores.
 *   count, len, wide   how many, how long and how thick, times the usual
 *   soft, hard         0..1, only one of the two at a time
 *   hold               seconds under the loop before a plug lets go (0 = at once)
 *   pace               how fast they come out one after the other, times the usual
 *   tone               0 white .. 1 black
 */
export function plugShape(saved) {
  const p = cleanPlugs(saved);
  const soft = Math.max(0, 1 - p.hardness * 2);
  const hard = Math.max(0, p.hardness * 2 - 1);
  return {
    key: p.amount,
    count: around(p.amount, 0.2, 1.9),
    len: around(p.length, 0.38, 3),
    wide: 1 + 0.3 * soft - 0.08 * hard,
    soft,
    hard,
    hold: 0.42 * hard ** 1.2,
    pace: around(p.hardness, 1.7, 0.5),
    tone: p.color,
  };
}

/** A warm towel softens what is stuck: this much less hold. */
export const warmed = (hold, warm) => (warm ? hold * 0.4 : hold);
