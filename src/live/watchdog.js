// Keeps the game on the stream page going. The game (an iframe) sends a sign of life every second. When it stops
// or loses its picture, the page around it starts the game again; the line of viewers is saved, so nobody loses a spot.
// Plain counting, one tick a second. (Ticks and not the clock: after the Mac slept, or a long hiccup, nothing was missed.)

const SILENT = 5; // no sign of life for this long: it stopped
const NO_START = 45; // never a sign of life after it was opened
const SLOW = 120; // alive, but the face never came up
const NO_FACE = 10; // the plain stand-in head is showing: the real one didn't load
const ERRORS = 20; // this many errors in one second, a few seconds in a row: the picture is stuck
const CALM = 60; // fine for this long: earlier trouble is forgotten
const REST = [0, 4, 10, 20, 40]; // seconds before the 1st, 2nd... restart in a row
const WHOLE = 3; // every 3rd restart in a row opens the whole page again

export class Watchdog {
  /** `before`: what keep() gave, when the whole page was opened again. */
  constructor(before) {
    this.row = before?.row || 0; // restarts in a row
    this.count = before?.count || 0; // restarts in all
    this.why = before?.why || '';
    this.faces = before?.faces || 0; // restarts because of a missing face
    this.begin();
  }

  keep() {
    return { row: this.row, count: this.count, why: this.why, faces: this.faces };
  }

  /** The game is being opened (again). */
  begin() {
    this.state = this.count ? 'down' : 'starting'; // 'starting' | 'ok' | 'down'
    this.last = null;
    this.silent = 0;
    this.slow = 0;
    this.bad = 0;
    this.fine = 0;
    this.trouble = false;
    this.rest = 0;
  }

  beat(b) {
    this.last = b;
    this.silent = 0;
  }

  /** Once a second. Returns null, or { why, whole } when the game has to be started again now. */
  tick() {
    if (this.trouble) {
      this.rest -= 1;
      if (this.rest > 0) return null;
      this.row += 1;
      this.count += 1;
      if (this.why === 'face') this.faces += 1;
      return { why: this.why, whole: this.row % WHOLE === 0 };
    }
    this.silent += 1;
    const b = this.last;
    const why = this.look(b);
    if (why) {
      this.trouble = true;
      this.why = why;
      this.state = 'down';
      this.rest = REST[Math.min(this.row, REST.length - 1)];
      return this.rest ? null : this.tick();
    }
    if (b?.up && this.silent <= 2) {
      this.state = 'ok';
      this.fine += 1;
      if (this.fine >= CALM) this.row = 0;
    }
    return null;
  }

  look(b) {
    if (!b) return this.silent > NO_START ? 'start' : '';
    if (b.lost) return 'graphics';
    if (b.died || this.silent > SILENT) return 'stopped';
    this.bad = b.errors >= ERRORS ? this.bad + 1 : 0;
    if (this.bad > 4) return 'stuck';
    // a missing face is tried twice more, then the stand-in has to do for this stream
    this.slow = b.up && (!b.standIn || this.faces > 1) ? 0 : this.slow + 1;
    if (this.slow > (b.up ? NO_FACE : SLOW)) return b.up ? 'face' : 'slow';
    return '';
  }

  /** It could not be started now (the server doesn't answer): try once more in a few seconds. */
  later(seconds = 3) {
    if (this.trouble) {
      this.row -= 1;
      if (this.why === 'face') this.faces -= 1;
    } else {
      this.trouble = true; // the streamer asked for it: it still has to happen
      this.state = 'down';
    }
    this.count -= 1;
    this.rest = seconds;
  }
}
