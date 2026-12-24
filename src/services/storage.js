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

/**
 * The same three calls as localStorage, but they never throw. When a write doesn't fit (storage full
 * or blocked) the value is kept in memory for this visit, and reads return that newer one.
 */
export const safeStorage = {
  getItem(key) {
    if (mem.has(key)) return mem.get(key);
    try {
      return ls ? ls.getItem(key) : null;
    } catch {
      return null;
    }
  },
  /** Returns false when it could only be kept in memory. */
  setItem(key, raw) {
    try {
      if (!ls) throw new Error('no storage');
      ls.setItem(key, raw);
      mem.delete(key);
      return true;
    } catch {
      mem.set(key, String(raw));
      return false;
    }
  },
  removeItem(key) {
    mem.delete(key);
    try {
      ls?.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export function readJson(key, fallback = null) {
  const raw = safeStorage.getItem(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    // a damaged save is about to be replaced by a fresh one: keep a copy, so it isn't gone for good
    safeStorage.setItem(`${key}.damaged`, raw);
    return fallback;
  }
}

export const writeJson = (key, value) => safeStorage.setItem(key, JSON.stringify(value));
export const remove = (key) => safeStorage.removeItem(key);

const slug = (u) => String(u || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
export const KEYS = {
  guest: 'poreperfect.guest.v1',
  lastAccount: 'poreperfect.lastAccount.v1',
  signOut: 'poreperfect.signOut.v1', // signed out here, but the server hasn't heard yet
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
