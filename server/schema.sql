-- Pore Perfect database schema.
-- Written in the subset of SQL that both PostgreSQL (production) and SQLite
-- (local development) accept, so the same file creates both databases.
-- Times are milliseconds since 1970 (BIGINT). Ids are random text ids.

CREATE TABLE IF NOT EXISTS users (
  id                  TEXT PRIMARY KEY,
  username            TEXT NOT NULL,              -- as typed, for display
  username_key        TEXT NOT NULL UNIQUE,       -- lower case, for lookups
  password_hash       TEXT NOT NULL,              -- Argon2id hash, never sent to the browser
  created_at          BIGINT NOT NULL,
  password_changed_at BIGINT NOT NULL
);

-- The owner's admin login. No address of the API writes here: only scripts/make-admin.js, run on the
-- computer that holds the database (see src/admin.js).
CREATE TABLE IF NOT EXISTS admins (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL
);

-- One-time recovery codes (there is no email). Stored only as Argon2id hashes.
CREATE TABLE IF NOT EXISTS recovery_codes (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  used_at    BIGINT
);
CREATE INDEX IF NOT EXISTS recovery_codes_user ON recovery_codes(user_id);

-- Sessions: the browser holds a random token in an httpOnly cookie; only its SHA-256 is stored.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   BIGINT NOT NULL,
  expires_at   BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  user_agent   TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);

-- Saved progress. `state` is the JSON produced by src/game/progression/state.js and is
-- only ever changed by the server running those rules. version = optimistic locking.
CREATE TABLE IF NOT EXISTS profiles (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state      TEXT NOT NULL,
  coins      BIGINT NOT NULL DEFAULT 0,
  xp         BIGINT NOT NULL DEFAULT 0,
  level      INTEGER NOT NULL DEFAULT 1,
  version    INTEGER NOT NULL DEFAULT 1,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS profiles_xp ON profiles(xp);

-- Every treatment: started on the server ('live') or played offline and sent later ('offline').
-- finished_at IS NULL = still open. A treatment can be finished (and paid) only once.
CREATE TABLE IF NOT EXISTS treatments (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL,
  mode        TEXT NOT NULL,
  source      TEXT NOT NULL,
  client_ref  TEXT,
  started_at  BIGINT NOT NULL,
  finished_at BIGINT,
  score       INTEGER,
  stars       INTEGER,
  coins       INTEGER,
  xp          INTEGER,
  UNIQUE (user_id, client_ref)
);
CREATE INDEX IF NOT EXISTS treatments_user_started ON treatments(user_id, started_at);

-- Daily challenge and weekly event claims: the primary key makes a second claim impossible.
CREATE TABLE IF NOT EXISTS reward_claims (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,     -- 'daily' | 'weekly'
  period_id  TEXT NOT NULL,     -- '2026-12-21' | '2026-W52'
  claimed_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, kind, period_id)
);

-- Audit trail of every coin and XP change.
CREATE TABLE IF NOT EXISTS coin_ledger (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coins_delta   BIGINT NOT NULL,
  xp_delta      BIGINT NOT NULL,
  balance_after BIGINT NOT NULL,
  reason        TEXT NOT NULL,
  ref           TEXT,
  created_at    BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS coin_ledger_user ON coin_ledger(user_id, created_at);

-- Weekly leaderboard points (sum of scores of cleared, non-sandbox treatments).
CREATE TABLE IF NOT EXISTS weekly_scores (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_id TEXT NOT NULL,
  points  BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week_id)
);
CREATE INDEX IF NOT EXISTS weekly_scores_week ON weekly_scores(week_id, points);
