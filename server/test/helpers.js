// Test helpers: an app on a random port with an in-memory database and a fake clock.
import { readConfig } from '../src/config.js';
import { openDatabase } from '../src/db/index.js';
import { createApp } from '../src/app.js';

const TABLES = ['weekly_scores', 'coin_ledger', 'reward_claims', 'treatments', 'profiles', 'sessions', 'recovery_codes', 'admins', 'users'];

// Set TEST_DATABASE_URL=postgres://... to run the same tests against PostgreSQL.
export async function startTestServer(overrides = {}, { reset = true } = {}) {
  const pgUrl = process.env.TEST_DATABASE_URL || '';
  if (pgUrl && reset) {
    const { openPostgres } = await import('../src/db/postgres.js');
    const pg = await openPostgres(pgUrl);
    for (const t of TABLES) await pg.exec(`DROP TABLE IF EXISTS ${t} CASCADE`);
    await pg.close();
  }
  let now = Date.UTC(2026, 11, 21, 12, 0, 0);
  const clock = () => now;
  const env = { NODE_ENV: 'test', SQLITE_PATH: ':memory:', STATIC_DIR: '' };
  const defaults = readConfig(env);
  const config = readConfig(env, {
    sqlitePath: ':memory:',
    databaseUrl: pgUrl,
    adRewards: true,
    // tests create many accounts from one address
    limits: { ...defaults.limits, register: { windowMs: 3600_000, max: 1000 }, ...(overrides.limits || {}) },
    ...overrides,
    ...(overrides.limits ? { limits: { ...defaults.limits, ...overrides.limits } } : {}),
  });
  const db = await openDatabase(config);
  const app = createApp({ config, db, clock });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    db,
    advance: (ms) => {
      now += ms;
    },
    now: () => now,
    client: () => new Client(base),
    async stop() {
      app.locals.stop();
      await new Promise((r) => server.close(r));
      await db.close();
    },
  };
}

/** Minimal browser stand-in: keeps cookies and sends the CSRF header like the game does. */
export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = {};
    this.rawSetCookies = [];
  }

  async req(method, path, body, { csrf = true, headers = {} } = {}) {
    const h = { ...headers };
    if (body !== undefined) h['content-type'] = 'application/json';
    if (csrf && method !== 'GET' && this.cookies.pp_csrf) h['x-csrf-token'] = this.cookies.pp_csrf;
    const cookie = Object.entries(this.cookies)
      .filter(([, v]) => v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
    if (cookie) h.cookie = cookie;
    const res = await fetch(this.base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie()) {
      this.rawSetCookies.push(sc);
      const [pair] = sc.split(';');
      const i = pair.indexOf('=');
      this.cookies[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, body: json, headers: res.headers };
  }

  get = (p, o) => this.req('GET', p, undefined, o);
  post = (p, b = {}, o) => this.req('POST', p, b, o);
  put = (p, b = {}, o) => this.req('PUT', p, b, o);

  async init() {
    return this.get('/api/session');
  }
}

export const GOOD_PASSWORD = 'Glow-Up-2026!';
