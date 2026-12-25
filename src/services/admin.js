// Who sees what: visitors get Freeplay, the owner's admin login gets every mode, the stream controls
// and no ads. The account server alone says who is admin (server/src/admin.js). This file only
// decides what to show, and with no server reachable nobody is admin.
import { useSyncExternalStore } from 'react';
import { SITE } from '../hub/site.js';
import { getSession, onAuthChange } from './auth.js';
import { safeStorage } from './storage.js';

const host = typeof window !== 'undefined' ? window.location.hostname : '';
/** The game opened on the computer that runs it (Start Live), so nobody else can be looking at it. */
export const isThisComputer = (name) => ['localhost', '127.0.0.1', '[::1]'].includes(name);
const HERE = isThisComputer(host);

/** False on a public site without an account server: it has no admin page at all. */
export const ADMIN_POSSIBLE = SITE.accounts || HERE;

const NO_ADS = 'poreperfect.noAds.v1'; // the admin signed in on this device before: no ads even when the server is down
let state = { known: !ADMIN_POSSIBLE, admin: false, username: null };
const listeners = new Set();

function take(user) {
  const admin = ADMIN_POSSIBLE && user?.admin === true && !user.offline;
  if (admin) safeStorage.setItem(NO_ADS, '1');
  state = { known: true, admin, username: user && !user.offline ? user.username : null };
  listeners.forEach((fn) => fn());
}
if (ADMIN_POSSIBLE) {
  onAuthChange(({ user, reason }) => {
    if (reason === 'logout') safeStorage.removeItem(NO_ADS);
    take(user);
  });
}

let asking = null;
/** Asks the server once who is signed in. Resolves to the state above, and never fails. */
export function checkAdmin() {
  if (state.known) return Promise.resolve(state);
  asking ??= getSession()
    .then(take, () => take(null))
    .then(() => state);
  return asking;
}

/** Asks again, for when the server was out of reach the first time. */
export const recheckAdmin = () => getSession({ refresh: true }).then(take, () => {});

const subscribe = (fn) => {
  listeners.add(fn);
  checkAdmin();
  return () => listeners.delete(fn);
};
const get = () => state;
/** { known, admin, username } and the screen follows when it changes. */
export const useAdmin = () => useSyncExternalStore(subscribe, get, get);
export const isAdmin = () => state.admin;

/**
 * The Live round, the chat link and /stream. On the computer the game runs on they always work, so
 * a sign-in or a stopped account server can never get in the way of a stream or of OBS.
 */
export const canStream = (s = state, here = HERE) => here || s.admin;

const VISITOR_SCREENS = ['loading', 'freeplay', 'treatment', 'results', 'settings', ...(SITE.accounts ? ['profile'] : [])];
/** Pore Perfect's screens. Visitors get Freeplay; the other modes are hidden, not gone. */
export const screenAllowed = (screen, s = state) => s.admin || VISITOR_SCREENS.includes(screen);
/** Where "back" ends inside Pore Perfect. */
export const homeScreen = (s = state) => (s.admin ? 'menu' : 'freeplay');

/** No ads for the admin, on the admin page or on the stream. Until we know who it is, none either. */
export function adsAllowed(s = state, path = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '') {
  if (/^\/(admin|stream|control)\b/.test(path) || /[?&]stage\b/.test(path)) return false;
  return s.known && !s.admin && !safeStorage.getItem(NO_ADS);
}
