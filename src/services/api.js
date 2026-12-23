// Talks to the Pore Perfect server. Every call sends the session cookie and the
// CSRF token, and turns failures into ApiError (server said no) or OfflineError
// (server unreachable), so the game can fall back to saving on this device.

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
export const API_BASE = String(ENV.VITE_API_URL || '/api').replace(/\/$/, '');
const TIMEOUT_MS = 8000;

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message || 'Request failed.');
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class OfflineError extends Error {
  constructor(message = 'Can\u2019t reach the game server right now.') {
    super(message);
    this.name = 'OfflineError';
    this.code = 'offline';
  }
}

let csrfToken = null;
let serverOffsetMs = 0; // serverTime - Date.now()
let status = { online: null, checkedAt: 0 };

export const serverNow = () => Date.now() + serverOffsetMs;

function noteServerTime(t) {
  if (Number.isFinite(t)) serverOffsetMs = t - Date.now();
}

function readCsrfCookie() {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(/(?:^|;\s*)pp_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

async function rawFetch(method, path, body, { timeout = TIMEOUT_MS } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const tok = csrfToken || readCsrfCookie();
    if (tok) headers['X-CSRF-Token'] = tok;
  }
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl?.signal,
    });
  } catch {
    status = { online: false, checkedAt: Date.now() };
    throw new OfflineError();
  } finally {
    if (timer) clearTimeout(timer);
  }
  // a dev server without the API (or a static host) answers with HTML or 404 for /api
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    status = { online: false, checkedAt: Date.now() };
    throw new OfflineError('The game server isn\u2019t running.');
  }
  const data = await res.json().catch(() => null);
  status = { online: true, checkedAt: Date.now() };
  if (data?.serverTime) noteServerTime(data.serverTime);
  if (data?.csrfToken) csrfToken = data.csrfToken;
  if (!res.ok) {
    const e = data?.error || {};
    throw new ApiError(res.status, e.code || 'error', e.message || `Request failed (${res.status}).`, e);
  }
  return data;
}

/** Gets a CSRF token (and session info) from the server. */
export async function refreshSession() {
  return rawFetch('GET', '/session');
}

export async function request(method, path, body) {
  if (method !== 'GET' && !csrfToken && !readCsrfCookie()) await refreshSession();
  try {
    return await rawFetch(method, path, body);
  } catch (e) {
    // token expired or never set: get a fresh one and try once more
    if (e instanceof ApiError && e.code === 'csrf') {
      csrfToken = null;
      await refreshSession();
      return rawFetch(method, path, body);
    }
    throw e;
  }
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  put: (p, b = {}) => request('PUT', p, b),
};

/** { online, latencyMs, serverTime } — cached for 15 seconds unless force is set. */
export async function checkServer({ force = false } = {}) {
  if (!force && status.online !== null && Date.now() - status.checkedAt < 15000) return { online: status.online };
  const t0 = Date.now();
  try {
    const h = await rawFetch('GET', '/health', undefined, { timeout: 3000 });
    noteServerTime(h.time);
    return { online: true, latencyMs: Date.now() - t0, serverTime: h.time };
  } catch {
    return { online: false };
  }
}

export const isOfflineError = (e) => e instanceof OfflineError || e?.code === 'offline';
