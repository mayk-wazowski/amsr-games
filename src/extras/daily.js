// Today's special in every game: the same one for everybody that day, worked out from the date alone, so it needs no server.
// What was finished today is remembered on the device.
const KEY = 'asmrgames.daily.v1'; // { game id: the day it was last finished }

/** The day as a whole number, by the player's own calendar. */
export const dayNumber = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

/** One number per game and day. */
export function dailySeed(game, day = dayNumber()) {
  let h = 2166136261;
  for (const c of `${game}:${day}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  return Math.imul(h, 2246822519) >>> 0;
}

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};
export const dailyDone = (game, day = dayNumber()) => read()[game] === day;
/** Takes ?daily off the address, so reloading the page, or coming back to it, doesn't start the finished one again. */
const strip = () => {
  if (dailyAsked()) window.history?.replaceState(window.history.state, '', window.location.pathname);
};
export function markDaily(game, day = dayNumber()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [game]: day }));
  } catch {
    /* optional */
  }
  strip();
  globalThis.window?.addEventListener?.('popstate', strip); // the step before the round still has it
}

/** The page was opened for today's special: from the home page, or from another game's end. */
export const dailyAsked = () => typeof window !== 'undefined' && /[?&]daily\b/.test(window.location.search);

/** What today's special is called in each game. */
export const DAILY_NAMES = { 'pore-perfect': 'Today’s customer', 'ear-perfect': 'Today’s ears', 'smile-perfect': 'Today’s smile', 'pop-perfect': 'Today’s sheet' };
