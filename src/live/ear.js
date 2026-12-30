// Listens to the chat from the page around the game while the game itself can't: when it opens, and when it starts
// again. What comes in is only kept, word for word, and handed to the game once its own link works (chatFeed.js knows
// what the game heard itself, before and after). So a gift sent in those seconds is not lost.
import { chatLink, looksPaid } from './chatFeed.js';

const MOST = 2000; // messages kept
const AGAIN = 2000; // ms before a link that closed is opened again
const OPENS = 15000; // ms a link may take to open: one that hangs is given up for a new one

/** Starts listening. `before`: messages kept by an earlier one. Without a session there is nothing to hear. */
export class Ear {
  constructor(session, before = []) {
    this.session = session;
    this.kept = Array.isArray(before) ? before.filter((m) => typeof m === 'string').slice(-MOST) : [];
    this.linked = false;
    this.opened = new Promise((done) => (this.onLinked = done));
    if (session) this.open();
    else this.onLinked();
  }

  open() {
    this.timer = undefined;
    let link;
    try {
      link = chatLink(this.session);
    } catch {
      this.later();
      return;
    }
    this.link = link;
    this.slow = setTimeout(() => {
      link.onopen = link.onmessage = link.onclose = null;
      link.close();
      this.later();
    }, OPENS);
    link.onopen = () => {
      clearTimeout(this.slow);
      this.linked = true;
      this.onLinked();
    };
    link.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      this.kept.push(e.data);
      if (this.kept.length > MOST) {
        // a flood: comments go first, whoever paid stays
        const at = this.kept.findIndex((m) => !looksPaid(m));
        this.kept.splice(Math.max(0, at), 1);
      }
    };
    link.onclose = () => this.later();
  }

  later() {
    clearTimeout(this.slow);
    this.linked = false;
    this.link = null;
    if (!this.stopped) this.timer ??= setTimeout(() => this.open(), AGAIN);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.slow);
    this.onLinked();
    if (!this.link) return;
    this.link.onopen = this.link.onmessage = this.link.onclose = null;
    this.link.close();
    this.link = null;
  }
}
