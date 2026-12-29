// Ending a stream without a mess, however many pimples are still coming (the button is on /control):
//   'last'  no more commands. What is in the line comes on and is popped, gifts first, for two minutes at most
//   'wash'  one last face wash pops whatever is still there
//   'bye'   a calm goodbye with everyone who sent a gift. Gifts that come this late are thanked for there
// The streamer can turn back at any time. Plain rules, no React and no 3D.

export const LAST = 120000; // ms of 'last' at most, counted while the game runs
export const LAST_PAID = 40; // paid spots that still come on: every gift has at least one, a few share it
const CLEAR = 1500; // ms with nothing left
const WASH = 14000; // ms the last face wash may take; it is over in five seconds
const KEY = 'poreperfect.live.ending'; // for this window alone: a restart in the middle goes on from here
const ENDED = 'poreperfect.live.ended'; // for the next window: the last stream said goodbye, so it starts fresh
const PHASES = ['last', 'wash', 'bye'];

export class Ending {
  /** here: sessionStorage. store: localStorage. Both may be missing. */
  constructor(here = null, store = null) {
    this.here = here;
    this.store = store;
    this.watchers = new Set();
    this.phase = null;
    this.ran = 0;
    this.clear = 0;
    try {
      const was = JSON.parse(here?.getItem(KEY) || 'null');
      if (PHASES.includes(was?.phase)) {
        this.phase = was.phase === 'wash' ? 'last' : was.phase;
        this.ran = Math.max(0, Number(was.ran) || 0);
      }
    } catch {
      /* no ending going on */
    }
  }

  /** Did the last stream end with the goodbye, and is this a new window? Then nothing of it is taken over. */
  startsFresh() {
    try {
      return !this.phase && this.store?.getItem(ENDED) === 'yes';
    } catch {
      return false;
    }
  }

  onChange(fn) {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }

  go(phase) {
    const same = phase === this.phase;
    if (phase === 'last' && !same) this.ran = 0;
    this.phase = phase;
    this.clear = 0;
    this.keep();
    if (!same) for (const fn of [...this.watchers]) fn(phase);
  }

  keep() {
    try {
      if (this.phase) this.here?.setItem(KEY, JSON.stringify({ phase: this.phase, ran: this.ran }));
      else this.here?.removeItem(KEY);
      if (this.phase === 'bye') this.store?.setItem(ENDED, 'yes');
      else this.store?.removeItem(ENDED);
    } catch {
      /* optional */
    }
  }

  /** While the game runs. left: spots of viewers still to come or to be popped. show: a gift is playing. Returns the next phase when it is time, or null. */
  step(ms, { left, show }) {
    if (this.phase !== 'last' && this.phase !== 'wash') return null;
    this.ran += ms;
    if (this.phase === 'wash') return !show && (this.clear += ms) > WASH ? 'bye' : null; // normally the end of the wash says so
    this.clear = left || show ? 0 : this.clear + ms;
    this.keep();
    return !show && (this.clear >= CLEAR || this.ran >= LAST) ? 'wash' : null;
  }
}

/** Whom the goodbye thanks by name: the newest gifts, each person once, nobody made up. */
export function thanksTo(gifts, most = 8) {
  const names = [...new Set((gifts || []).filter((g) => !g.test).map((g) => g.name))].filter((n) => n && n !== 'A viewer' && n !== 'Someone');
  return names.length > most ? [...names.slice(0, most), 'and everyone else'] : names;
}
