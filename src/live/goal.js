// The team goal: one thin bar everyone fills together ("7 more gifts and we rip the strip off").
// The streamer picks how many and what happens. Only gifts count: a goal that pays out for likes or subscribers
// would be a reward for them, which YouTube's spam policy doesn't allow. Plain data, no React.

export const GOAL_KINDS = {
  gifts: { label: 'Gifts', one: 'gift', many: 'gifts', most: 1000 },
};
export const GOAL_PRIZES = {
  strip: { label: 'Rip a pore strip', text: 'we rip the strip off', reached: 'time to rip the strip off!' },
  wash: { label: 'Face wash', text: 'the whole face gets washed', reached: 'a face wash for everyone!' },
  party: { label: 'Pimple party', text: 'it’s a pimple party', reached: 'pimple party!' },
};
const KEY = 'poreperfect.live.goal';
const START = { on: false, kind: 'gifts', need: 10, prize: 'strip', have: 0 };

/** Only a goal that makes sense, whatever was saved or sent. One that counts something else (from an older version) is switched off. */
export function cleanGoal(g, was = START) {
  const known = g?.kind == null || Object.hasOwn(GOAL_KINDS, g.kind);
  const kind = known && g?.kind ? g.kind : was.kind;
  const need = Math.round(Number(g?.need));
  return {
    on: known && (typeof g?.on === 'boolean' ? g.on : was.on),
    kind,
    need: need >= 1 ? Math.min(GOAL_KINDS[kind].most, need) : Math.min(GOAL_KINDS[kind].most, was.need),
    prize: Object.hasOwn(GOAL_PRIZES, g?.prize) ? g.prize : was.prize,
    have: 0,
  };
}

export class Goal {
  constructor(store = null) {
    this.store = store;
    this.test = 0; // from pretend viewers; the first real one takes them out again
    this.state = { ...START };
    try {
      const saved = JSON.parse(store?.getItem(KEY) || 'null');
      if (saved && Object.hasOwn(GOAL_KINDS, saved.kind)) this.state = { ...cleanGoal(saved), have: Math.max(0, Math.round(Number(saved.have)) || 0) };
      if (this.state.have >= this.state.need) this.state.have = 0;
    } catch {
      /* the usual goal */
    }
  }

  get have() {
    return Math.min(this.state.need, this.state.have + this.test);
  }

  save() {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* optional */
    }
  }

  /** The streamer sets a new goal: it starts from zero. Switching it off and on keeps the count. */
  set(g) {
    const next = cleanGoal(g, this.state);
    const same = g?.need === undefined && ['kind', 'need', 'prize'].every((k) => next[k] === this.state[k]);
    this.state = { ...next, have: same ? this.state.have : 0 };
    if (!same) this.test = 0;
    this.save();
  }

  /** Pretend gifts leave the bar. */
  dropTest() {
    this.test = 0;
  }

  startOver() {
    this.state.have = 0;
    this.test = 0;
    this.save();
  }

  /** Counts one thing viewers did. True when the goal was just reached; it then starts again by itself. */
  add(kind, n = 1, test = false) {
    if (!test && this.test) this.test = 0;
    if (!this.state.on || kind !== this.state.kind || !(n > 0)) return false;
    if (test) this.test += n;
    else this.state.have += n;
    const over = this.state.have + this.test - this.state.need;
    if (!test) this.save();
    if (over < 0) return false;
    // what came on top counts for the next one, but one rush reaches it only once
    if (test) this.test = 0;
    else {
      this.state.have = Math.min(this.state.need - 1, over % this.state.need);
      this.save();
    }
    return true;
  }

  /** "7 more gifts and we rip the strip off" */
  get text() {
    const left = this.state.need - this.have;
    const k = GOAL_KINDS[this.state.kind];
    return `${left.toLocaleString('en-US')} more ${left === 1 ? k.one : k.many} and ${GOAL_PRIZES[this.state.prize].text}`;
  }

  get status() {
    const { on, kind, need, prize } = this.state;
    return { on, kind, need, prize, have: this.have };
  }
}

/** What the queue took in, as something a goal counts. */
export const countsAs = (as) => (as === 'gift' ? 'gifts' : null);
