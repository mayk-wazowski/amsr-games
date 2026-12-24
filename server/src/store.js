// Profile storage. Every change runs a rule from src/game/progression/state.js on the
// server's copy of the state inside one transaction, then saves it with a version check.
import {
  createInitialState, migrateState, profileView, dailyView, weeklyView, achievementsView, shopView, toolsView,
  getCustomer, GameError,
} from './shared.js';
import { newId } from './security/tokens.js';
import { HttpError } from './http.js';

export function createStore(db, clock) {
  async function createProfile(t, userId, state = createInitialState()) {
    const s = migrateState(state);
    await t.run('INSERT INTO profiles (user_id, state, coins, xp, level, version, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)', [
      userId, JSON.stringify(s), s.coins, s.xp, s.level, clock(),
    ]);
    return s;
  }

  async function loadState(t, userId) {
    const row = await t.get('SELECT state, version FROM profiles WHERE user_id = ?', [userId]);
    if (!row) throw new HttpError(404, 'no_profile', 'Profile not found.');
    let parsed = null;
    try {
      parsed = JSON.parse(row.state);
    } catch {
      /* handled below */
    }
    // never go on with an empty save here: the next change would write it over the damaged one for good
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      console.error(`Unreadable save for user ${userId}: left as it is. Fix the "state" column in "profiles" by hand.`);
      throw new HttpError(500, 'save_unreadable', 'Your save can\u2019t be read right now. Nothing was changed.');
    }
    return { state: migrateState(parsed), version: row.version };
  }

  /**
   * Runs fn(state, now, t) -> { state, result, ledger?: {reason, ref}, after?: async(t, result) }
   * in a transaction and saves the new state.
   */
  async function mutate(userId, fn) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await db.tx(async (t) => {
          const now = clock();
          const { state, version } = await loadState(t, userId);
          let out;
          try {
            out = await fn(state, now, t);
          } catch (e) {
            if (e instanceof GameError) throw new HttpError(e.status || 400, e.code, e.message);
            throw e;
          }
          const s = out.state;
          const r = await t.run(
            'UPDATE profiles SET state = ?, coins = ?, xp = ?, level = ?, version = version + 1, updated_at = ? WHERE user_id = ? AND version = ?',
            [JSON.stringify(s), s.coins, s.xp, s.level, now, userId, version],
          );
          if (r.changes !== 1) throw new ConflictRetry();
          const dc = s.coins - state.coins;
          const dx = s.xp - state.xp;
          if (dc || dx) {
            await t.run(
              'INSERT INTO coin_ledger (id, user_id, coins_delta, xp_delta, balance_after, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
              [newId(), userId, dc, dx, s.coins, out.ledger?.reason || 'change', out.ledger?.ref || null, now],
            );
          }
          if (out.after) await out.after(t, out.result, now);
          return { state: s, result: out.result, now };
        });
      } catch (e) {
        if (e instanceof ConflictRetry && attempt < 2) continue;
        if (e instanceof ConflictRetry) throw new HttpError(409, 'busy', 'Your save was busy. Please try again.');
        throw e;
      }
    }
  }

  return { createProfile, loadState, mutate };
}

class ConflictRetry extends Error {}

/** Everything the client needs to draw its screens, built from one state. */
export function fullProfile(state, username, now) {
  return {
    profile: profileView(state, { username, nowMs: now, mode: 'online' }),
    state,
    daily: dailyView(state, now),
    event: weeklyView(state, now),
    achievements: achievementsView(state),
    shop: shopView(state),
    tools: toolsView(state),
    serverTime: now,
  };
}

export { getCustomer };
