// Username + password accounts. No email: recovery uses one-time recovery codes.
import express from 'express';
import { HttpError, asyncRoute, str } from '../http.js';
import { newId } from '../security/tokens.js';
import { makeRecoveryCode, RECOVERY_CODE_COUNT } from '../security/password.js';
import {
  validateUsername, normalizeUsername, checkPassword, normalizeRecoveryCode,
  createInitialState, importGuestState, USERNAME_MAX, PASSWORD_MAX,
} from '../shared.js';
import { fullProfile } from '../store.js';
import { isAdmin } from '../admin.js';

const WRONG_LOGIN = 'Wrong username or password.';
const WRONG_RECOVERY = 'That username and recovery code don\u2019t match.';

export function authRoutes({ db, clock, hasher, store, limiters, sessions, requireUser }) {
  const r = express.Router();

  const limit = (limiter, key, message) => {
    const res = limiter.check(key);
    if (!res.allowed) {
      const mins = Math.ceil(res.retryAfterMs / 60000);
      throw new HttpError(429, 'rate_limited', message || `Too many attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`, {
        retryAfterMs: res.retryAfterMs,
      });
    }
  };

  async function issueRecoveryCodes(t, userId) {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, makeRecoveryCode);
    const hashes = await Promise.all(codes.map((c) => hasher.hashCode(c.normalized)));
    return {
      codes: codes.map((c) => c.display),
      async save(tx) {
        await tx.run('DELETE FROM recovery_codes WHERE user_id = ?', [userId]);
        const now = clock();
        for (const h of hashes) {
          await tx.run('INSERT INTO recovery_codes (id, user_id, code_hash, created_at) VALUES (?, ?, ?, ?)', [newId(), userId, h, now]);
        }
      },
    };
  }

  async function profilePayload(userId, username) {
    const { state } = await store.loadState(db, userId);
    return fullProfile(state, username, clock());
  }

  r.get(
    '/auth/username-available',
    asyncRoute(async (req, res) => {
      limit(limiters.usernameCheck, req.ip);
      limiters.usernameCheck.hit(req.ip);
      const name = String(req.query.username || '').slice(0, USERNAME_MAX + 5);
      const problem = validateUsername(name);
      if (problem) return res.json({ available: false, reason: problem });
      const row = await db.get('SELECT 1 AS x FROM users WHERE username_key = ?', [normalizeUsername(name)]);
      res.json({ available: !row, reason: row ? 'That username is taken.' : null });
    }),
  );

  r.post(
    '/auth/register',
    asyncRoute(async (req, res) => {
      limit(limiters.register, req.ip, 'Too many new accounts from this network. Please try again later.');
      const username = str(req.body, 'username', { max: USERNAME_MAX + 5 }).trim();
      const password = str(req.body, 'password', { max: PASSWORD_MAX + 1 });
      const problem = validateUsername(username);
      if (problem) throw new HttpError(400, 'bad_username', problem);
      const pw = checkPassword(password, username);
      if (!pw.ok) throw new HttpError(400, 'weak_password', pw.problems[0], { problems: pw.problems });
      const key = normalizeUsername(username);
      if (await db.get('SELECT 1 AS x FROM users WHERE username_key = ?', [key])) {
        throw new HttpError(409, 'username_taken', 'That username is taken. Please pick another.');
      }
      limiters.register.hit(req.ip);

      let startState = createInitialState();
      const guest = req.body?.guestState;
      if (guest && typeof guest === 'object' && JSON.stringify(guest).length < 30000) startState = importGuestState(startState, guest);

      const passwordHash = await hasher.hashPassword(password);
      const userId = newId();
      const recovery = await issueRecoveryCodes(null, userId);
      const now = clock();
      try {
        await db.tx(async (t) => {
          await t.run('INSERT INTO users (id, username, username_key, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, ?, ?, ?)', [
            userId, username, key, passwordHash, now, now,
          ]);
          await store.createProfile(t, userId, startState);
          await recovery.save(t);
        });
      } catch (e) {
        if (/unique|duplicate/i.test(String(e?.message))) throw new HttpError(409, 'username_taken', 'That username is taken. Please pick another.');
        throw e;
      }
      await sessions.create(res, userId, req.headers['user-agent']);
      res.status(201).json({
        user: { username, admin: false }, // nobody signs up as admin (see src/admin.js)
        recoveryCodes: recovery.codes,
        recoveryNote:
          'Save these recovery codes somewhere safe. There is no email on this account, so a recovery code is the only way back in if you forget your password. Each code works once.',
        importedGuest: Boolean(guest),
        ...(await profilePayload(userId, username)),
      });
    }),
  );

  r.post(
    '/auth/login',
    asyncRoute(async (req, res) => {
      const username = str(req.body, 'username', { max: 60 }).trim();
      const password = str(req.body, 'password', { max: PASSWORD_MAX + 1 });
      const userKey = `${normalizeUsername(username)}`;
      limit(limiters.loginIp, req.ip);
      limit(limiters.loginUser, userKey);
      const user = await db.get('SELECT id, username, password_hash FROM users WHERE username_key = ?', [userKey]);
      // same work and same message whether or not the username exists
      const ok = await hasher.verifyPassword(user?.password_hash || null, password);
      if (!user || !ok) {
        limiters.loginIp.hit(req.ip);
        limiters.loginUser.hit(userKey);
        throw new HttpError(401, 'bad_login', WRONG_LOGIN);
      }
      limiters.loginUser.reset(userKey);
      if (hasher.needsRehash(user.password_hash)) {
        await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [await hasher.hashPassword(password), user.id]);
      }
      await sessions.destroy(req, res); // fresh token on every login
      await sessions.create(res, user.id, req.headers['user-agent']);
      res.json({ user: { username: user.username, admin: await isAdmin(db, user.id) }, ...(await profilePayload(user.id, user.username)) });
    }),
  );

  r.post(
    '/auth/logout',
    asyncRoute(async (req, res) => {
      await sessions.destroy(req, res);
      res.json({ ok: true });
    }),
  );

  r.post(
    '/auth/recover',
    asyncRoute(async (req, res) => {
      const username = str(req.body, 'username', { max: 60 }).trim();
      const code = normalizeRecoveryCode(str(req.body, 'code', { max: 40 }));
      const newPassword = str(req.body, 'newPassword', { max: PASSWORD_MAX + 1 });
      const userKey = normalizeUsername(username);
      limit(limiters.recoverIp, req.ip);
      limit(limiters.recoverUser, userKey);
      const pw = checkPassword(newPassword, username);
      if (!pw.ok) throw new HttpError(400, 'weak_password', pw.problems[0], { problems: pw.problems });
      limiters.recoverIp.hit(req.ip);
      limiters.recoverUser.hit(userKey);

      const user = await db.get('SELECT id, username FROM users WHERE username_key = ?', [userKey]);
      const codes = user ? await db.all('SELECT id, code_hash FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', [user.id]) : [];
      let match = null;
      if (code.length === 12) {
        for (const c of codes) {
          if (await hasher.verifyCode(c.code_hash, code)) {
            match = c;
            break;
          }
        }
      }
      if (!user || !match) {
        if (!codes.length) await hasher.verifyPassword(null, code); // keep timing similar
        throw new HttpError(401, 'bad_recovery', WRONG_RECOVERY);
      }
      const hash = await hasher.hashPassword(newPassword);
      const now = clock();
      await db.tx(async (t) => {
        const used = await t.run('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL', [now, match.id]);
        if (used.changes !== 1) throw new HttpError(401, 'bad_recovery', WRONG_RECOVERY);
        await t.run('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?', [hash, now, user.id]);
        await t.run('DELETE FROM sessions WHERE user_id = ?', [user.id]); // sign out everywhere
      });
      limiters.loginUser.reset(userKey);
      await sessions.create(res, user.id, req.headers['user-agent']);
      const left = await db.get('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', [user.id]);
      res.json({ user: { username: user.username, admin: await isAdmin(db, user.id) }, remainingCodes: Number(left.n), ...(await profilePayload(user.id, user.username)) });
    }),
  );

  // ---- signed-in account management
  async function requirePassword(req) {
    const password = str(req.body, 'password', { max: PASSWORD_MAX + 1 });
    limit(limiters.loginUser, `pw:${req.user.id}`);
    const row = await db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!(await hasher.verifyPassword(row?.password_hash || null, password))) {
      limiters.loginUser.hit(`pw:${req.user.id}`);
      throw new HttpError(401, 'bad_password', 'That password isn\u2019t right.');
    }
  }

  r.post(
    '/auth/password',
    requireUser,
    asyncRoute(async (req, res) => {
      await requirePassword(req);
      const newPassword = str(req.body, 'newPassword', { max: PASSWORD_MAX + 1 });
      const pw = checkPassword(newPassword, req.user.username);
      if (!pw.ok) throw new HttpError(400, 'weak_password', pw.problems[0], { problems: pw.problems });
      const hash = await hasher.hashPassword(newPassword);
      await db.tx(async (t) => {
        await t.run('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?', [hash, clock(), req.user.id]);
        await t.run('DELETE FROM sessions WHERE user_id = ?', [req.user.id]);
      });
      await sessions.create(res, req.user.id, req.headers['user-agent']);
      res.json({ ok: true });
    }),
  );

  r.post(
    '/auth/recovery-codes',
    requireUser,
    asyncRoute(async (req, res) => {
      await requirePassword(req);
      const recovery = await issueRecoveryCodes(null, req.user.id);
      await db.tx((t) => recovery.save(t));
      res.json({ recoveryCodes: recovery.codes });
    }),
  );

  r.get(
    '/auth/recovery-codes/count',
    requireUser,
    asyncRoute(async (req, res) => {
      const left = await db.get('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', [req.user.id]);
      res.json({ remaining: Number(left.n) });
    }),
  );

  r.post(
    '/auth/delete-account',
    requireUser,
    asyncRoute(async (req, res) => {
      await requirePassword(req);
      await db.run('DELETE FROM users WHERE id = ?', [req.user.id]); // cascades to all player data
      await sessions.destroy(req, res);
      res.json({ ok: true });
    }),
  );

  return r;
}
