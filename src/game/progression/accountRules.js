// Username and password rules, shared by the sign-up form and the server.
// The server always re-checks; the browser copy is only for instant feedback.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const RESERVED = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'moderator', 'mod', 'staff',
  'poreperfect', 'pore_perfect', 'official', 'null', 'undefined', 'guest', 'anonymous',
]);

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', '1234567890', '12345678910',
  'qwertyuiop', 'qwerty1234', 'qwerty123456', 'iloveyou12', 'letmein123', 'welcome123',
  'abcdefghij', 'abc1234567', 'football12', 'baseball12', 'monkey1234', 'dragon1234',
  'sunshine12', 'princess12', 'superman12', 'trustno123', 'poreperfect', 'pimplepop1',
  '1q2w3e4r5t', 'zaq12wsxcde', 'aaaaaaaaaa', '0000000000', '1111111111', '1234512345',
]);

/** Returns null when valid, otherwise a short message for the player. */
export function validateUsername(raw) {
  if (typeof raw !== 'string') return 'Choose a username.';
  const name = raw.trim();
  if (name.length < USERNAME_MIN) return `Usernames need at least ${USERNAME_MIN} characters.`;
  if (name.length > USERNAME_MAX) return `Usernames can be at most ${USERNAME_MAX} characters.`;
  if (!/^[A-Za-z0-9_]+$/.test(name)) return 'Use only letters, numbers and underscores.';
  if (/^_|_$/.test(name)) return 'Usernames can\u2019t start or end with an underscore.';
  if (/__/.test(name)) return 'Usernames can\u2019t contain two underscores in a row.';
  if (RESERVED.has(name.toLowerCase())) return 'That username is reserved. Please pick another.';
  return null;
}

export function normalizeUsername(raw) {
  return String(raw || '').trim().toLowerCase();
}

/**
 * Password strength check. Returns { ok, score 0..4, label, problems:[] }.
 * Rules: 10..128 characters, not the username, not a common password,
 * and either 3 kinds of characters or 16+ characters (a passphrase).
 */
export function checkPassword(password, username = '') {
  const problems = [];
  const pw = typeof password === 'string' ? password : '';
  if (pw.length < PASSWORD_MIN) problems.push(`Use at least ${PASSWORD_MIN} characters.`);
  if (pw.length > PASSWORD_MAX) problems.push(`Use at most ${PASSWORD_MAX} characters.`);
  const lower = pw.toLowerCase();
  const user = normalizeUsername(username);
  if (user && user.length >= 3 && lower.includes(user)) problems.push('Don\u2019t include your username.');
  if (COMMON_PASSWORDS.has(lower)) problems.push('That password is too common.');
  if (/^(.)\1+$/.test(pw)) problems.push('Don\u2019t repeat one character.');
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (pw.length < 16 && kinds < 3) problems.push('Mix letters, numbers and symbols, or use a longer passphrase (16+ characters).');
  let score = 0;
  if (pw.length >= PASSWORD_MIN) score++;
  if (pw.length >= 14) score++;
  if (kinds >= 3) score++;
  if (pw.length >= 20 || (kinds === 4 && pw.length >= 12)) score++;
  if (problems.length) score = Math.min(score, 1);
  const label = ['Too weak', 'Weak', 'Okay', 'Strong', 'Very strong'][score];
  return { ok: problems.length === 0, score, label, problems };
}

/** Recovery codes look like ABCD-EFGH-JKLM (Crockford base32, no I/L/O/U). */
export function normalizeRecoveryCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}
