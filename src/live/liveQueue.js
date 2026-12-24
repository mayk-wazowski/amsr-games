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
  gift: { small: { juicyPimple: 2, blackhead: 2 }, big: { giantPimple: 1, juicyPimple: 4, blackhead: 4 } },
  member: { giantPimple: 1, noseCongestion: 1 },
};
export const WAITS = [15, 30, 60]; // seconds a viewer waits between two comment turns; the streamer picks one
export const BONUS_TURN = 5; // every 5th comment turn is a giant pimple, for viewers who stay
const COMMENT_LINE = 30; // comments waiting at most
const PAID_LINE = 150; // spots from gifts, follows and members waiting at most
const LIKE_LINE = 200; // likes waiting at most
const LIKES_OWED = 5000; // likes from a total that wait for a place in that line
const MAX_GIANTS = 3;
const MAX_USED = 20000; // viewers remembered; past it the oldest are forgotten
const TRIES = 3; // a spot that didn't fit this many times lets others go first
const USED_KEY = 'poreperfect.live.used';
const SAME_STREAM = 3 * 3600e3; // after this long without a new like or follow it's a new stream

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
  else if (/pi[mn]+[po]*l/.test(t)) wants.push('pimple');
  return wants;
}

export class LiveQueue {
  constructor(store = null) {
    this.items = [];
    this.used = new UsedOnce(store);
    this.likesCounted = new Set(); // platforms that send a like total, so typing "liked" there would count twice
    this.wait = 30000;
    this.lastComment = new Map(); // viewer -> { at, turns }
    this.owed = []; // likes from totals that have no place in the line yet: { name, n }
  }

  get length() {
    return this.items.length + this.owed.reduce((sum, o) => sum + o.n, 0);
  }

  /** Everyone can like and follow for a spot again. */
  newStream() {
    this.used.clear();
    this.lastComment.clear();
    this.likesCounted.clear();
    this.owed = [];
    this.items = [];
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
      for (let i = 0; i < n; i++) for (const type of Object.keys(LIVE_RULES.like)) this.items.push({ type, by: o.name, kind: 'like', free: true });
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
      return n > 1 ? { name: `${n} viewers`, said: `liked: ${n} pimples!`, big: false } : { name, said: 'liked: a pimple!', big: false };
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
      if (paidFull()) return { name, said: 'sent a gift. Thank you!', big: true, full: true };
      const big = evt.size === 'big';
      give = LIVE_RULES.gift[big ? 'big' : 'small'];
      said = big ? 'sent a giant one and a whole batch!' : 'sent a handful!';
    } else if (evt.kind === 'member') {
      if (evt.sub) this.note('paidsub', evt);
      if (paidFull()) return { name, said: 'joined. Thank you!', big: true, full: true };
      give = LIVE_RULES.member;
      said = 'joined: a giant one and a cluster!';
    } else return null;
    const free = evt.kind === 'comment' || evt.kind === 'like';
    for (const [type, n] of Object.entries(give)) for (let i = 0; i < n; i++) this.items.push({ type, by: name, kind: evt.kind, free });
    return { name, said, big: !!give.giantPimple };
  }

  /** Takes the next spot that can go on now. Gifts and follows go before likes and comments. */
  next(giantsOnFace) {
    this.payLikes();
    const ok = (i) => !(i.rest > 0) && (i.type !== 'giantPimple' || giantsOnFace < MAX_GIANTS);
    let at = this.items.findIndex((i) => !i.free && ok(i));
    if (at < 0) at = this.items.findIndex(ok);
    for (const i of this.items) if (i.rest > 0) i.rest -= 1;
    return at < 0 ? null : this.items.splice(at, 1)[0];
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

  clear() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.waiting = [];
  }
}

export const spotFor = (item) => [{ type: item.type, area: randomAreaFor(item.type), count: 1 }];
