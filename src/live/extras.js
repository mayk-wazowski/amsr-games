// Cases the game brings by itself in a Live round, next to what viewers send: hairs, big cysts and other plugs for the
// packed nose. The streamer switches them on /control (or behind the Test button). Commands and gifts don't change:
// viewers always go first, and these only come when the line is short.

export const EXTRA_KINDS = [
  { type: 'noseHair', label: 'Nose hair' },
  { type: 'browHair', label: 'Unibrow' },
  { type: 'beardHair', label: 'Beard hairs' },
  { type: 'bigCyst', label: 'Big cyst' },
];

/** What fills the packed nose. plugs: the four sliders of Freeplay (game/data/plugs.js). */
export const NOSE_STYLES = [
  { id: 'usual', label: 'The usual plugs', plugs: null },
  { id: 'full', label: 'Packed full and long', plugs: { amount: 0.85, length: 0.8, hardness: 0.5, color: 0.6 } },
  { id: 'runny', label: 'Runny and white', plugs: { amount: 0.5, length: 0.75, hardness: 0.05, color: 0.1 } },
  { id: 'stuck', label: 'Stuck and black', plugs: { amount: 0.55, length: 0.55, hardness: 0.8, color: 0.95 } },
  { id: 'mix', label: 'Something else each time', plugs: null },
];

export const EXTRAS = { noseHair: true, browHair: true, beardHair: true, bigCyst: true, nose: 'mix' };

/** Only choices that exist, whatever was saved or sent. */
export function cleanExtras(x, was = EXTRAS) {
  const out = {};
  for (const { type } of EXTRA_KINDS) out[type] = typeof x?.[type] === 'boolean' ? x[type] : was[type];
  out.nose = NOSE_STYLES.some((n) => n.id === x?.nose) ? x.nose : was.nose;
  return out;
}

const EVERY = 40000; // ms between two of them
const TRIES = 5; // looks for a free place, 6 seconds apart, before it is the next one's turn
const AT_ONCE = 2; // unfinished ones on the face
const SHORT_LINE = 4; // spots waiting: with more than this, viewers' spots need the room

/** Decides when the next one comes and which. step() is asked again and again; it returns a type or null. */
export class Extras {
  constructor() {
    this.choice = { ...EXTRAS };
    this.wait = EVERY / 2; // the first one comes sooner
    this.last = '';
    this.noses = 0;
  }

  /** onFace: the kinds that are there, unfinished. waiting: viewers' spots in line. room: free places. bare: a back, where these hairs don't grow. */
  step(ms, { onFace, waiting, room, bare = false }) {
    this.wait = Math.max(0, this.wait - ms);
    if (this.wait > 0 || waiting > SHORT_LINE || room < 2) return null;
    const mine = EXTRA_KINDS.map((k) => k.type).filter((t) => !bare || !t.endsWith('Hair'));
    if (onFace.filter((t) => mine.includes(t)).length >= AT_ONCE) return null;
    // one after the other, starting behind the last one
    const from = mine.indexOf(this.last) + 1;
    return [...mine.slice(from), ...mine.slice(0, from)].find((t) => this.choice[t] && !onFace.includes(t)) || null;
  }

  /** It is on the face, or (landed false) there was no place for it now: then it tries again soon. */
  done(type, landed) {
    // a big cyst needs a wide free place: on a busy face it tries a few times before the next kind gets its turn
    this.misses = landed ? 0 : (this.misses || 0) + 1;
    if (landed || this.misses >= TRIES) { this.last = type; this.misses = 0; }
    this.wait = landed ? EVERY : 6000;
  }

  /** The nose filled up: the one after it gets the next kind. */
  noseDone() {
    this.noses += 1;
  }

  /** The plugs the nose gets when it fills up the next time. */
  nosePlugs() {
    if (this.choice.nose !== 'mix') return NOSE_STYLES.find((n) => n.id === this.choice.nose).plugs;
    const list = NOSE_STYLES.filter((n) => n.id !== 'mix');
    return list[(this.noses + 1) % list.length].plugs;
  }
}
