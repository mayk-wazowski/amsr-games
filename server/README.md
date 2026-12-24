# Pore Perfect server (accounts and saved progress)

Username + password accounts (no email), saved progress, rewards checked on the server,
daily challenges, weekly events, clinic shop and leaderboards.

## Run it

Needs Node 22.13 or newer.

```bash
cd server
npm install          # express, @node-rs/argon2 (prebuilt), pg (optional, for PostgreSQL)
cp .env.example .env # optional; defaults work for local play
npm start            # http://127.0.0.1:8787
```

In another terminal run the game with `npm run dev` in the project folder. Vite forwards
`/api` to port 8787, so the game and the server share one origin and cookies just work.

To serve the built game and the API together on one port: `npm run build` in the project
folder, then `npm start` here (it serves `../dist` when that folder exists).

Without the server the game still works: it saves on the device as a guest.

## Test it

```bash
npm test                          # API, the admin role, security rules, the game's own save code, the rules
TEST_DATABASE_URL=postgres://user:pass@127.0.0.1:5432/pp_test npm test   # same tests on PostgreSQL
npm start & npm run smoke         # live check against a running server (takes ~7 s)
```

## Database

- Local: SQLite file `server/data/pore-perfect.db` (Node's built-in SQLite, nothing to install).
- Production: set `DATABASE_URL=postgres://...` (and `DATABASE_SSL=true` for hosted databases).
- `schema.sql` creates the same tables in both and runs automatically at start-up.

## How the security works

| Rule | How |
|---|---|
| Passwords | Argon2id (19 MiB, 2 passes). Only the hash is stored, and it never leaves the server. |
| Password strength | 10+ characters, not the username, not a common password, 3 kinds of characters or a 16+ character passphrase. Same rules in the sign-up form (`src/game/progression/accountRules.js`). |
| Sessions | Random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). Only its SHA-256 is stored. 30 days, renewed while used. New token on every login. |
| Login | 8 failed tries per username and 30 per network per 15 minutes. A wrong password and an unknown username get the same message and take the same time. |
| CSRF | State-changing requests must be JSON, come from an allowed origin, and send the `pp_csrf` cookie value back in `X-CSRF-Token`. |
| Admin role | A row in the `admins` table. Only `npm run make-admin`, run on the server's own computer, writes it; no request can. Using an existing name sets a new password and signs that account out everywhere. |
| No email recovery | 10 one-time recovery codes at sign-up (Argon2id-hashed). Using one resets the password and signs out every device. Players can make a new set while signed in. |
| Rewards | The browser never sends coin totals. The server starts each treatment, measures the real time, scores it with the shared rules and pays once. Impossibly fast results are refused. |
| Offline play | Results played without a connection are queued and sent later; the server re-checks them and accepts up to 12 a day (`OFFLINE_DAILY_CAP`). |
| Ad rewards | Off until `AD_REWARDS=on`. Google's web ads give the server no proof that an ad was watched, so a cheater could claim one unseen; each reward is still paid once per period. |
| Damaged save | A save that can't be read is left alone and reported in the log, never replaced by a new one. |
| Claims | Daily and weekly rewards are guarded by a database key, so a second claim is impossible. |
| Privacy | Leaderboards show only username, level and points. Players can delete their account. |

For production: run behind HTTPS, set `NODE_ENV=production`, set `TRUST_PROXY` to the number
of proxies in front (usually 1; with 0 all players share one rate limit), and keep `.env` out of git. Rate limits are in memory; with several
server processes, move them to a shared store such as Redis.

## API (all under /api, JSON)

| Method | Path | |
|---|---|---|
| GET | /health, /time | status and server clock |
| GET | /session | `{ user: { username, admin }, csrfToken }` |
| GET | /auth/username-available?username= | |
| POST | /auth/register | `{ username, password, guestState? }` → recovery codes + profile |
| POST | /auth/login, /auth/logout | |
| POST | /auth/recover | `{ username, code, newPassword }` |
| POST | /auth/password | `{ password, newPassword }` (signed in) |
| POST | /auth/recovery-codes | `{ password }` → new codes |
| GET | /auth/recovery-codes/count | |
| POST | /auth/delete-account | `{ password }` |
| GET | /profile | profile, raw state, daily, event, achievements, shop, tools |
| POST | /treatments/start | `{ customerId, mode }` → `{ treatmentId }` |
| POST | /treatments/:id/finish | `{ completed, mistakes, accuracy, timeMs, stagesDone, blemishTypesDone }` |
| POST | /treatments/offline | `{ results: [...] }` queued offline results |
| POST | /shop/purchase, /shop/equip | `{ itemId, slot? }` |
| POST | /tools/upgrade | `{ toolId }` |
| POST | /daily/claim, /event/claim | |
| PUT | /settings | `{ settings }` |
| GET | /leaderboard?period=weekly\|all | |

The server imports the game rules from `../src/game/progression/` and
`../src/game/data/customers.js`, so deploy it together with the project's `src` folder.
