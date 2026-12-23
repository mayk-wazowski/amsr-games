// Turns what stream viewers do into spots on the face, and keeps the ones that don't fit
// yet in a waiting line. Plain data and rules, no React and no 3D.
//
// An event: { kind: 'comment' | 'like' | 'follow' | 'gift' | 'member', name, who?, platform?, text?, size?: 'small' | 'big' }
// `who` is the viewer's account on that platform; without it the name is used.

import { randomAreaFor } from '../game/data/caseMix.js';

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
const READY_SHOWN = 5000; // how long "ready" stays up after the wait
const COMMENT_LINE = 30; // comments waiting at most; gifts and follows are never dropped
const LIKE_LINE = 200; // likes waiting at most
const MAX_GIANTS = 3;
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
    this.timer ??= setTimeout(() => this.save(), 1000);
  }

  save() {
    clearTimeout(this.timer);
    this.timer = undefined;
    try {
      this.store?.setItem(USED_KEY, JSON.stringify({ at: Date.now(), list: [...this.set].slice(-20000) }));
    } catch {
      /* optional */
    }
  }

  clear() {
    this.set.clear();
    this.save();
  }
}

const cleanName = (name) => String(name || '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 18) || 'Someone';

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
    this.lastComment = new Map(); // viewer -> { at, name, turns }
  }

  get length() {
    return this.items.length;
  }

  /** Everyone can like and follow for a spot again. */
  newStream() {
    this.used.clear();
    this.lastComment.clear();
    this.items = [];
  }

  /**
   * Puts an event in the line. Returns what to say on screen, null if nothing was added,
   * or { repeat: true, name } when this viewer already used their like or follow.
   */
  push(evt, now = Date.now()) {
    const name = cleanName(evt.name);
    const ids = [evt.who, evt.name].filter(Boolean).map((x) => `${evt.platform || ''}:${String(x).trim().replace(/^@/, '').toLowerCase()}`);
    const id = ids[0];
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
      const last = this.lastComment.get(id);
      if (last && now - last.at < this.wait) return null; // still waiting: ignored, not queued
      if (this.items.filter((i) => i.kind === 'comment').length >= COMMENT_LINE) return null;
      const turns = (last?.turns || 0) + 1;
      this.lastComment.delete(id); // newest last
      this.lastComment.set(id, { at: now, name, turns });
      if (this.lastComment.size > 5000) this.lastComment.delete(this.lastComment.keys().next().value);
      const n = turns % BONUS_TURN;
      give = n ? LIVE_RULES.comment[want] : { giantPimple: 1 };
      said = n ? `added a ${want} (${n}/${BONUS_TURN})` : `stayed for ${turns} turns: a giant pimple!`;
    } else if (evt.kind === 'like' || evt.kind === 'follow') {
      // a typed "subbed" and YouTube's own alert, minutes later, are the same subscribe: match the name too
      const keys = (evt.platform === 'tiktok' ? ids.slice(0, 1) : ids).map((x) => `${evt.kind}:${x}`);
      if (!evt.counted && keys.some((k) => this.used.has(k))) return { repeat: true, name };
      if (evt.kind === 'like' && this.items.filter((i) => i.kind === 'like').length >= LIKE_LINE) return null;
      if (!evt.counted) keys.forEach((k) => this.used.add(k));
      give = LIVE_RULES[evt.kind];
      said = evt.kind === 'like' ? 'liked: a pimple!' : `${evt.platform !== 'tiktok' && evt.platform !== 'facebook' ? 'subscribed' : 'followed'}: a giant pimple!`;
    } else if (evt.kind === 'gift') {
      const big = evt.size === 'big';
      give = LIVE_RULES.gift[big ? 'big' : 'small'];
      said = big ? 'sent a giant one and a whole batch!' : 'sent a handful!';
    } else if (evt.kind === 'member') {
      give = LIVE_RULES.member;
      said = 'joined: a giant one and a cluster!';
    } else return null;
    for (const [type, n] of Object.entries(give)) for (let i = 0; i < n; i++) this.items.push({ type, by: name, kind: evt.kind, free: evt.kind === 'comment' || evt.kind === 'like' });
    return { name, said, big: !!give.giantPimple };
  }

  /** Viewers waiting for their next comment turn, soonest first, and those who just became ready. */
  waiting(now = Date.now()) {
    const out = [];
    for (const [id, v] of this.lastComment) {
      const left = v.at + this.wait - now;
      if (left > -READY_SHOWN) out.push({ id, name: v.name, left: Math.max(0, Math.ceil(left / 1000)), turn: v.turns % BONUS_TURN });
    }
    return out.sort((a, b) => a.left - b.left);
  }

  /** Takes the next spot that can go on now. Gifts and follows go before likes and comments. */
  next(giantsOnFace) {
    const ok = (i) => i.type !== 'giantPimple' || giantsOnFace < MAX_GIANTS;
    let at = this.items.findIndex((i) => !i.free && ok(i));
    if (at < 0) at = this.items.findIndex(ok);
    return at < 0 ? null : this.items.splice(at, 1)[0];
  }

  /** Puts a spot back at the front when it didn't fit. */
  putBack(item) {
    this.items.unshift(item);
  }
}

export const spotFor = (item) => [{ type: item.type, area: randomAreaFor(item.type), count: 1 }];
