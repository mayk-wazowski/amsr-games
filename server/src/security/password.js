// Argon2id password and recovery-code hashing (@node-rs/argon2, prebuilt binaries).
import { hash, verify } from '@node-rs/argon2';
import crypto from 'node:crypto';

const ARGON2ID = 2; // @node-rs/argon2 Algorithm.Argon2id

export function createHasher(params) {
  const opts = { algorithm: ARGON2ID, memoryCost: params.memoryCost, timeCost: params.timeCost, parallelism: params.parallelism };
  // Recovery codes carry 60 random bits, so lighter settings are still safe.
  const codeOpts = { ...opts, memoryCost: 8192, timeCost: 2 };
  const paramTag = `m=${opts.memoryCost},t=${opts.timeCost},p=${opts.parallelism}`;
  // Used when a username doesn't exist, so a wrong name takes as long as a wrong password.
  let dummy = null;
  const dummyHash = async () => (dummy ??= await hash(crypto.randomBytes(24).toString('hex'), opts));

  return {
    hashPassword: (pw) => hash(pw, opts),
    async verifyPassword(stored, pw) {
      if (!stored) {
        await verify(await dummyHash(), pw).catch(() => false);
        return false;
      }
      try {
        return await verify(stored, pw);
      } catch {
        return false;
      }
    },
    needsRehash: (stored) => !String(stored).startsWith('$argon2id$') || !String(stored).includes(paramTag),
    hashCode: (code) => hash(code, codeOpts),
    async verifyCode(stored, code) {
      try {
        return await verify(stored, code);
      } catch {
        return false;
      }
    },
    warmUp: () => dummyHash(),
  };
}

// Crockford base32 without I, L, O, U.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Returns { display: 'ABCD-EFGH-JKMN', normalized: 'ABCDEFGHJKMN' } with 60 random bits. */
export function makeRecoveryCode() {
  const bytes = crypto.randomBytes(12);
  let s = '';
  for (let i = 0; i < 12; i++) s += ALPHABET[bytes[i] & 31];
  return { display: `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`, normalized: s };
}

export const RECOVERY_CODE_COUNT = 10;
