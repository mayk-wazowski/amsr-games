// Turns what stream viewers do into spots on the face, and keeps the ones that don't fit
// yet in a waiting line. Plain data and rules, no React and no 3D.
//
// An event: { kind: 'comment' | 'like' | 'follow' | 'gift' | 'member', name, who?, platform?, text?, size?: 'small' | 'big' }
// `who` is the viewer's account on that platform; without it the name is used.
// A like with `counted: true` comes from a total: `count` likes from viewers we can't name.

import { randomAreaFor } from '../game/data/caseMix.js';
import { nameOnScreen } from './viewerNames.js';

/** What each action puts on the face. Change the amounts here. */
export const LIVE_RULES = {
  comment: { pimple: { juicyPimple: 1 }, blackhead: { blackhead: 1 } },
  like: { juicyPimple: 1 }, // once per viewer per stream
  follow: { giantPimple: 1 }, // once per viewer per stream
  // a face wash and a pimple party are shows of their own (specials.js), not spots
  gift: { small: { juicyPimple: 2, blackhead: 2 }, big: { giantPimple: 1, juicyPimple: 4, blackhead: 4 }, wash: { wash: 1 }, party: { party: 1 } },
  member: { giantPimple: 1, noseCongestion: 1 },
};
/** What a gift does, by its worth in US dollars. Change the amounts here: the game, the hints on screen and the admin page follow. */
export const GIFT_LEVELS = [
  { level: 'small', from: 0, label: 'A handful of pimples' },
  { level: 'big', from: 1, label: 'A giant one and a whole batch' },
  { level: 'wash', from: 5, label: 'Face wash' },
  { level: 'party', from: 10, label: 'Pimple party' },
];
const RANK = GIFT_LEVELS.map((g) => g.level);
export const giftLevel = (dollars) => GIFT_LEVELS.filter((g) => dollars >= g.from).at(-1)?.level || 'small';
/** Is `a` worth more than `b`? (A TikTok gift can grow while it is being sent.) */
export const outranks = (a, b) => RANK.indexOf(a) > RANK.indexOf(b);
const SPECIAL = new Set(['wash', 'party']);
const GIFT_SAID = { small: 'sent a handful!', big: 'sent a giant one and a whole batch!', wash: 'sent a face wash!', party: 'sent a pimple party!' };
export const WAITS = [15, 30, 60]; // seconds a viewer waits between two comment turns; the streamer picks one
export const BONUS_TURN = 5; // every 5th comment turn is a giant pimple, for viewers who stay
const COMMENT_LINE = 30; // comments waiting at most
const PAID_LINE = 150; // spots waiting at most before a subscribe is only thanked (it can be claimed later)
const GIFT_LINE = 3000; // spots from gifts and members: paid for, so there is always room (this only stops a runaway)
const LIKE_LINE = 200; // likes waiting at most
const LIKES_OWED = 5000; // likes from a total that wait for a place in that line
const MAX_GIANTS = 3;
const MAX_USED = 20000; // viewers remembered; past it the oldest are forgotten
const TRIES = 3; // a spot that didn't fit this many times lets others go first
const USED_KEY = 'poreperfect.live.used';
const SAME_STREAM = 3 * 3600e3; // after this long without a new like or follow it's a new stream
const LINE_KEY = 'poreperfect.live.line';
const SAME_LINE = 15 * 60e3; // a line this old is not picked up again after a reload
// Whose turn it is. Gifts and subscribes come first, but never hold up everyone who comments, and a pile of
// likes from a total (nobody's name on them) never holds up a viewer who is waiting to see their own name.
const TURNS = ['paid', 'paid', 'named', 'paid', 'named', 'counted'];
/** The name on a spot from a like total: YouTube doesn't say who liked. */
export const LIKE_TAG = '❤️ Like';

const GIFTS_SHOWN = 20;
const partOf = (i) => (!i.free ? 'paid' : i.counted ? 'counted' : 'named');
const SPOT_TYPES = { juicyPimple: 1, blackhead: 1, giantPimple: 1, noseCongestion: 1 };

/** Who already used their like and their follow. Kept through a reload, so a restart mid-stream is not a second chance. */
class UsedOnce {
  constructor(store) {
    this.store = store;
    this.set = new Set();
    try {
      const saved = JSON.parse(store?.getItem(USED_KEY) || 'null');
      if (saved && Date.now() - saved.at < SAME_STREAM) this.set = new Set(saved.list);
    } catch {
      /* start empty */
    }
  }

  has(key) {
    return this.set.has(key);
  }

  add(key) {
    this.set.add(key);
    if (this.set.size > MAX_USED) this.set.delete(this.set.keys().next().value);
    this.timer ??= setTimeout(() => this.save(), 1000);
  }

  save() {
    clearTimeout(this.timer);
    this.timer = undefined;
    try {
      this.store?.setItem(USED_KEY, JSON.stringify({ at: Date.now(), list: [...this.set] }));
    } catch {
      /* optional */
    }
  }

  clear() {
    this.set.clear();
    this.save();
  }
}

/** The same name however it is written: "@mia-santos" in a comment, "Mia Santos" in an alert. */
const nameKey = (name) => {
  const t = String(name || '').trim().toLowerCase();
  return t.replace(/[^\p{L}\p{N}]/gu, '') || t;
};
/** The account id, when there is a real one. (Some messages only repeat the name.) */
const accountId = ({ who, name, platform }) => {
  const id = String(who || '').trim();
  if (!id || nameKey(id) === nameKey(name)) return '';
  return platform !== 'youtube' || /^UC[\w-]{22}$/.test(id) ? id : '';
};

/**
 * What a comment asks for, in the order to try: 'follow' and 'like' are for viewers whose app
 * can't tell us they did it ("subbed", "liked"), then 'pimple' or 'blackhead'. Forgives typos.
 */
export function readComment(text) {
  const t = String(text || '').toLowerCase();
  const wants = [];
  if (/\b(subbed|subscribed|followed)\b|\bnag\W?(sub|follow)|^\W*(sub|subscribe|follow)\W*$/.test(t)) wants.push('follow');
  if (/\bliked\b|\bnag\W?like|^\W*like\W*$/.test(t)) wants.push('like');
  if (/bla?c?k?\s*-?\s*he/.test(t)) wants.push('blackhead');
  else if (/pi[mn]+[po]*l|ta?[gi]+[hy]*i?[yh]awat/.test(t)) wants.push('pimple'); // and the Tagalog word
  return wants;
}

export class LiveQueue {
  constructor(store = null) {
    this.store = store;
    this.items = []; // { type, by, kind, free, counted?, test?, gift?, due }
    this.face = new Map(); // spot on the face -> its item, until it is popped
    this.playing = null; // the face wash or pimple party going on now
    this.gifts = []; // the newest gifts, for the admin page: { id, name, level, at }
    this.giftId = Date.now() % 1e9;
    // Sharing the line: every viewer's first spot goes on soon, and a batch is spread out behind the others.
    this.clock = { paid: 0, named: 0, counted: 0 };
    this.even = {};
    this.booked = new Map(); // viewer -> the turn after their last spot
    this.turn = 0;
    this.testing = false;
    this.used = new UsedOnce(store);
    this.likesCounted = new Set(); // platforms that send a like total, so typing "liked" there would count twice
    this.wait = 30000;
    this.lastComment = new Map(); // viewer -> { at, turns }
    this.owed = []; // likes from totals that have no place in the line yet: { name, n }
    this.pickUp();
  }

  /**
   * After a reload mid-stream the line goes on where it was. A gift is paid and a subscribe is used up, so what
   * was still on the face, or playing, waits in front again.
   */
  pickUp() {
    try {
      const saved = JSON.parse(this.store?.getItem(LINE_KEY) || 'null');
      if (!saved || Date.now() - saved.at > SAME_LINE) return;
      const known = (i) => i && typeof i.by === 'string' && (SPECIAL.has(i.type) || Object.hasOwn(SPOT_TYPES, i.type));
      this.items = saved.items.filter(known).slice(0, GIFT_LINE + 1000).map((i) => ({ ...i, due: Number(i.due) || 0, tries: 0, rest: 0 }));
      this.owed = saved.owed.filter((o) => o?.n > 0 && o.n <= LIKES_OWED).slice(0, 5);
      this.gifts = Array.isArray(saved.gifts) ? saved.gifts.slice(0, GIFTS_SHOWN) : [];
      for (const i of this.items) {
        const part = partOf(i);
        this.clock[part] = this.items.reduce((m, x) => (partOf(x) === part ? Math.min(m, x.due) : m), i.due);
      }
    } catch {
      this.items = [];
      this.owed = [];
    }
  }

  /** Saves the line soon, not on every change. */
  keep() {
    if (!this.store) return;
    this.saving ??= setTimeout(() => this.save(), 1000);
    this.saving.unref?.();
  }

  save() {
    clearTimeout(this.saving);
    this.saving = undefined;
    if (this.used.timer) this.used.save(); // the two belong together: a saved spot whose subscribe isn't marked could be asked for twice
    const unpopped = [...this.face].filter(([b, i]) => !b.done && !this.replays(i)).map(([, i]) => ({ ...i, due: 0 }));
    const items = [...(this.playing ? [this.playing] : []), ...unpopped, ...this.items].filter((i) => !i.test);
    try {
      this.store?.setItem(LINE_KEY, JSON.stringify({ at: Date.now(), items, owed: this.owed, gifts: this.gifts }));
    } catch {
      /* optional */
    }
  }

  /** A spot is on the face now. It is kept in mind until it is popped. */
  landed(item, spot) {
    this.face.set(spot, item);
    this.keep();
  }

  /**
   * The spots there are on the face. One that vanished without being popped (a restart, another face) waits in front
   * again. Returns how many did.
   */
  settle(spots) {
    if (!this.face.size) return 0;
    const here = new Set(spots);
    const back = [];
    for (const [spot, item] of this.face) {
      if (!spot.done && here.has(spot)) continue;
      this.face.delete(spot);
      if (!spot.done && !this.replays(item)) back.push(item);
      this.keep(); // a popped one must not come back after a reload
    }
    if (back.length) this.putFront(back);
    return back.length;
  }

  /** How many viewers' spots are on the face, still to be popped. */
  get onFace() {
    return [...this.face.keys()].filter((b) => !b.done).length;
  }

  /** These spots make way for a pimple party, unpopped: their viewers are next in line again. */
  giveBack(spots) {
    const back = spots.map((b) => this.face.get(b)).filter(Boolean);
    spots.forEach((b) => this.face.delete(b));
    this.putFront(back);
  }

  /** A face wash or a pimple party that nobody paid for: the team goal's. */
  addSpecial(type, by) {
    this.items.push({ type, by, kind: 'goal', free: false, due: this.clock.paid });
    this.keep();
  }

  putFront(items) {
    this.items.unshift(...items.filter((i) => !i.test || this.testing).map((i) => ({ ...i, tries: 0, rest: 0, due: this.clock[partOf(i)] })));
    this.keep();
  }

  /** The next face wash or pimple party, if one is waiting. It stays ours until done() is called. */
  takeSpecial() {
    const at = this.playing ? -1 : this.items.findIndex((i) => SPECIAL.has(i.type));
    if (at < 0) return null;
    [this.playing] = this.items.splice(at, 1);
    this.playing.show = ++this.giftId; // the party's own spots carry this too
    this.keep();
    return this.playing;
  }

  specialWaits() {
    return !this.playing && this.items.some((i) => SPECIAL.has(i.type));
  }

  /** A spot of the party that is still going on: if the party has to start over, it brings this one again itself. */
  replays(item) {
    return !!this.playing && item.show === this.playing.show;
  }

  /** The show is over, or (with `again`) it was cut short and has to start over. */
  specialDone(again = false) {
    if (again && this.playing) {
      for (const [spot, item] of this.face) if (this.replays(item)) this.face.delete(spot);
      this.putFront([this.playing]);
    }
    this.playing = null;
    this.keep();
  }

  /** The newest gifts and whether everything they bring is on the face already. */
  giftLog() {
    const open = new Set([...(this.playing ? [this.playing] : []), ...this.items].map((i) => i.gift));
    return this.gifts.map((g) => ({ ...g, state: open.has(g.id) ? 'waiting' : 'done' }));
  }

  /** The first real viewer never waits behind the pretend ones. */
  dropTests() {
    this.testing = false;
    this.items = this.items.filter((i) => !i.test);
    this.gifts = this.gifts.filter((g) => !g.test);
  }

  get length() {
    return this.items.length + this.owed.reduce((sum, o) => sum + o.n, 0);
  }

  /** The streamer clears the line: comments and likes go, gifts and subscribes keep their place. */
  clearFree() {
    this.owed = [];
    this.items = this.items.filter((i) => !i.free);
    this.save();
  }

  /** Everyone can like and follow for a spot again. */
  newStream() {
    this.used.clear();
    this.lastComment.clear();
    this.likesCounted.clear();
    this.owed = [];
    this.items = [];
    this.face.clear();
    this.playing = null;
    this.gifts = [];
    this.booked.clear();
    this.save();
  }

  /**
   * Did this viewer already do this? Two accounts can share a name, so the name only decides
   * when one of the two messages came without an account id.
   */
  did(kind, evt) {
    const id = accountId(evt);
    const at = `${kind}:${evt.platform || ''}`;
    const name = nameKey(evt.name);
    return id ? this.used.has(`${at}:id:${id}`) || this.used.has(`${at}:only:${name}`) : this.used.has(`${at}:name:${name}`);
  }

  note(kind, evt) {
    const id = accountId(evt);
    const at = `${kind}:${evt.platform || ''}`;
    const name = nameKey(evt.name);
    if (id) this.used.add(`${at}:id:${id}`);
    else this.used.add(`${at}:only:${name}`);
    this.used.add(`${at}:name:${name}`);
  }

  /** Gives likes from totals their place in the line as soon as there is room. */
  payLikes() {
    let room = this.owed.length ? LIKE_LINE - this.items.filter((i) => i.kind === 'like').length : 0;
    while (room > 0 && this.owed.length) {
      const o = this.owed[0];
      const n = Math.min(room, o.n);
      for (let i = 0; i < n; i++) for (const type of Object.keys(LIVE_RULES.like)) this.items.push({ type, by: LIKE_TAG, kind: 'like', free: true, counted: true, due: this.clock.counted });
      room -= n;
      o.n -= n;
      if (!o.n) this.owed.shift();
    }
  }

  /**
   * Puts an event in the line. Returns what to say on screen, null if nothing was added,
   * or { repeat: true, name } when this viewer already used their like or follow.
   * It only promises a spot that is really in the line. When the line is full the viewer gets a plain
   * thank you ({ full: true }), and a follow stays unused, so it can still be claimed later.
   */
  push(evt, now = Date.now()) {
    const name = nameOnScreen(evt.name);
    if (evt.platform === 'test') this.testing = true;
    else if (this.testing) this.dropTests();
    const paidFull = () => this.items.filter((i) => !i.free).length >= PAID_LINE;
    let give;
    let said;
    if (evt.kind === 'comment') {
      const wants = readComment(evt.text);
      let repeat = null;
      for (const kind of ['follow', 'like']) {
        if (!wants.includes(kind) || (kind === 'like' && this.likesCounted.has(evt.platform))) continue;
        const done = this.push({ ...evt, kind, typed: true }, now);
        if (done && !done.repeat) return done;
        repeat ||= done;
      }
      const want = wants.find((w) => LIVE_RULES.comment[w]);
      if (!want) return repeat;
      const id = `${evt.platform || ''}:${accountId(evt) || nameKey(evt.name)}`;
      const last = this.lastComment.get(id);
      if (last && now - last.at < this.wait) return null; // still waiting: ignored, not queued
      if (this.items.filter((i) => i.kind === 'comment').length >= COMMENT_LINE) return null;
      const turns = (last?.turns || 0) + 1;
      this.lastComment.delete(id); // newest last
      this.lastComment.set(id, { at: now, turns });
      if (this.lastComment.size > 5000) this.lastComment.delete(this.lastComment.keys().next().value);
      const n = turns % BONUS_TURN;
      give = n ? LIVE_RULES.comment[want] : { giantPimple: 1 };
      said = n ? `added a ${want} (${n}/${BONUS_TURN})` : `stayed with us: a giant pimple!`;
    } else if (evt.kind === 'like' && evt.counted) {
      const n = Math.min(Math.max(1, evt.count || 1), LIKES_OWED - this.owed.reduce((sum, o) => sum + o.n, 0));
      if (n <= 0) return null;
      const same = this.owed.find((o) => o.name === name);
      if (same) same.n += n;
      else this.owed.push({ name, n });
      this.payLikes();
      this.keep();
      return { ...(n > 1 ? { name: `${n} viewers`, said: `liked: ${n} pimples!` } : { name, said: 'liked: a pimple!' }), big: false, as: 'like' };
    } else if (evt.kind === 'like' || evt.kind === 'follow') {
      // a typed "subbed" and YouTube's own alert, minutes later, are the same subscribe.
      // Where subscribing is the paid kind (Twitch, TikTok), typing "subbed" after it is too.
      if (this.did(evt.kind, evt) || (evt.kind === 'follow' && evt.typed && this.did('paidsub', evt))) return { repeat: true, name };
      const subs = evt.platform !== 'tiktok' && evt.platform !== 'facebook';
      if (evt.kind === 'like' && this.items.filter((i) => i.kind === 'like').length >= LIKE_LINE) return null;
      if (evt.kind === 'follow' && paidFull()) return { name, said: `${subs ? 'subscribed' : 'followed'}. Thank you!`, big: false, full: true };
      this.note(evt.kind, evt);
      give = LIVE_RULES[evt.kind];
      said = evt.kind === 'like' ? 'liked: a pimple!' : `${subs ? 'subscribed' : 'followed'}: a giant pimple!`;
    } else if (evt.kind === 'gift') {
      if (this.items.length >= GIFT_LINE) return { name, said: 'sent a gift. Thank you!', big: true, full: true };
      const level = Object.hasOwn(LIVE_RULES.gift, evt.size) ? evt.size : 'small';
      give = LIVE_RULES.gift[level];
      said = GIFT_SAID[level];
      this.gifts = [{ id: ++this.giftId, name, level, at: now, test: evt.platform === 'test' || undefined }, ...this.gifts].slice(0, GIFTS_SHOWN);
    } else if (evt.kind === 'member') {
      if (evt.sub) this.note('paidsub', evt);
      if (this.items.length >= GIFT_LINE) return { name, said: 'joined. Thank you!', big: true, full: true };
      give = LIVE_RULES.member;
      said = 'joined: a giant one and a cluster!';
    } else return null;
    const free = evt.kind === 'comment' || evt.kind === 'like';
    const test = evt.platform === 'test' || undefined;
    const gift = evt.kind === 'gift' ? this.giftId : undefined;
    const part = free ? 'named' : 'paid';
    const who = `${part}:${evt.platform || ''}:${accountId(evt) || nameKey(evt.name)}`;
    let due = Math.max(this.clock[part], this.booked.get(who) || 0);
    for (const [type, n] of Object.entries(give)) for (let i = 0; i < n; i++) this.items.push({ type, by: name, kind: evt.kind, free, test, gift, due: due++ });
    this.booked.delete(who);
    this.booked.set(who, due);
    if (this.booked.size > 2000) this.booked.delete(this.booked.keys().next().value);
    this.keep();
    return { name, said, big: evt.kind === 'gift' || !!give.giantPimple, as: evt.kind };
  }

  /**
   * Takes the next spot that can go on now. Gifts and subscribes come first, but everyone gets turns (TURNS),
   * and someone who sent a whole batch shares the line with the viewers right behind them.
   */
  next(giantsOnFace) {
    this.payLikes();
    const first = {}; // the next one in each part of the line: who has had the least so far
    const oldest = {}; // and who came first
    this.items.forEach((i, at) => {
      if (SPECIAL.has(i.type)) return;
      if (i.rest > 0) i.rest -= 1;
      else if (i.type !== 'giantPimple' || giantsOnFace < MAX_GIANTS) {
        const part = partOf(i);
        oldest[part] ||= { at };
        if (!first[part] || i.due < first[part].due) first[part] = { at, due: i.due };
      }
    });
    for (let k = 0; k < TURNS.length; k++) {
      const part = TURNS[(this.turn + k) % TURNS.length];
      let pick = first[part];
      if (!pick) continue;
      // every other turn goes to whoever came first, so new viewers can't keep the rest of a batch waiting for ever
      this.even[part] = !this.even[part];
      if (this.even[part]) this.clock[part] = Math.max(this.clock[part], pick.due);
      else pick = oldest[part];
      this.turn = (this.turn + k + 1) % TURNS.length;
      this.keep();
      return this.items.splice(pick.at, 1)[0];
    }
    return null;
  }

  /** Puts a spot back when it didn't fit. After a few tries it sits out some turns, so the others can go. */
  putBack(item) {
    item.tries = (item.tries || 0) + 1;
    if (item.tries % TRIES === 0) item.rest = 5;
    this.items.unshift(item);
  }
}

/**
 * Takes in a rush of events a few at a time, so hundreds of viewers at once never hold up a frame.
 * `each` gets every event. When far too many wait, the oldest comments go first; gifts and follows are kept.
 */
export class Inbox {
  constructor(each, { perTurn = 20, every = 30, most = 3000 } = {}) {
    Object.assign(this, { each, perTurn, every, most, waiting: [], timer: 0 });
  }

  add(evt) {
    this.waiting.push(evt);
    if (this.waiting.length > this.most) {
      const at = this.waiting.findIndex((e) => e.kind === 'comment');
      this.waiting.splice(at < 0 ? 0 : at, 1);
    }
    this.timer ||= setTimeout(() => this.turn(), 0);
  }

  turn() {
    this.timer = 0;
    this.waiting.splice(0, this.perTurn).forEach(this.each);
    if (this.waiting.length) this.timer = setTimeout(() => this.turn(), this.every);
  }

  /** The round is closing: everything that already came in still counts. */
  finish() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.waiting.splice(0).forEach(this.each);
  }

  clear() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.waiting = [];
  }
}

/** What the streamer adds by hand: { kind: 'gift' | 'member' | 'follow', size?, name? } as an event, or null when it makes no sense. */
let hand = 0;
export function byHand(cmd) {
  const { kind, size, name } = cmd || {};
  if (!['gift', 'member', 'follow'].includes(kind) || (kind === 'gift' && !RANK.includes(size))) return null;
  return { kind, name: String(name || '').slice(0, 100).trim() || 'A viewer', who: `hand-${Date.now()}-${++hand}`, platform: 'studio', ...(kind === 'gift' && { size }) };
}

/** Where a spot goes. `inView(area)` tells which parts of the face the viewers can see, so nobody's pimple lands out of the picture. */
export function spotFor(item, inView = () => true) {
  let area = randomAreaFor(item.type);
  for (let i = 0; i < 6 && !item.tries && !inView(area); i++) area = randomAreaFor(item.type);
  return [{ type: item.type, area, count: 1 }];
}
