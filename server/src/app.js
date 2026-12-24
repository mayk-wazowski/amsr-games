// Express app: security middleware, sessions, CSRF, and the API routes.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { HttpError, parseCookies, setCookie } from './http.js';
import { RateLimiter } from './security/rateLimit.js';
import { createHasher } from './security/password.js';
import { randomToken, sha256, safeEqual } from './security/tokens.js';
import { createStore } from './store.js';
import { authRoutes } from './routes/auth.js';
import { gameRoutes } from './routes/game.js';
import { dayId, weekInfo } from './shared.js';

export const SESSION_COOKIE = 'pp_session';
export const CSRF_COOKIE = 'pp_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export function createApp({ config, db, clock = () => Date.now() }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  // Behind a proxy with TRUST_PROXY=0 every player looks like one address and shares its limits.
  let proxyChecked = !config.production;
  app.use((req, _res, next) => {
    if (!proxyChecked && req.headers['x-forwarded-for']) {
      proxyChecked = true;
      if (!config.trustProxy) console.warn('Requests come through a proxy but TRUST_PROXY is 0, so all players share one rate limit. Set TRUST_PROXY to the number of proxies in front (usually 1).');
    }
    next();
  });

  const hasher = createHasher(config.argon2);
  const store = createStore(db, clock);
  const limiters = Object.fromEntries(Object.entries(config.limits).map(([k, v]) => [k, new RateLimiter(v, clock)]));
  const sweep = setInterval(() => Object.values(limiters).forEach((l) => l.sweep()), 60_000);
  sweep.unref?.();

  const cookieOpts = { secure: config.cookieSecure, sameSite: config.cookieSameSite };
  const sessionMaxAge = config.sessionDays * 86400_000;

  // ---------------------------------------------------------------- sessions
  const sessions = {
    async create(res, userId, userAgent) {
      const token = randomToken(32);
      const now = clock();
      await db.run(
        'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
        [sha256(token), userId, now, now + sessionMaxAge, now, String(userAgent || '').slice(0, 200)],
      );
      setCookie(res, SESSION_COOKIE, token, { ...cookieOpts, maxAgeMs: sessionMaxAge, httpOnly: true });
      return token;
    },
    async destroy(req, res) {
      const token = req.cookies[SESSION_COOKIE];
      if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
      setCookie(res, SESSION_COOKIE, '', { ...cookieOpts, maxAgeMs: 0, httpOnly: true });
    },
    destroyAllFor: (userId) => db.run('DELETE FROM sessions WHERE user_id = ?', [userId]),
    async load(req, res) {
      const token = req.cookies[SESSION_COOKIE];
      if (!token || token.length > 100) return null;
      const now = clock();
      const row = await db.get(
        'SELECT s.token_hash, s.expires_at, s.last_seen_at, u.id, u.username, a.user_id AS admin_id FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN admins a ON a.user_id = u.id WHERE s.token_hash = ?',
        [sha256(token)],
      );
      if (!row || row.expires_at <= now) {
        if (row) await db.run('DELETE FROM sessions WHERE token_hash = ?', [row.token_hash]);
        setCookie(res, SESSION_COOKIE, '', { ...cookieOpts, maxAgeMs: 0, httpOnly: true });
        return null;
      }
      // sliding expiry, written at most once an hour
      if (now - row.last_seen_at > 3600_000) {
        await db.run('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?', [now, now + sessionMaxAge, row.token_hash]);
        setCookie(res, SESSION_COOKIE, token, { ...cookieOpts, maxAgeMs: sessionMaxAge, httpOnly: true });
      }
      return { id: row.id, username: row.username, admin: !!row.admin_id };
    },
  };

  // ---------------------------------------------------------------- middleware
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    if (config.production && config.cookieSecure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    req.cookies = parseCookies(req.headers.cookie);
    next();
  });

  const originAllowed = (req, origin) => {
    if (!origin) return true;
    if (config.allowedOrigins.includes(origin)) return true;
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  };

  // CORS only for listed origins (same-origin needs none)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
        res.setHeader('Access-Control-Allow-Headers', `Content-Type, ${CSRF_HEADER}`);
        res.setHeader('Access-Control-Max-Age', '600');
        return res.status(204).end();
      }
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    next();
  });

  app.use('/api', (req, res, next) => {
    const ip = req.ip || 'unknown';
    const r = limiters.global.hit(ip);
    if (!r.allowed) return next(new HttpError(429, 'rate_limited', 'Too many requests. Please slow down.', { retryAfterMs: r.retryAfterMs }));
    next();
  });

  // CSRF: unsafe requests must be JSON, come from an allowed origin, and echo the
  // pp_csrf cookie in the X-CSRF-Token header (double-submit token).
  const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
  app.use('/api', (req, res, next) => {
    if (SAFE.has(req.method)) return next();
    if (!originAllowed(req, req.headers.origin)) return next(new HttpError(403, 'bad_origin', 'Request blocked (origin not allowed).'));
    if (!req.headers.origin && req.headers.referer) {
      try {
        if (!originAllowed(req, new URL(req.headers.referer).origin)) return next(new HttpError(403, 'bad_origin', 'Request blocked (origin not allowed).'));
      } catch {
        return next(new HttpError(403, 'bad_origin', 'Request blocked.'));
      }
    }
    if (!req.is('application/json') && Number(req.headers['content-length'] || 0) > 0) {
      return next(new HttpError(415, 'json_only', 'Send JSON.'));
    }
    if (!safeEqual(req.headers[CSRF_HEADER], req.cookies[CSRF_COOKIE])) {
      return next(new HttpError(403, 'csrf', 'Security token missing or expired. Please try again.'));
    }
    next();
  });

  app.use('/api', express.json({ limit: '32kb', strict: true }));

  app.use(
    '/api',
    (req, res, next) =>
      sessions
        .load(req, res)
        .then((user) => {
          req.user = user;
          next();
        })
        .catch(next),
  );

  const ensureCsrf = (req, res) => {
    let token = req.cookies[CSRF_COOKIE];
    if (!token || token.length < 20 || token.length > 100) {
      token = randomToken(24);
      req.cookies[CSRF_COOKIE] = token;
      // readable by the page so it can echo it; SameSite keeps other sites from sending it
      setCookie(res, CSRF_COOKIE, token, { ...cookieOpts, httpOnly: false, maxAgeMs: sessionMaxAge });
    }
    return token;
  };

  // ---------------------------------------------------------------- routes
  app.get('/api/health', (req, res) => res.json({ ok: true, time: clock(), db: db.kind }));
  app.get('/api/time', (req, res) => {
    const now = clock();
    res.json({ now, day: dayId(now), weekId: weekInfo(now).weekId });
  });
  app.get('/api/csrf', (req, res) => res.json({ csrfToken: ensureCsrf(req, res) }));
  app.get('/api/session', (req, res) => {
    const csrfToken = ensureCsrf(req, res);
    res.json({ user: req.user ? { username: req.user.username, admin: req.user.admin } : null, csrfToken, serverTime: clock() });
  });

  const requireUser = (req, res, next) => (req.user ? next() : next(new HttpError(401, 'signed_out', 'Please log in again.')));
  const ctx = { config, db, clock, hasher, store, limiters, sessions, requireUser, ensureCsrf };
  app.use('/api', authRoutes(ctx));
  app.use('/api', requireUser, gameRoutes(ctx));
  app.use('/api', (req, res, next) => next(new HttpError(404, 'not_found', 'Not found.')));

  // ---------------------------------------------------------------- built game (optional)
  if (config.staticDir && fs.existsSync(path.join(config.staticDir, 'index.html'))) {
    app.use(express.static(config.staticDir, { index: 'index.html', maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(config.staticDir, 'index.html')));
  }

  // ---------------------------------------------------------------- errors
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') err = new HttpError(400, 'bad_json', 'That request wasn\u2019t valid JSON.');
    if (err?.type === 'entity.too.large') err = new HttpError(413, 'too_large', 'That request is too large.');
    if (err instanceof HttpError) {
      if (err.extra?.retryAfterMs) res.setHeader('Retry-After', String(Math.ceil(err.extra.retryAfterMs / 1000)));
      return res.status(err.status).json({ error: { code: err.code, message: err.message, ...err.extra } });
    }
    console.error('[server error]', err);
    res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong on our side.' } });
  });

  // housekeeping: drop expired sessions every hour
  const cleanup = setInterval(() => db.run('DELETE FROM sessions WHERE expires_at < ?', [clock()]).catch(() => {}), 3600_000);
  cleanup.unref?.();
  app.locals.stop = () => {
    clearInterval(sweep);
    clearInterval(cleanup);
  };
  app.locals.hasher = hasher;
  return app;
}
