// Device storage for guest saves, the offline copy of an account, and results
// waiting to be sent. Falls back to memory when localStorage is unavailable.
const mem = new Map();
const ls = (() => {
  try {
    const k = '__pp_test__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return null;
  }
})();

export function readJson(key, fallback = null) {
  try {
    const raw = ls ? ls.getItem(key) : mem.get(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  const raw = JSON.stringify(value);
  try {
    if (ls) ls.setItem(key, raw);
    else mem.set(key, raw);
  } catch {
    mem.set(key, raw); // storage full or blocked: keep it for this visit at least
  }
}

export function remove(key) {
  try {
    if (ls) ls.removeItem(key);
  } catch {
    /* ignore */
  }
  mem.delete(key);
}

const slug = (u) => String(u || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
export const KEYS = {
  guest: 'poreperfect.guest.v1',
  lastAccount: 'poreperfect.lastAccount.v1',
  cache: (u) => `poreperfect.account.${slug(u)}.cache.v1`,
  queue: (u) => `poreperfect.account.${slug(u)}.queue.v1`,
};

export function newClientRef() {
  const rnd =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `local-${rnd}`.slice(0, 64);
}
