// What came out in this stream, all together: a number that only goes up, and the longest one with the name of the
// viewer whose spot it was. It is kept over reloads and starts over with a new stream. Plain data, no React.

const KEY = 'poreperfect.live.tally';
const STEPS = [100, 250, 500]; // then every thousand
const RECORD_GAP = 45000; // ms between two "new longest" messages
const RECORD_FROM = 6; // spots of viewers before the first record is worth a word

const START = { out: 0, spots: 0, longest: null };
const testName = (by) => /^Test\b/.test(by || '');

export class Tally {
  constructor(store = null, now = Date.now) {
    this.store = store;
    this.now = now;
    this.onNews = null; // (name, said) of something worth a message
    this.onSpot = null; // hears of every spot that is done (clips.js)
    this.lastRecord = -Infinity;
    this.field = { id: null, out: 0 };
    this.state = { ...START };
    try {
      const s = JSON.parse(store?.getItem(KEY) || 'null');
      const n = (x) => Math.max(0, Math.round(Number(x)) || 0);
      if (s) this.state = { out: n(s.out), spots: n(s.spots), longest: s.longest?.mm > 0 ? { mm: Number(s.longest.mm), by: String(s.longest.by || '').slice(0, 40) } : null };
    } catch {
      /* from zero */
    }
  }

  save() {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* optional */
    }
  }

  startOver() {
    this.state = { ...START };
    this.field = { id: null, out: 0 };
    this.lastRecord = -Infinity;
    this.save();
  }

  add(n) {
    if (!(n > 0)) return;
    const was = this.state.out;
    this.state.out += n;
    const next = STEPS.find((x) => x > was) || (Math.floor(was / 1000) + 1) * 1000;
    if (this.state.out >= next) {
      this.onNews?.(next.toLocaleString('en-US'), 'cleared together!');
      this.save();
    }
  }

  /** An event of the treatment: pores and hairs one by one, and every spot that is done. */
  hear(e) {
    if (e.type === 'blemishDone') this.onSpot?.(e);
    if (e.type === 'pores' || e.type === 'hairs') {
      // each of these says how many are out of its own nose or eyebrow so far
      const id = `${e.type}-${e.id ?? ''}`;
      const before = this.field.id === id && e.out >= this.field.out ? this.field.out : 0;
      this.field = { id, out: e.out };
      this.add(e.out - before);
      if (e.type === 'pores') this.measure(e.longest, null);
    } else if (e.type === 'blemishDone' && e.many) this.save(); // its pores or hairs were counted already
    else if (e.type === 'blemishDone') {
      this.state.spots += e.by ? 1 : 0;
      this.add(1);
      this.measure(e.mm, e.by);
      this.save();
    }
  }

  measure(mm, by) {
    if (!(mm > 0)) return;
    const { longest } = this.state;
    const len = Math.round(mm * 10) / 10;
    if (longest && len <= longest.mm) return;
    if (testName(by)) return; // pretend viewers hold no record
    this.state.longest = { mm: len, by: by || '' };
    const now = this.now();
    if (!by || !longest || this.state.spots < RECORD_FROM || now - this.lastRecord < RECORD_GAP) return;
    this.lastRecord = now;
    this.onNews?.(by, `has the longest one: ${len} mm!`);
  }

  get status() {
    return { ...this.state };
  }
}
