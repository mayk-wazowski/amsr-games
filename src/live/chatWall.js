// What the left side of the stream page shows: the newest comments, who liked, subscribed or sent a
// gift, and how many likes there are. Strangers write all of this and it goes out live, so every word is
// cleaned here, only a few lines are kept, and they come in one at a time so people can read them.
import { isRude, nameOnScreen } from './viewerNames.js';
import { readComment } from './liveQueue.js';

export const WALL_EVERY = 1100; // ms between two new lines
const COMMENTS = 7; // shown at most
const THANKS = 6;
const WAITING = 6; // the newest ones kept while others are being shown
const LONGEST = 90; // letters in one comment
const REMEMBER = 5000; // viewers whose like was already counted

const LINK = /https?:|www\.|\S@\S+\.\S|[\p{L}\p{N}-]+\s?(?:\.|\(?\bdot\b\)?)\s?(?:com|net|org|io|gg|tv|co|me|ly|xyz|info|biz|app|link|live|shop|site|online|club|top|ru|ph|uk|us|be|cc|gl|to)(?![\p{L}\p{N}])|\w\.\w+\/\S/iu;
const PHONE = /(?:\d[\s().+-]*){8,}/;

/** A comment as plain, short text, or '' when it should stay off the screen (a link, a phone number, rude words, nothing to read). */
export function commentOnScreen(text) {
  const t = String(text || '')
    .slice(0, 600)
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1') // stacked accents that spill over other lines
    .replace(/(.)\1{5,}/gu, '$1$1$1$1$1')
    .trim();
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(t) || LINK.test(t) || PHONE.test(t) || isRude(t)) return '';
  const letters = [...t];
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST - 1).join('').trim()}…` : t;
}

export class ChatWall {
  constructor() {
    this.id = 0;
    this.clear();
  }

  /** A new stream starts empty. */
  clear() {
    this.comments = [];
    this.thanks = [];
    this.waiting = { comments: [], thanks: [] };
    this.liked = new Set(); // whose like is in the number
    this.named = 0;
    this.total = {}; // platform -> its own like total
    this.testing = false;
    this.changed = true;
  }

  get likes() {
    return this.named + Object.values(this.total).reduce((a, b) => a + b, 0);
  }

  wait(kind, item) {
    const list = this.waiting[kind];
    list.push(item);
    // too many at once: one-word requests ("pimple") and likes give way first, then the oldest
    if (list.length > WAITING) list.splice(Math.max(0, list.findIndex((x) => x.small)), 1);
  }

  /** Takes a Live event (see liveQueue.js), or { kind: 'likesCounted', platform, total }. */
  add(evt) {
    const test = evt.platform === 'test';
    if (test) this.testing = true;
    else if (this.testing) this.dropTests();
    if (evt.kind === 'likesCounted') {
      if (Number.isInteger(evt.total) && this.total[evt.platform] !== evt.total) {
        this.total[evt.platform] = evt.total;
        this.changed = true;
      }
      return;
    }
    const thank = (what) => this.wait('thanks', { what, name: evt.name, test, small: what === 'like' });
    if (evt.kind === 'comment') {
      const wants = readComment(evt.text);
      this.wait('comments', { name: evt.name, text: evt.text, test, small: wants.length > 0 });
      // YouTube and Facebook never say who liked, so there people show up by typing it. The number leaves them out.
      if (wants.includes('follow')) thank('sub');
      if (wants.includes('like')) thank('like');
    } else if (evt.kind === 'like') {
      if (evt.counted) return; // from a total: nobody's name is known, and the number has it
      const who = `${evt.platform}:${evt.who || evt.name}`;
      if (this.liked.has(who)) return;
      this.liked.add(who);
      if (this.liked.size > REMEMBER) this.liked.delete(this.liked.values().next().value);
      this.named += 1;
      this.changed = true;
      thank('like');
    } else if (evt.kind === 'follow') thank('sub');
    else if (evt.kind === 'gift' || evt.kind === 'member') thank('gift');
  }

  /** The first real viewer sweeps the pretend ones away. */
  dropTests() {
    const real = (x) => !x.test;
    this.comments = this.comments.filter(real);
    this.thanks = this.thanks.filter(real);
    this.waiting = { comments: this.waiting.comments.filter(real), thanks: this.waiting.thanks.filter(real) };
    for (const who of this.liked) {
      if (!who.startsWith('test:')) continue;
      this.liked.delete(who);
      this.named -= 1;
    }
    delete this.total.test;
    this.testing = false;
    this.changed = true;
  }

  /** Every WALL_EVERY ms: one waiting comment and one waiting name move onto the screen. Returns what to show, or null when nothing changed. */
  tick() {
    for (let c = this.waiting.comments.shift(); c; c = this.waiting.comments.shift()) {
      const text = commentOnScreen(c.text);
      if (!text) continue;
      const name = nameOnScreen(c.name);
      // the same person saying the same thing again takes the place of the first
      this.comments = [...this.comments.filter((x) => x.name !== name || x.text !== text), { id: ++this.id, name, text, test: c.test }].slice(-COMMENTS);
      this.changed = true;
      break;
    }
    for (let t = this.waiting.thanks.shift(); t; t = this.waiting.thanks.shift()) {
      const name = nameOnScreen(t.name);
      if (name === 'A viewer' || name === 'Someone' || this.thanks.some((x) => x.name === name && x.what === t.what)) continue;
      this.thanks = [{ id: ++this.id, name, what: t.what, test: t.test }, ...this.thanks].slice(0, THANKS);
      this.changed = true;
      break;
    }
    return this.changed ? this.show() : null;
  }

  show() {
    this.changed = false;
    return { comments: this.comments, thanks: this.thanks, likes: this.likes };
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
