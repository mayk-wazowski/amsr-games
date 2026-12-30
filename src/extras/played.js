// Which games were opened on this device, to offer the one not played for the longest time. Stays on the device.
import { GAMES } from '../hub/games.js';

const KEY = 'asmrgames.played.v1'; // { game id: when it was last opened }

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};

export function notePlayed(id, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: now }));
  } catch {
    /* optional */
  }
}

/** The game to try after this one: a new one first (in the order of the home page, from this one on), then the one that waited longest. */
export function nextGame(id, played = read()) {
  const live = GAMES.filter((g) => g.status === 'live');
  const at = live.findIndex((g) => g.id === id);
  const others = [...live.slice(at + 1), ...live.slice(0, Math.max(0, at))];
  return others.reduce((best, g) => (!best || (Number(played[g.id]) || 0) < (Number(played[best.id]) || 0) ? g : best), null);
}
