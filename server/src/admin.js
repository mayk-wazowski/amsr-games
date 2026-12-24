// The admin role. It is a row in the `admins` table, and only makeAdmin() writes one. No route calls
// it: it runs from scripts/make-admin.js on the computer that holds the database, so nobody can get
// the role through the website, whatever they send.
import { newId } from './security/tokens.js';
import { HttpError } from './http.js';
import { validateUsername, normalizeUsername, checkPassword } from './shared.js';

export async function isAdmin(db, userId) {
  return !!(await db.get('SELECT 1 AS x FROM admins WHERE user_id = ?', [userId]));
}

/**
 * Creates the admin account, or takes over the account with that name. Taking over sets the new
 * password, signs it out everywhere and drops its recovery codes, so whoever had the name before is
 * locked out. Any other admin loses the role: there is one owner.
 */
export async function makeAdmin({ db, hasher, store, clock = () => Date.now() }, username, password) {
  const name = String(username || '').trim();
  const problem = validateUsername(name);
  if (problem) throw new HttpError(400, 'bad_username', problem);
  const pw = checkPassword(password, name);
  if (!pw.ok) throw new HttpError(400, 'weak_password', pw.problems[0]);
  const hash = await hasher.hashPassword(password);
  const key = normalizeUsername(name);
  const now = clock();
  return db.tx(async (t) => {
    const old = await t.get('SELECT id FROM users WHERE username_key = ?', [key]);
    const id = old?.id || newId();
    if (old) {
      await t.run('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?', [hash, now, id]);
      await t.run('DELETE FROM sessions WHERE user_id = ?', [id]);
      await t.run('DELETE FROM recovery_codes WHERE user_id = ?', [id]);
    } else {
      await t.run('INSERT INTO users (id, username, username_key, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, ?, ?, ?)', [id, name, key, hash, now, now]);
      await store.createProfile(t, id);
    }
    await t.run('DELETE FROM admins', []);
    await t.run('INSERT INTO admins (user_id, created_at) VALUES (?, ?)', [id, now]);
    return { username: name, existed: !!old };
  });
}
