// Turns what stream viewers do into spots on the face, and keeps the ones that don't fit
// yet in a waiting line. Plain data and rules, no React and no 3D.
//
// An event: { kind: 'comment' | 'follow' | 'gift' | 'member', name, text?, size?: 'small' | 'big' }

import { randomAreaFor } from '../game/data/caseMix.js';

/** What each action puts on the face. Change the amounts here. */
export const LIVE_RULES = {
  comment: { pimple: { juicyPimple: 1 }, blackhead: { blackhead: 1 } },
  follow: { giantPimple: 1 },
  gift: { small: { juicyPimple: 2, blackhead: 2 }, big: { giantPimple: 1, juicyPimple: 4, blackhead: 4 } },
  member: { giantPimple: 1, noseCongestion: 1 },
};
const COMMENT_WAIT = 20000; // one spot per viewer in this time, so nobody floods the face
const COMMENT_LINE = 30; // comments waiting at most; gifts and follows are never dropped
const MAX_GIANTS = 3;

const cleanName = (name) => String(name || '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 18) || 'Someone';

/** What a comment asks for, or null. Forgives the usual typos. */
export function readComment(text) {
  const t = String(text || '').toLowerCase();
  if (/bla?c?k?\s*-?\s*he/.test(t)) return 'blackhead';
  if (/pi[mn]+[po]*l/.test(t)) return 'pimple';
  return null;
}

export class LiveQueue {
  constructor() {
    this.items = [];
    this.lastComment = new Map();
  }

  get length() {
    return this.items.length;
  }

  /** Puts an event in the line. Returns what to say on screen, or null if nothing was added. */
  push(evt, now = Date.now()) {
    const name = cleanName(evt.name);
    let give;
    let said;
    if (evt.kind === 'comment') {
      const want = readComment(evt.text);
      if (!want) return null;
      const who = `${evt.platform || ''}:${name}`;
      if (now - (this.lastComment.get(who) ?? -Infinity) < COMMENT_WAIT) return null;
      if (this.items.filter((i) => i.comment).length >= COMMENT_LINE) return null;
      if (this.lastComment.size > 500) for (const [k, t] of this.lastComment) if (now - t > COMMENT_WAIT) this.lastComment.delete(k);
      this.lastComment.set(who, now);
      give = LIVE_RULES.comment[want];
      said = `added a ${want}`;
    } else if (evt.kind === 'gift') {
      const big = evt.size === 'big';
      give = LIVE_RULES.gift[big ? 'big' : 'small'];
      said = big ? 'sent a giant one and a whole batch!' : 'sent a handful!';
    } else if (evt.kind === 'follow' || evt.kind === 'member') {
      give = LIVE_RULES[evt.kind];
      said = evt.kind === 'member' ? 'joined: a giant one and a cluster!' : 'followed: a giant pimple!';
    } else return null;
    for (const [type, n] of Object.entries(give)) for (let i = 0; i < n; i++) this.items.push({ type, by: name, comment: evt.kind === 'comment' });
    return { name, said, big: !!give.giantPimple };
  }

  /** Takes the next spot that can go on now. Gifts and follows go before comments. */
  next(giantsOnFace) {
    const ok = (i) => i.type !== 'giantPimple' || giantsOnFace < MAX_GIANTS;
    let at = this.items.findIndex((i) => !i.comment && ok(i));
    if (at < 0) at = this.items.findIndex(ok);
    return at < 0 ? null : this.items.splice(at, 1)[0];
  }

  /** Puts a spot back at the front when it didn't fit. */
  putBack(item) {
    this.items.unshift(item);
  }
}

export const spotFor = (item) => [{ type: item.type, area: randomAreaFor(item.type), count: 1 }];
