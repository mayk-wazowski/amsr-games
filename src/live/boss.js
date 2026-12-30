// The boss: one enormous pimple the whole chat wears down together. The streamer starts it on /control, or lets one
// come by itself now and then. Three things hit it, and each has its own way of keeping the fight a good length:
//   the chat   every viewer who types "pop", once per cooldown. All of them together do about the same whether 6 or
//              10,000 people type, so no crowd ends it at once and no small one is left alone with it
//   gifts      by what they are worth, on top of the spots they bring anyway
//   the hands  the streamer's own squeezing (or "Just watch"). That alone finishes it too, in about two minutes
// Only plain numbers here, no React and no 3D: bossFight.js puts it on the face, LiveLayer.jsx draws the bar.
import { nameOnScreen } from './viewerNames.js';

const KEY = 'poreperfect.live.boss';
const EVERY_KEY = 'poreperfect.live.bossevery';
const SAME = 15 * 60e3; // ms: an unfinished one that is older belongs to another stream
export const BOSS_CHOICES = [0, 10, 15, 20, 30, 45, 60]; // minutes between two that come by themselves, 0: never
export const BOSS_WORD = 'pop';

const ALONE = 115; // seconds the hands need with no help
const CHAT = 120; // seconds a chat of six or more needs with no help
const FULL = 6; // viewers typing from which the chat does all it can
const MOST_EACH = 0.05; // of the whole health, one viewer's hit at most
const GIFT_SPEED = 0.05; // of the health a second at most, so a rush of gifts is still a fight of 20 seconds
const OWED = 30; // seconds of chat hits that may wait: more than that is a flood, and only the names are kept
const FINISH = 0.3; // of the health a second when the stream is ending
const STAGES = [0.75, 0.5, 0.25]; // where the skin gives way a little more
const KEPT = 40; // names saved for a reload
const MOST = 40000; // viewers remembered in one fight
const LATELY = 3 * 60e3; // ms: who typed something in this time counts as the crowd

/** The word that hits it: "pop", also "Pop!!", "POP POP" or "poooop pop". */
export function readHit(text) {
  const raw = String(text ?? '');
  if (raw.length > 100) return false;
  const words = raw.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.length > 0 && words.every((w) => /^p(?:op)+$/.test(w.replace(/p+/g, 'p').replace(/o{3,}/g, 'o')));
}

/** What a gift takes off, by its worth in dollars: under $1 3 percent, $1 5, $5 11, $20 22, 35 at most. */
export const giftHit = (worth) => (worth >= 1 ? Math.min(0.35, 0.05 * Math.sqrt(worth)) : 0.03);
export const MEMBER_HIT = 0.08;
export const cleanBossEvery = (n, was = 0) => (BOSS_CHOICES.includes(Number(n)) && n !== null && n !== '' ? Number(n) : was);

export class Boss {
  constructor(store = null, now = Date.now) {
    this.store = store;
    this.now = now;
    this.crowd = new Map(); // who typed something lately -> when
    this.every = 0;
    this.sinceLast = 0; // ms of play since the last one
    this.clear();
    try {
      this.every = cleanBossEvery(store?.getItem(EVERY_KEY));
      const s = JSON.parse(store?.getItem(KEY) || 'null');
      if (s && now() - s.at < SAME && s.left > 0 && s.left <= 1) {
        this.on = true;
        this.left = s.left;
        this.gifts = Math.max(0, Number(s.gifts) || 0);
        this.others = Math.max(0, Math.round(Number(s.others)) || 0);
        for (const h of Array.isArray(s.helpers) ? s.helpers.slice(0, KEPT) : []) {
          if (!Array.isArray(h?.keys) || typeof h.name !== 'string') continue;
          const one = { name: h.name, did: Number(h.did) || 0, gift: !!h.gift, at: Number(h.at) || 0 };
          for (const key of h.keys) this.helpers.set(String(key), one);
        }
      }
    } catch {
      /* no fight going on */
    }
  }

  clear() {
    this.on = false;
    this.left = 1; // of its health, 1 to 0
    this.chat = 0; // hits that came in and still have to show
    this.gifts = 0;
    this.helpers = new Map(); // viewer -> { name, did, gift, at }
    this.others = 0; // helpers from before a reload whose names weren't kept
    this.ending = false;
    this.stage = 0;
  }

  /** false: one is there already. */
  start() {
    if (this.on) return false;
    this.clear();
    this.on = true;
    this.sinceLast = 0;
    this.save();
    return true;
  }

  /** It is gone, popped or sent away. The names stay until the next one. */
  over() {
    this.on = false;
    this.sinceLast = 0;
    this.save();
  }

  /** The stream is ending: it goes down by itself in a few seconds. */
  finish() {
    this.ending = true;
  }

  setEvery(n) {
    this.every = cleanBossEvery(n, this.every);
    this.sinceLast = 0;
    try {
      this.store?.setItem(EVERY_KEY, String(this.every));
    } catch {
      /* optional */
    }
  }

  /** Time in which nothing else is going on. True when one should come by itself now. */
  wait(ms) {
    if (this.on || !this.every) return false;
    this.sinceLast += ms;
    return this.sinceLast >= this.every * 60e3;
  }

  save() {
    try {
      if (!this.on) {
        this.store?.removeItem(KEY);
        return;
      }
      const all = new Map(); // each person once, with all their keys
      for (const [key, h] of this.helpers) if (!key.startsWith('test:')) all.set(h, [...(all.get(h) || []), key]);
      const top = [...all.keys()].sort(best).slice(0, KEPT).map((h) => ({ ...h, keys: all.get(h) }));
      this.store?.setItem(KEY, JSON.stringify({ at: this.now(), left: Math.max(0.01, this.left), gifts: this.gifts, helpers: top, others: this.others + all.size - top.length }));
    } catch {
      /* optional */
    }
  }

  /** Somebody typed something: they are here. */
  saw(key) {
    if (!key) return;
    this.crowd.delete(key); // newest last
    this.crowd.set(key, this.now());
    if (this.crowd.size > MOST) this.crowd.delete(this.crowd.keys().next().value);
  }

  /** How many people the chat has right now. */
  people() {
    const from = this.now() - LATELY;
    for (const [key, at] of this.crowd) {
      if (at >= from) break;
      this.crowd.delete(key);
    }
    return this.crowd.size;
  }

  /** How much the chat does in a second at most: a little more with a big crowd, never more than twice. */
  get chatSpeed() {
    return Math.min(2, Math.max(1, (this.people() / FULL) ** 0.12)) / CHAT;
  }

  helper(key, name, did, gift) {
    const h = this.helpers.get(key) || { name: nameOnScreen(name), did: 0, gift: false, at: 0 };
    h.did += did;
    h.gift ||= gift;
    this.helpers.set(key, h);
    if (this.helpers.size > MOST) {
      this.helpers.delete(this.helpers.keys().next().value);
      this.others += 1;
    }
    return h;
  }

  /**
   * One viewer typed the word. keys: whose account it is (LiveQueue.keysOf). cooldown: seconds until their next one.
   * Returns { name, took } or { ignored: 'cooldown' | 'noid' }.
   */
  type(keys, name, cooldown) {
    if (!this.on) return null;
    if (!keys.length) return { ignored: 'noid' };
    const now = this.now();
    for (const key of keys) {
      const passed = now - (this.helpers.get(key)?.at || -Infinity);
      if (passed >= 0 && passed < cooldown * 1000) return { ignored: 'cooldown' };
    }
    this.saw(keys[0]);
    const speed = this.chatSpeed;
    // everybody who is here types about once in a cooldown: shared out so that all of them together reach the speed
    const took = Math.min(MOST_EACH, (speed * cooldown) / Math.max(FULL, this.people()));
    this.chat = Math.min(speed * OWED, this.chat + took);
    const [key, ...same] = keys;
    const h = this.helper(key, name, took, false);
    h.at = now;
    for (const k of same) this.helpers.set(k, h); // the same person under their other key
    return { name: h.name, took };
  }

  /** A gift or a new member. It never waits for a cooldown. */
  give(key, name, part) {
    if (!this.on) return null;
    this.gifts += part;
    return { name: this.helper(key, name, part, true).name, took: part };
  }

  /** The streamer's hands: `share` of a second of squeezing at full strength. */
  squeeze(share) {
    if (this.on && share > 0) this.left = Math.max(0, this.left - share / ALONE);
  }

  /** Time passes: what came in shows on the bar, never all at once. Returns 'crack' when the skin gives way a little more, 'down' when it is finished, or null. */
  step(seconds) {
    if (!this.on) return null;
    const chat = Math.min(this.chat, this.chatSpeed * seconds);
    const gifts = Math.min(this.gifts, GIFT_SPEED * seconds);
    this.chat -= chat;
    this.gifts -= gifts;
    this.left = Math.max(0, this.left - chat - gifts - (this.ending ? FINISH * seconds : 0));
    if (this.left < 1e-6) {
      this.left = 0;
      return 'down';
    }
    const stage = STAGES.filter((s) => this.left <= s).length;
    if (stage === this.stage) return null;
    const more = stage > this.stage;
    this.stage = stage;
    return more ? 'crack' : null;
  }

  /** Who helped: gifts first, then who did the most. { names, more } with the number of the others. */
  thanks(most = 6) {
    const all = [...new Set(this.helpers.values())].sort(best);
    const names = [...new Set(all.map((h) => h.name))].filter((n) => n !== 'A viewer' && n !== 'Someone').slice(0, most);
    return { names, more: Math.max(0, all.length + this.others - names.length), all: all.length + this.others };
  }

  /** Pretend viewers leave when the first real one comes. */
  dropTests() {
    for (const map of [this.helpers, this.crowd]) for (const key of map.keys()) if (key.startsWith('test:')) map.delete(key);
  }

  get status() {
    return { on: this.on, left: Math.round(this.left * 1000) / 1000, every: this.every, helped: this.on ? new Set(this.helpers.values()).size + this.others : 0 };
  }
}

const best = (a, b) => !!b.gift - !!a.gift || b.did - a.did;
