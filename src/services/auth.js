// Accounts: username + password only (no email). Recovery uses one-time codes
// shown once at sign-up. The session lives in an httpOnly cookie the page can't read.
import { api, refreshSession, checkServer, isOfflineError, ApiError } from './api.js';
import { readJson, writeJson, remove, KEYS } from './storage.js';
import { validateUsername, checkPassword, normalizeRecoveryCode } from '../game/progression/accountRules.js';

export { validateUsername, checkPassword };

let current = null; // { username, offline: bool, admin: bool } | null (the server says who is admin)
let checked = false;
const listeners = new Set();

/** listener({ user, payload, reason }) — payload is the server's profile bundle when there is one. */
export function onAuthChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(reason, payload = null) {
  for (const fn of listeners) {
    try {
      fn({ user: current, payload, reason });
    } catch (e) {
      console.error(e);
    }
  }
}

function signedIn(user, payload, reason) {
  const { username } = user;
  current = { username, offline: false, admin: user.admin === true };
  checked = true;
  remove(KEYS.signOut);
  writeJson(KEYS.lastAccount, { username });
  emit(reason, payload);
  return current;
}

/**
 * Who is signed in. { username, offline } or null for a guest.
 * offline: true means the account is remembered on this device but the server can't be reached.
 */
export async function getSession({ refresh = false } = {}) {
  if (checked && !refresh) return current;
  try {
    let s = await refreshSession();
    if (s.user && readJson(KEYS.signOut)) {
      // they signed out while the server was out of reach: finish that first
      if (await endServerSession()) s = { user: null };
      else {
        checked = true;
        current = null;
        return current;
      }
    } else remove(KEYS.signOut);
    current = s.user ? { username: s.user.username, offline: false, admin: s.user.admin === true } : null;
    if (current) writeJson(KEYS.lastAccount, { username: current.username });
    else remove(KEYS.lastAccount);
  } catch (e) {
    if (!isOfflineError(e)) throw e;
    const last = readJson(KEYS.lastAccount);
    current = last?.username ? { username: last.username, offline: true } : null;
  }
  checked = true;
  return current;
}
export const currentUser = () => current;

/** Instant checks for a sign-up form. Returns { ok, username: msg|null, password: {score,label,problems} }. */
export function checkSignUp(username, password) {
  const u = validateUsername(username);
  const p = checkPassword(password, username);
  return { ok: !u && p.ok, username: u, password: p };
}

/** Is a username free? { available, reason } (needs the server). */
export async function checkUsername(username) {
  const local = validateUsername(username);
  if (local) return { available: false, reason: local };
  try {
    return await api.get(`/auth/username-available?username=${encodeURIComponent(username.trim())}`);
  } catch (e) {
    if (isOfflineError(e)) return { available: null, reason: 'Can\u2019t check right now: the game server is offline.' };
    throw e;
  }
}

function friendly(e) {
  if (isOfflineError(e)) {
    return new Error('The account server is offline right now. You can keep playing; your progress is saved on this device.');
  }
  return e;
}

/**
 * Creates an account. By default a guest save on this device is moved into it
 * (the server caps how much carries over). Returns { user, recoveryCodes, recoveryNote }.
 * Show the recovery codes once and ask the player to keep them: without email they
 * are the only way back in after a forgotten password.
 */
export async function register(username, password, { importGuest = true } = {}) {
  const check = checkSignUp(username, password);
  if (check.username) throw new ApiError(400, 'bad_username', check.username);
  if (!check.password.ok) throw new ApiError(400, 'weak_password', check.password.problems[0], { problems: check.password.problems });
  const guestState = importGuest ? readJson(KEYS.guest) : null;
  let res;
  try {
    res = await api.post('/auth/register', { username: username.trim(), password, ...(guestState ? { guestState } : {}) });
  } catch (e) {
    throw friendly(e);
  }
  signedIn(res.user, res, 'register');
  return { user: current, recoveryCodes: res.recoveryCodes, recoveryNote: res.recoveryNote, importedGuest: res.importedGuest };
}

export async function login(username, password) {
  if (!username || !password) throw new ApiError(400, 'invalid_input', 'Enter your username and password.');
  let res;
  try {
    res = await api.post('/auth/login', { username: username.trim(), password });
  } catch (e) {
    throw friendly(e);
  }
  signedIn(res.user, res, 'login');
  return { user: current };
}

/** Ends the session on the server. True once the server has done it (or there is none any more). */
async function endServerSession() {
  try {
    await api.post('/auth/logout');
  } catch (e) {
    if (e?.status !== 401) {
      if (!isOfflineError(e)) console.warn('logout:', e.message);
      return false;
    }
  }
  remove(KEYS.signOut);
  return true;
}

/**
 * Signs out on this device at once. The session cookie can only be ended by the server, so when it
 * can't be reached that is remembered and done on the next visit, before anyone is signed in again.
 * Returns { done }: false while the server still has to hear about it.
 */
export async function logout() {
  writeJson(KEYS.signOut, true);
  const done = await endServerSession();
  current = null;
  checked = true;
  remove(KEYS.lastAccount);
  emit('logout');
  return { done };
}

/** Forgotten password: username + one recovery code + new password. Returns { user, remainingCodes }. */
export async function recover(username, code, newPassword) {
  const p = checkPassword(newPassword, username);
  if (!p.ok) throw new ApiError(400, 'weak_password', p.problems[0], { problems: p.problems });
  if (normalizeRecoveryCode(code).length !== 12) throw new ApiError(400, 'bad_code', 'Recovery codes look like ABCD-EFGH-JKMN.');
  let res;
  try {
    res = await api.post('/auth/recover', { username: username.trim(), code, newPassword });
  } catch (e) {
    throw friendly(e);
  }
  signedIn(res.user, res, 'recover');
  return { user: current, remainingCodes: res.remainingCodes };
}
export const recoverWithCode = recover;

export async function changePassword(currentPassword, newPassword) {
  const p = checkPassword(newPassword, current?.username || '');
  if (!p.ok) throw new ApiError(400, 'weak_password', p.problems[0], { problems: p.problems });
  return api.post('/auth/password', { password: currentPassword, newPassword });
}

/** New set of 10 codes; the old ones stop working. */
export async function regenerateRecoveryCodes(password) {
  return (await api.post('/auth/recovery-codes', { password })).recoveryCodes;
}

export async function remainingRecoveryCodes() {
  return (await api.get('/auth/recovery-codes/count')).remaining;
}

/** Deletes the account and all its progress on the server. */
export async function deleteAccount(password) {
  await api.post('/auth/delete-account', { password });
  const name = current?.username;
  current = null;
  remove(KEYS.lastAccount);
  if (name) {
    remove(KEYS.cache(name));
    remove(KEYS.queue(name));
  }
  emit('deleted');
}

/** { online } — whether the account server answers. */
export async function serverStatus(opts) {
  return checkServer(opts);
}
export const checkServerStatus = serverStatus;
