// What the left side of the stream page shows: the newest comments, the newest subscribers, how many
// likes there are, and who liked or sent a gift, as the platforms report it. It is only shown: none of it does anything in the game. Strangers write all of this and it goes out live, so every word is
// cleaned here, only a few lines are kept, and they come in one at a time so people can read them.
import { LINK, isRude, nameOnScreen, oneLine } from './viewerNames.js';
import { COOLDOWN, readCommand } from './liveQueue.js';
import { readHit } from './boss.js';

export const WALL_EVERY = 1100; // ms between two new lines
const COMMENTS = 16; // shown at most: as many as fit, the newest ones
const EVENTS = 10; // the newest subscribers and gifts, in one list
const NAMES = 4; // in each of the lists of names
const WAITING = 6; // the newest ones kept while others are being shown
const LONGEST = 90; // letters in one comment
const REMEMBER = 5000; // viewers whose like was already counted
const SAME_TEXT = 2; // the same sentence from different people: a copied message doesn't fill the list
const HITS = 4; // "pop" comments, or votes, in the list at once
const VIEWERS_OLD = 150e3; // ms: the app sends the number of viewers every half minute. An older one is not shown any more
const SAME_WALL = 15 * 60e3; // older than this it was another stream (the same as the waiting line)

const PHONE = /(?:\d[\s().+-]*){8,}/;

/** A comment as plain, short text, or '' when it should stay off the screen (a link, a phone number, rude words, nothing to read). */
export function commentOnScreen(text) {
  const t = oneLine(String(text || '').slice(0, 600))
    .replace(/(\p{M}{2})\p{M}+/gu, '$1') // stacked accents that spill over other lines
    .replace(/(.)\1{5,}/gu, '$1$1$1$1$1')
    .trim();
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(t) || LINK.test(t) || PHONE.test(t) || isRude(t) || isRude(String(text).slice(0, 600))) return '';
  const letters = [...t];
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST - 1).join('').trim()}…` : t;
}

const NOBODY = new Set(['A viewer', 'Someone']); // what nameOnScreen makes of a name that can't be shown
const NAMED = ['subs', 'likers', 'gifts'];
const LISTS = ['comments', ...NAMED];
/** "@mia-santos" and "Mia Santos" are one person. */
const sameName = (name) => String(name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || name;

export class ChatWall {
  constructor() {
    this.id = 0;
    this.cooldown = { ...COOLDOWN }; // for the instructions beside the game
    this.full = false; // the line has no place for commands now
    this.ending = null; // the stream is ending: 'last' | 'bye' (ending.js)
    this.quiet = false; // the streamer hid the comments
    this.commands = true; // off: only gifts and members bring something, so the page says what gifts do
    this.payLine = true; // may the page speak of Super Chats?
    this.camera = false; // a frame beside the game for the streamer's camera
    this.boss = false; // a boss is on the face: the page says how to hit it (boss.js)
    this.vote = null; // the open vote, for the page (vote.js)
    this.popped = null; // how much came out in this stream, or null while the streamer hides it
    this.look = undefined; // the colours the streamer picked (looks.js)
    this.clear();
  }

  /** A new stream starts empty. */
  clear() {
    this.comments = [];
    this.subs = []; // subscribers, followers and paid members
    this.likers = []; // people who liked
    this.gifts = []; // people who sent a gift
    this.events = []; // both of them in the order they came: { id, name, kind: 'sub' | 'member' | 'gift', paid, at }
    this.top = null; // the biggest gift of this stream: { name, paid, worth }
    this.waiting = { comments: [], subs: [], likers: [], gifts: [] };
    this.liked = new Set(); // whose like is in the number
    this.named = 0;
    this.total = {}; // platform -> its own like total
    this.watching = new Map(); // platform -> how many are watching now, and when that came in
    this.testing = false;
    this.changed = true;
  }

  get likes() {
    return this.named + Object.values(this.total).reduce((a, b) => a + b, 0);
  }

  /** How many people are watching, on all platforms together, or null when nobody says. */
  viewers(now = Date.now()) {
    const known = [...this.watching.values()].filter((v) => now - v.at < VIEWERS_OLD);
    return known.length ? known.reduce((a, v) => a + v.total, 0) : null;
  }

  wait(kind, item) {
    const list = this.waiting[kind];
    list.push(item);
    // too many at once: one-word requests ("pimple") and likes give way first, then the oldest
    if (list.length > WAITING) list.splice(Math.max(0, list.findIndex((x) => x.small)), 1);
  }

  /** Takes a Live event (see liveQueue.js), or { kind: 'likesCounted', platform, total }. */
  add(evt, now = Date.now()) {
    const test = evt.platform === 'test';
    if (evt.kind === 'viewers') {
      if (this.testing && !test) this.dropTests();
      if (test) this.testing = true;
      this.watching.set(evt.platform, { total: evt.total, at: now });
      return;
    }
    if (test) this.testing = true;
    else if (this.testing) this.dropTests();
    if (evt.kind === 'likesCounted') {
      if (Number.isInteger(evt.total) && this.total[evt.platform] !== evt.total) {
        this.total[evt.platform] = evt.total;
        this.changed = true;
      }
      return;
    }
    const thank = (what) => this.wait({ sub: 'subs', gift: 'gifts' }[what] || 'likers', { what, name: evt.name, test, small: what === 'like', kind: what === 'sub' && evt.kind === 'member' ? 'member' : what, paid: evt.paid || '', at: now });
    if (evt.kind === 'comment') {
      this.wait('comments', { name: evt.name, text: evt.text, test, small: !!readCommand(evt.text) || readHit(evt.text) || !!evt.vote, vote: !!evt.vote });
    } else if (evt.kind === 'like') {
      const who = `${evt.platform}:${evt.who || evt.name}`;
      if (this.liked.has(who)) return;
      this.liked.add(who);
      if (this.liked.size > REMEMBER) this.liked.delete(this.liked.values().next().value);
      this.named += 1;
      this.changed = true;
      thank('like');
    } else if (evt.kind === 'follow' || evt.kind === 'member') thank('sub');
    else if (evt.kind === 'gift') {
      thank('gift');
      const name = nameOnScreen(evt.name);
      if (evt.paid && evt.worth > (this.top?.worth || 0) && !NOBODY.has(name)) {
        this.top = { name, paid: evt.paid, worth: evt.worth, test };
        this.changed = true;
      }
    }
  }

  /** The instructions beside the game name the cooldowns, so they follow the streamer's settings. */
  setCooldown(c) {
    this.cooldown = c;
    this.changed = true;
  }

  /** What the page around the game has to know: { full, ending, quiet }. */
  tell(now) {
    for (const [k, v] of Object.entries(now)) {
      if (this[k] === v) continue;
      this[k] = v;
      this.changed = true;
    }
  }

  /** The open vote, or null. It is made new each time, so it is compared by what is in it. */
  tellVote(vote) {
    if (JSON.stringify(vote) === JSON.stringify(this.vote)) return;
    this.vote = vote;
    this.changed = true;
  }

  /** The first real viewer sweeps the pretend ones away. */
  dropTests() {
    for (const k of LISTS) {
      this[k] = this[k].filter((x) => !x.test);
      this.waiting[k] = this.waiting[k].filter((x) => !x.test);
    }
    this.events = this.events.filter((x) => !x.test);
    if (this.top?.test) this.top = null;
    for (const who of this.liked) {
      if (!who.startsWith('test:')) continue;
      this.liked.delete(who);
      this.named -= 1;
    }
    delete this.total.test;
    this.watching.delete('test');
    this.testing = false;
    this.changed = true;
  }

  /** Every WALL_EVERY ms: one waiting comment and one waiting name of each list move onto the screen. Returns what to show, or null when nothing changed. */
  tick(now = Date.now()) {
    const viewers = this.viewers(now);
    if (viewers !== this.shownViewers) this.changed = true;
    for (let c = this.waiting.comments.shift(); c; c = this.waiting.comments.shift()) {
      const text = commentOnScreen(c.text);
      if (!text) continue;
      const name = nameOnScreen(c.name);
      if (!c.small && this.comments.filter((x) => x.name !== name && sameName(x.text) === sameName(text)).length >= SAME_TEXT) continue;
      // hits on the boss show as they come, a few of them: what people really say stays readable
      if (readHit(text) || c.vote) {
        const hits = this.comments.filter((x) => readHit(x.text) || x.vote);
        if (hits.length >= HITS) this.comments = this.comments.filter((x) => x !== hits[0]);
      }
      // the same person saying the same thing again takes the place of the first
      this.comments = [...this.comments.filter((x) => x.name !== name || x.text !== text), { id: ++this.id, name, text, test: c.test, ...(c.vote && { vote: true }) }].slice(-COMMENTS);
      this.changed = true;
      break;
    }
    for (const k of NAMED) {
      const line = this.waiting[k];
      for (let t = line.shift(); t; t = line.shift()) {
        const name = nameOnScreen(t.name);
        if (NOBODY.has(name)) continue;
        const again = this[k].some((x) => sameName(x.name) === sameName(name) && x.what === t.what);
        if (k === 'gifts' || (k === 'subs' && !again)) {
          this.events = [{ id: ++this.id, name, kind: t.kind || t.what, paid: t.paid || '', at: t.at || now, test: t.test }, ...this.events].slice(0, EVENTS);
          this.changed = true;
        }
        if (again) continue;
        this[k] = [{ id: ++this.id, name, what: t.what, test: t.test }, ...this[k]].slice(0, NAMES);
        this.changed = true;
        break;
      }
    }
    return this.changed ? this.show() : null;
  }

  /** What to keep for a reload in the middle of a stream (without the pretend viewers). */
  pack(now = Date.now()) {
    const real = (list) => list.filter((x) => !x.test);
    const { test: _test, ...total } = this.total;
    const liked = [...this.liked];
    const pretend = liked.filter((who) => who.startsWith('test:')).length;
    return { at: now, comments: real(this.comments), subs: real(this.subs), likers: real(this.likers), gifts: real(this.gifts), events: real(this.events), top: this.top?.test ? null : this.top, liked: liked.filter((who) => !who.startsWith('test:')), named: this.named - pretend, total };
  }

  /** Goes on from what pack() kept, unless it is from another stream. */
  unpack(saved, now = Date.now()) {
    if (!saved || !(now - saved.at < SAME_WALL)) return;
    for (const k of LISTS) {
      // an older version kept the people who sent a gift among the likes
      const list = Array.isArray(saved[k]) ? saved[k].filter((x) => x && typeof x.name === 'string' && (k !== 'likers' || x.what !== 'gift')) : [];
      this[k] = list.map((x) => ({ ...x, id: ++this.id }));
    }
    if (Array.isArray(saved.events)) this.events = saved.events.filter((x) => x && typeof x.name === 'string' && typeof x.kind === 'string').slice(0, EVENTS).reverse().map((x) => ({ ...x, id: ++this.id })).reverse();
    if (typeof saved.top?.name === 'string' && saved.top.worth > 0) this.top = saved.top;
    this.liked = new Set(Array.isArray(saved.liked) ? saved.liked : []);
    this.named = Number.isInteger(saved.named) && saved.named > 0 ? saved.named : 0;
    for (const [app, n] of Object.entries(saved.total || {})) if (Number.isInteger(n) && n >= 0) this.total[app] = n;
    this.changed = true;
  }

  show(now = Date.now()) {
    this.changed = false;
    this.shownViewers = this.viewers(now);
    return { look: this.look, boss: this.boss, vote: this.vote, commands: this.commands, payLine: this.payLine, camera: this.camera, popped: this.popped, events: this.events, top: this.top && { name: this.top.name, paid: this.top.paid }, viewers: this.shownViewers, comments: this.quiet ? [] : this.comments, subs: this.subs, likers: this.likers, gifts: this.gifts, likes: this.likes, cooldown: this.cooldown, full: this.full, ending: this.ending, quiet: this.quiet };
  }
}

// ---- from the game (an iframe on /stream) to the page around it, so there is one link to the chat
const TYPE = 'pore-perfect-wall';
export function sendWall(wall) {
  if (wall && window.parent !== window) window.parent.postMessage({ type: TYPE, wall }, window.location.origin);
}
/** Listens for it in the page around the game. `frame()` is the game's iframe; nothing else is believed. */
export function onWall(frame, take) {
  const hear = (e) => {
    if (e.origin !== window.location.origin || e.data?.type !== TYPE || e.source !== frame()?.contentWindow) return;
    take(e.data.wall);
  };
  window.addEventListener('message', hear);
  return () => window.removeEventListener('message', hear);
}
