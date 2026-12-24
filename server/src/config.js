// Reads settings from the environment (and server/.env if present).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnvFile() {
  const file = path.join(SERVER_DIR, '.env');
  if (fs.existsSync(file) && typeof process.loadEnvFile === 'function') process.loadEnvFile(file);
}

const bool = (v, d) => (v == null || v === '' ? d : /^(1|true|yes|on)$/i.test(String(v)));
const int = (v, d) => (v == null || v === '' || !Number.isFinite(Number(v)) ? d : Math.floor(Number(v)));

export function readConfig(env = process.env, overrides = {}) {
  const production = env.NODE_ENV === 'production';
  const sameSite = ['Strict', 'Lax', 'None'].find((s) => s.toLowerCase() === String(env.COOKIE_SAMESITE || 'Lax').toLowerCase()) || 'Lax';
  const staticDir = env.STATIC_DIR === undefined ? '../dist' : env.STATIC_DIR;
  const cfg = {
    production,
    port: int(env.PORT, 8787),
    host: env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
    databaseUrl: env.DATABASE_URL || '',
    databaseSsl: bool(env.DATABASE_SSL, false),
    sqlitePath: path.resolve(SERVER_DIR, env.SQLITE_PATH || './data/pore-perfect.db'),
    allowedOrigins: String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    cookieSecure: bool(env.COOKIE_SECURE, production || sameSite === 'None'),
    cookieSameSite: sameSite,
    sessionDays: int(env.SESSION_DAYS, 30),
    trustProxy: int(env.TRUST_PROXY, 0),
    staticDir: staticDir ? path.resolve(SERVER_DIR, staticDir) : '',
    offlineDailyCap: int(env.OFFLINE_DAILY_CAP, 12),
    // anti-cheat: shortest believable treatment = base + per cleared target
    minTreatmentMs: int(env.MIN_TREATMENT_MS, 3000),
    minMsPerTarget: int(env.MIN_MS_PER_TARGET, 700),
    minMsPerVisitStep: int(env.MIN_MS_PER_VISIT_STEP, 1000), // Ear and Smile Perfect
    adRewards: bool(env.AD_REWARDS, false),
    treatmentMaxAgeMs: 3 * 3600 * 1000,
    offlineMaxAgeMs: 7 * 86400 * 1000,
    // rate limits (per window)
    limits: {
      global: { windowMs: 60_000, max: 300 },
      loginIp: { windowMs: 15 * 60_000, max: 30 },
      loginUser: { windowMs: 15 * 60_000, max: 8 },
      register: { windowMs: 60 * 60_000, max: 10 },
      recoverIp: { windowMs: 60 * 60_000, max: 10 },
      recoverUser: { windowMs: 60 * 60_000, max: 5 },
      usernameCheck: { windowMs: 60_000, max: 30 },
      treatmentStart: { windowMs: 60_000, max: 20 },
    },
    argon2: { memoryCost: 19456, timeCost: 2, parallelism: 1 }, // OWASP minimum for Argon2id
    ...overrides,
  };
  if (production && cfg.cookieSameSite === 'None' && !cfg.cookieSecure) {
    throw new Error('COOKIE_SAMESITE=None needs COOKIE_SECURE=true (HTTPS).');
  }
  return cfg;
}
