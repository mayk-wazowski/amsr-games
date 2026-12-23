// Small HTTP helpers: errors, cookies, input checks.
export class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue;
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[k] = part.slice(i + 1).trim();
    }
  }
  return out;
}

export function setCookie(res, name, value, { maxAgeMs, httpOnly = true, secure, sameSite = 'Lax', path = '/' } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=${path}; SameSite=${sameSite}`;
  if (maxAgeMs != null) c += `; Max-Age=${Math.floor(maxAgeMs / 1000)}`;
  if (httpOnly) c += '; HttpOnly';
  if (secure) c += '; Secure';
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : c);
}

/** Reads a string field from a JSON body or throws a 400. */
export function str(body, key, { min = 1, max = 200, optional = false } = {}) {
  const v = body?.[key];
  if (v == null || v === '') {
    if (optional) return null;
    throw new HttpError(400, 'invalid_input', `Missing ${key}.`);
  }
  if (typeof v !== 'string' || v.length < min || v.length > max) throw new HttpError(400, 'invalid_input', `Invalid ${key}.`);
  return v;
}

export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
