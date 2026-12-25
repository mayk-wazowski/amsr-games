// What the streamer's own page (/control) can do to the running game, and what it gets to know.
// The parts of the game offer their actions here by name; onStage.js carries them to and from the page.
const acts = new Map();
/** Offers an action. Returns the function that takes it back. */
export function offer(name, fn) {
  acts.set(name, fn);
  return () => {
    if (acts.get(name) === fn) acts.delete(name);
  };
}
/** Does { do: name, ... }. Returns a short sentence for the streamer when it can't, otherwise ''. */
export function perform(cmd) {
  const fn = acts.get(cmd?.do);
  if (!fn) return 'The game is still getting ready. Try again in a moment.';
  try {
    return fn(cmd) || '';
  } catch (e) {
    console.error('[control]', e);
    return 'That didn’t work. Try it once more.';
  }
}

const parts = new Map();
/** A part of the game tells its facts: a function that is asked each time. Returns the function that stops it. */
export function facts(name, fn) {
  parts.set(name, fn);
  return () => {
    if (parts.get(name) === fn) parts.delete(name);
  };
}
/** Everything known right now, in one flat object. */
export function allFacts() {
  const out = {};
  for (const fn of parts.values()) {
    try {
      Object.assign(out, fn());
    } catch (e) {
      console.error('[control]', e);
    }
  }
  return out;
}
