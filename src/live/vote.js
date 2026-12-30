// Chat votes: the viewers choose the next face, the next case, or the tool they would like to see. Three choices with a
// number each; people type 1, 2 or 3 (or the name). One vote for each account, the last one counts. Nobody gets anything
// for voting. A tool is only ever a wish: the streamer picks the tools. Plain rules, no React and no 3D.

const KEY = 'poreperfect.live.vote';
const SET_KEY = 'poreperfect.live.votesettings';
const OPEN = 45e3; // ms a vote is open, counted while the game runs
const LAST_CALL = 10e3; // ms before the end: "Last votes!"
const SAME = 5 * 60e3; // ms: an older one is not picked up after a reload
const MOST = 40000; // accounts in one vote
const KEPT = 3000; // accounts saved for a reload
const PATIENCE = 90e3; // ms a chosen case waits for its place
export const VOTE_EVERY = [0, 5, 10, 15, 20, 30]; // minutes between two that come by themselves, 0: never
export const VOTE_KINDS = [
  { id: 'face', label: 'Next customer', title: 'Who is next?' },
  { id: 'spot', label: 'Next case', title: 'What comes next?' },
  { id: 'tool', label: 'Tool', title: 'Which tool?' },
];
const KIND = Object.fromEntries(VOTE_KINDS.map((k) => [k.id, k]));
/** The cases to vote for. */
export const VOTE_SPOTS = [
  { id: 'bigCyst', label: 'Big cyst' },
  { id: 'giantPimple', label: 'Giant pimple' },
  { id: 'noseCongestion', label: 'Blackheads' },
  { id: 'noseHair', label: 'Nose hair' },
  { id: 'browHair', label: 'Unibrow' },
  { id: 'beardHair', label: 'Beard hairs' },
];
export const VOTE_TOOLS = [
  { id: 'extractor', label: 'Loop' },
  { id: 'vacuum', label: 'Vacuum' },
  { id: 'spatula', label: 'Spatula' },
  { id: 'strip', label: 'Pore strip' },
  { id: 'swabs', label: 'Cotton buds' },
];

const plain = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Which choice a comment names: 0, 1, 2 or -1. "2", "!2", "#2", "2 2 2", "option 2" or the choice's name. */
export function readVote(text, options) {
  const raw = String(text ?? '');
  if (raw.length > 60) return -1;
  const t = plain(raw);
  if (!t) return -1;
  const named = options.findIndex((o) => plain(o.label) === t);
  if (named >= 0) return named;
  const words = t.replace(/^(?:vote|option|number|no|team) /, '').split(' ');
  const n = Number(words[0]);
  return /^\d$/.test(words[0]) && words.every((w) => w === words[0]) && n >= 1 && n <= options.length ? n - 1 : -1;
}

/** `n` of a list, in no fixed order. */
export function some(list, n, random = Math.random) {
  const left = [...list];
  const out = [];
  while (left.length && out.length < n) out.push(left.splice(Math.floor(random() * left.length), 1)[0]);
  return out;
}

const START = { on: true, every: 0, face: true, spot: true, tool: false };
export function cleanVoteSettings(x, was = START) {
  const out = {};
  for (const k of ['on', 'face', 'spot', 'tool']) out[k] = typeof x?.[k] === 'boolean' ? x[k] : was[k];
  out.every = x?.every !== null && x?.every !== '' && VOTE_EVERY.includes(Number(x?.every)) ? Number(x.every) : was.every;
  return out;
}

export class Vote {
  constructor(store = null, now = Date.now, random = Math.random) {
    Object.assign(this, { store, now, random });
    this.settings = { ...START };
    this.open = null; // { kind, options: [{ id, label, pic? }], left }
    this.votes = new Map(); // account -> { n }: two keys of one person share it
    this.counts = [];
    this.pending = null; // what won and still has to come: { kind, id, label, age }
    this.last = null; // the last result, for /control: { kind, label, votes, at }
    this.lastKind = '';
    this.sinceLast = 0;
    try {
      this.settings = cleanVoteSettings(JSON.parse(store?.getItem(SET_KEY) || 'null'));
      const s = JSON.parse(store?.getItem(KEY) || 'null');
      if (s && now() - s.at < SAME && s.at <= now() + 1000) {
        if (KIND[s.open?.kind] && Array.isArray(s.open.options) && s.open.options.length > 1) {
          this.open = { kind: s.open.kind, options: s.open.options.map((o) => ({ id: String(o.id), label: String(o.label), pic: o.pic || null })), left: Math.max(5000, Math.min(OPEN, Number(s.open.left) || 0)) };
          this.counts = this.open.options.map(() => 0);
          for (const [keys, n] of Array.isArray(s.votes) ? s.votes : []) if (Array.isArray(keys) && this.counts[n] !== undefined) this.put(keys, n);
        }
        if (KIND[s.pending?.kind] && s.pending.id) this.pending = { ...s.pending, age: 0 };
      }
    } catch {
      /* nothing going on */
    }
  }

  save() {
    try {
      if (!this.open && !this.pending) return void this.store?.removeItem(KEY);
      const people = new Map();
      for (const [key, v] of this.votes) if (!key.startsWith('test:')) people.set(v, [...(people.get(v) || []), key]);
      this.store?.setItem(KEY, JSON.stringify({ at: this.now(), open: this.open, votes: [...people].slice(-KEPT).map(([v, keys]) => [keys, v.n]), pending: this.pending }));
    } catch {
      /* optional */
    }
  }

  set(x) {
    this.settings = cleanVoteSettings(x, this.settings);
    if (x?.every !== undefined) this.sinceLast = 0;
    if (!this.settings.on) this.cancel();
    try {
      this.store?.setItem(SET_KEY, JSON.stringify(this.settings));
    } catch {
      /* optional */
    }
  }

  /** Opens a vote. False when one is open, or there is nothing to choose between. */
  start(kind, options) {
    if (this.open || !KIND[kind] || !(options?.length > 1)) return false;
    this.open = { kind, options: options.map(({ id, label, pic = null }) => ({ id, label, pic })), left: OPEN };
    this.votes = new Map();
    this.counts = options.map(() => 0);
    this.pending = null; // a new vote takes the place of what didn't come yet
    this.lastKind = kind;
    this.sinceLast = 0;
    this.save();
    return true;
  }

  put(keys, n) {
    const [was, ...rest] = new Set(keys.map((k) => this.votes.get(k)).filter(Boolean));
    if (was) {
      // the same person voted once with an ID and once with a handle: one of the two goes
      for (const v of rest) {
        this.counts[v.n] -= 1;
        for (const [k, x] of this.votes) if (x === v) this.votes.set(k, was);
      }
      this.counts[was.n] -= 1;
      was.n = n;
    } else if (this.votes.size >= MOST) return false;
    const v = was || { n };
    for (const k of keys) this.votes.set(k, v);
    this.counts[n] += 1;
    return true;
  }

  /** A comment while a vote is open. Null: it is no vote. Otherwise { n } or { ignored: 'noid' | 'full' }. */
  take(keys, text) {
    if (!this.open) return null;
    const n = readVote(text, this.open.options);
    if (n < 0) return null;
    if (!keys.length) return { ignored: 'noid' };
    return this.put(keys, n) ? { n } : { ignored: 'full' };
  }

  get total() {
    return this.counts.reduce((a, n) => a + n, 0);
  }

  /** Time passes while the game runs. Returns the result at the end: { kind, id, label, votes }, or { none: true }. */
  step(ms) {
    if (!this.open) {
      this.sinceLast += ms;
      return null;
    }
    this.open.left -= ms;
    if (this.open.left > 0) return null;
    const { kind, options } = this.open;
    const most = Math.max(...this.counts);
    const total = this.total;
    this.open = null;
    this.votes = new Map();
    if (!most) {
      this.save();
      return { none: true, kind };
    }
    const best = some(this.counts.map((n, i) => (n === most ? i : -1)).filter((i) => i >= 0), 1, this.random)[0]; // as many for two: one of them by chance
    const won = { kind, id: options[best].id, label: options[best].label, votes: total };
    this.last = { kind, label: won.label, votes: total, mine: most, at: this.now() };
    if (kind !== 'tool') this.pending = { kind, id: won.id, label: won.label, age: 0 };
    this.save();
    return won;
  }

  /** Is it time for the next one by itself? Returns its kind: the switched-on ones take turns. */
  due() {
    const { on, every } = this.settings;
    if (!on || !every || this.open || this.pending || this.sinceLast < every * 60e3) return null;
    const mine = VOTE_KINDS.map((k) => k.id).filter((k) => this.settings[k]);
    return mine.length ? mine[(mine.indexOf(this.lastKind) + 1) % mine.length] : null;
  }

  /** What won waits for a good moment. True when it has waited long enough. */
  late(ms) {
    if (this.pending) this.pending.age += ms;
    return !!this.pending && this.pending.age > PATIENCE;
  }

  /** It came, or it can't any more. */
  arrived() {
    this.pending = null;
    this.save();
  }

  cancel() {
    this.open = null;
    this.votes = new Map();
    this.pending = null;
    this.save();
  }

  /** The last stream is over: nothing of it goes on. */
  startOver() {
    this.cancel();
    this.last = null;
    this.sinceLast = 0;
  }

  /** Pretend viewers leave when the first real one comes. */
  dropTests() {
    for (const [key, v] of this.votes) {
      if (!key.startsWith('test:')) continue;
      this.votes.delete(key);
      this.counts[v.n] -= 1;
    }
  }

  /** What the page shows, or null: { title, last, options: [{ n, id, label, pic, votes, part }] }. */
  get shown() {
    if (!this.open) return null;
    const total = this.total;
    const most = Math.max(...this.counts);
    return {
      kind: this.open.kind,
      title: KIND[this.open.kind].title,
      last: this.open.left <= LAST_CALL,
      total,
      options: this.open.options.map((o, i) => ({ n: i + 1, ...o, votes: this.counts[i], part: total ? Math.round((this.counts[i] / total) * 100) : 0, ahead: most > 0 && this.counts[i] === most })),
    };
  }

  get status() {
    return { settings: this.settings, open: this.shown, pending: this.pending?.label || null, last: this.last };
  }
}
