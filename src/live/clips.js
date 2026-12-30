// The best moments of a stream, to cut Shorts from the recording afterwards. The streamer marks one on /control (button
// or the C key), and the game marks the big ones by itself: a boss, a huge pimple from a gift, a big cyst, a very long
// one. Viewers see nothing of it. Every moment keeps its real time, so when the start of the stream is set late, or was
// wrong, all times in the list follow. Plain data, no React.
import { nameOnScreen } from './viewerNames.js';

const KEY = 'poreperfect.live.clips';
const SAME = 6 * 3600e3; // ms: a list older than this is from another stream (/control still has it)
export const MOST = 150; // moments in one stream
/** kind -> its name in the list, and the seconds to keep before and after the moment. */
export const CLIP_KINDS = {
  you: { label: 'Marked by you', before: 30, after: 5 }, // the button is pressed after the fun part
  boss: { label: 'Boss popped', before: 25, after: 12 },
  big: { label: 'Huge pimple', before: 14, after: 8 },
  cyst: { label: 'Big cyst', before: 25, after: 8 },
  long: { label: 'Long one', before: 9, after: 5 },
};
const GAP = { boss: 0, big: 45e3, cyst: 180e3, long: 120e3 }; // ms between two the game marks, so the list stays short
const TWICE = 1500; // ms: a double press is one mark
const BIG_FROM = 1.15; // sizes of a giant one, 1 = one from the chat: gifts from about $5
const LONG_FROM = 17; // mm of a strand; a giant one's rope doesn't count, those are all long

const newId = () => Math.random().toString(36).slice(2, 10);
const two = (n) => String(n).padStart(2, '0');
/** 5025 -> "1:23:45", 65 -> "1:05": the way YouTube shows it. */
export function asTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** One moment for a reader: { at, from, to, label, by }, with times counted from the start of the stream. */
export function clipLine(c, start) {
  const kind = CLIP_KINDS[c.kind] || CLIP_KINDS.you;
  const at = (c.at - start) / 1000;
  return { id: c.id, at: asTime(at), from: asTime(at - kind.before), to: asTime(at + kind.after), label: c.what || kind.label, by: c.by || '' };
}

/** The whole list as text, oldest first. */
export function clipsText({ list, start }) {
  const day = new Date(start).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
  const rows = [...list].sort((a, b) => a.at - b.at).map((c) => {
    const l = clipLine(c, start);
    return `${l.from} to ${l.to}  ${l.label}${l.by ? `, ${l.by}` : ''}`;
  });
  return [`Moments for Shorts, ${day}`, `Counted from ${new Date(start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}, when the stream started`, '', ...rows].join('\n');
}

const clean = (c) => c && Number.isFinite(c.at) && Object.hasOwn(CLIP_KINDS, c.kind) && { id: Number(c.id) || 0, at: c.at, kind: c.kind, what: String(c.what || '').slice(0, 60), by: String(c.by || '').slice(0, 60) };

export class Clips {
  constructor(store = null, now = Date.now) {
    this.store = store;
    this.now = now;
    this.last = {};
    this.id = 0;
    this.start = now();
    this.stream = newId(); // tells two streams apart
    this.sure = false; // the streamer said when the stream started
    this.list = []; // newest last
    try {
      const s = JSON.parse(store?.getItem(KEY) || 'null');
      if (s && Array.isArray(s.list)) {
        this.list = s.list.map(clean).filter(Boolean).slice(-MOST);
        if (Number.isFinite(s.start)) this.start = s.start;
        this.sure = !!s.sure;
        if (typeof s.stream === 'string') this.stream = s.stream;
        this.id = this.list.reduce((m, c) => Math.max(m, c.id), 0);
        if (now() - Math.max(this.start, this.list.at(-1)?.at || 0) > SAME) this.startOver();
      }
    } catch {
      /* an empty list */
    }
  }

  save() {
    try {
      this.store?.setItem(KEY, JSON.stringify({ stream: this.stream, start: this.start, sure: this.sure, list: this.list }));
    } catch {
      /* optional */
    }
  }

  /** Marks this moment. Returns false when it is too close to the last one of its kind. */
  mark(kind, { by = '', what = '' } = {}) {
    if (!Object.hasOwn(CLIP_KINDS, kind)) return false;
    const now = this.now();
    const passed = now - (this.last[kind] ?? -Infinity);
    if (passed >= 0 && passed < (GAP[kind] ?? TWICE)) return false;
    this.last[kind] = now;
    this.list.push({ id: ++this.id, at: now, kind, what: String(what).slice(0, 60), by: by ? nameOnScreen(by) : '' });
    if (this.list.length > MOST) {
      // the oldest long one goes first, then the oldest huge one; what the streamer marked stays longest
      const at = ['long', 'big', 'cyst', 'boss'].map((k) => this.list.findIndex((c) => c.kind === k)).find((i) => i >= 0);
      this.list.splice(at ?? 0, 1);
    }
    this.save();
    return true;
  }

  /** A spot is done: { type, by, mm, size }. Marks it when it was a big or a very long one. */
  spot({ type, by, mm = 0, size = 1, test = false }) {
    if (test) return false;
    if (type === 'giantPimple') return size >= BIG_FROM && this.mark('big', { by });
    if (type === 'bigCyst') return this.mark('cyst', { by });
    return mm >= LONG_FROM && this.mark('long', { by, what: `Long one, ${Math.round(mm)} mm` });
  }

  remove(id) {
    this.list = this.list.filter((c) => c.id !== id);
    this.save();
  }

  /** When the recording began: now, or the time of day the streamer typed. */
  startedAt(at = this.now()) {
    if (!Number.isFinite(at)) return;
    this.start = at;
    this.sure = true;
    this.save();
  }

  /** A new stream: an empty list that counts from now. */
  startOver() {
    this.list = [];
    this.last = {};
    this.start = this.now();
    this.stream = newId();
    this.sure = false;
    this.save();
  }

  get status() {
    return { stream: this.stream, start: this.start, sure: this.sure, list: this.list };
  }
}

/**
 * What /control remembers by itself, so the list is still there when the game is closed, and the last stream's when a new
 * one has begun: { now, before }, each { stream, start, sure, list }.
 */
export function keepClips(kept, fresh) {
  if (!fresh?.stream || !Array.isArray(fresh.list)) return kept;
  const { now = null, before = null } = kept || {};
  if (now && now.stream !== fresh.stream && now.list.length) return { now: fresh, before: now };
  return { now: fresh, before };
}

/** "20:05" or "20:05:30" from the time field for the start of the stream: that time today, or yesterday when it is still to come. NaN when it is no time. */
export function startFrom(text, now = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(text || '').trim());
  if (!m || m[1] > 23 || m[2] > 59 || (m[3] || 0) > 59) return NaN;
  const d = new Date(now);
  d.setHours(m[1], m[2], m[3] || 0, 0);
  return d.getTime() > now ? d.getTime() - 24 * 3600e3 : d.getTime();
}
