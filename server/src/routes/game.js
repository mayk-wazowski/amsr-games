// Game routes (signed in). Coins, XP, unlocks and claims are worked out here from
// the shared rules; nothing the browser sends can set a total directly.
import express from 'express';
import { HttpError, asyncRoute, str } from '../http.js';
import { newId } from '../security/tokens.js';
import { fullProfile } from '../store.js';
import {
  applyTreatment, checkCanStart, purchase, equip, upgradeTool, claimDaily, claimWeekly, updateSettings,
  normalizeStats, getCustomer, weekInfo, MODES, VISIT_MODES, GameError, claimAdReward,
} from '../shared.js';

export function gameRoutes({ config, db, clock, store, limiters }) {
  const r = express.Router();

  const respond = async (req, res, out, extra = {}) => {
    res.json({ ...extra, result: out.result, ...fullProfile(out.state, req.user.username, out.now) });
  };

  // a step of an ear or teeth visit takes longer than one spot
  const minPlausibleMs = (completed, mode) => config.minTreatmentMs + completed * (VISIT_MODES.includes(mode) ? config.minMsPerVisitStep : config.minMsPerTarget);

  async function addWeeklyPoints(t, userId, result, now) {
    if (!result.cleared || result.mode === 'sandbox' || VISIT_MODES.includes(result.mode)) return; // the board ranks Pore Perfect only
    await t.run(
      'INSERT INTO weekly_scores (user_id, week_id, points) VALUES (?, ?, ?) ON CONFLICT (user_id, week_id) DO UPDATE SET points = weekly_scores.points + excluded.points',
      [userId, weekInfo(now).weekId, result.score],
    );
  }

  r.get(
    '/profile',
    asyncRoute(async (req, res) => {
      const { state } = await store.loadState(db, req.user.id);
      res.json({ user: { username: req.user.username }, ...fullProfile(state, req.user.username, clock()) });
    }),
  );

  // ---- treatments started on the server (the normal online path)
  r.post(
    '/treatments/start',
    asyncRoute(async (req, res) => {
      const lim = limiters.treatmentStart.hit(req.user.id);
      if (!lim.allowed) throw new HttpError(429, 'rate_limited', 'Too many treatments started. Take a short breather.', { retryAfterMs: lim.retryAfterMs });
      const customerId = str(req.body, 'customerId', { max: 60 });
      const mode = str(req.body, 'mode', { max: 20, optional: true }) || 'campaign';
      const now = clock();
      const { state } = await store.loadState(db, req.user.id);
      try {
        checkCanStart(state, customerId, mode === 'daily' ? 'campaign' : mode, now);
      } catch (e) {
        if (e instanceof GameError) throw new HttpError(e.status, e.code, e.message);
        throw e;
      }
      const id = newId();
      await db.run('INSERT INTO treatments (id, user_id, customer_id, mode, source, started_at) VALUES (?, ?, ?, ?, ?, ?)', [
        id, req.user.id, customerId, mode, 'live', now,
      ]);
      res.status(201).json({ treatmentId: id, startedAt: now, customerId, mode });
    }),
  );

  r.post(
    '/treatments/:id/finish',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id).slice(0, 60);
      const out = await store.mutate(req.user.id, async (state, now, t) => {
        const row = await t.get('SELECT * FROM treatments WHERE id = ? AND user_id = ?', [id, req.user.id]);
        if (!row) throw new HttpError(404, 'unknown_treatment', 'That treatment wasn\u2019t found.');
        if (row.finished_at != null) throw new HttpError(409, 'already_finished', 'This treatment was already saved.');
        const elapsed = now - row.started_at;
        if (elapsed > config.treatmentMaxAgeMs) throw new HttpError(410, 'expired', 'This treatment took too long to save. Start a new one.');
        const customer = getCustomer(row.customer_id);
        const stats = normalizeStats(req.body || {}, customer, row.mode);
        if (row.mode !== 'sandbox' && elapsed < minPlausibleMs(stats.completed, row.mode)) {
          throw new HttpError(422, 'too_fast', 'That treatment finished faster than possible, so it wasn\u2019t counted.');
        }
        // the client's timer is used for scoring, but never longer than the real time that passed
        const timeMs = Math.min(stats.timeMs || elapsed, elapsed);
        const input = {
          ...req.body,
          customerId: row.customer_id,
          mode: row.mode,
          stats: { ...stats, timeMs },
          completed: stats.completed,
          timeMs,
          blemishTypesDone: stats.byType,
          stages: stats.stages,
        };
        const { state: next, result } = applyTreatment(state, input, now);
        const upd = await t.run(
          'UPDATE treatments SET finished_at = ?, score = ?, stars = ?, coins = ?, xp = ? WHERE id = ? AND finished_at IS NULL',
          [now, result.score, result.stars, result.coins, result.xp, id],
        );
        if (upd.changes !== 1) throw new HttpError(409, 'already_finished', 'This treatment was already saved.');
        return { state: next, result, ledger: { reason: `treatment:${row.customer_id}`, ref: id }, after: (tx, res2, n) => addWeeklyPoints(tx, req.user.id, res2, n) };
      });
      await respond(req, res, out);
    }),
  );

  // ---- treatments played while offline, sent later. Checked for plausibility and capped per day.
  // An item may name the live treatment it was started as (its answer got lost on the way). That
  // one is paid here only if it is still open, so the same visit can never be paid twice.
  r.post(
    '/treatments/offline',
    asyncRoute(async (req, res) => {
      const list = req.body?.results;
      if (!Array.isArray(list) || list.length === 0 || list.length > 25) throw new HttpError(400, 'invalid_input', 'Send 1 to 25 results.');
      const outcomes = [];
      let last = null;
      for (const item of list) {
        const clientRef = typeof item?.clientRef === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(item.clientRef) ? item.clientRef : null;
        if (!clientRef) {
          outcomes.push({ clientRef: item?.clientRef ?? null, status: 'rejected', reason: 'invalid_ref' });
          continue;
        }
        try {
          last = await store.mutate(req.user.id, async (state, now, t) => {
            const dup = await t.get('SELECT id FROM treatments WHERE user_id = ? AND client_ref = ?', [req.user.id, clientRef]);
            if (dup) throw new HttpError(409, 'duplicate', 'Already saved.');
            const liveId = typeof item.treatmentId === 'string' ? item.treatmentId.slice(0, 60) : '';
            const live = liveId ? await t.get('SELECT * FROM treatments WHERE id = ? AND user_id = ?', [liveId, req.user.id]) : null;
            if (live && live.finished_at != null) throw new HttpError(409, 'duplicate', 'Already saved.');
            const mode = MODES.includes(item.mode) && item.mode !== 'sandbox' ? item.mode : 'campaign';
            const customer = getCustomer(String(item.customerId || ''));
            if (!customer) throw new HttpError(404, 'unknown_customer', 'Unknown customer.');
            const startedAt = Number(item.startedAt);
            const finishedAt = Number(item.finishedAt);
            if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt) || finishedAt <= startedAt) throw new HttpError(400, 'bad_times', 'Bad times.');
            if (finishedAt > now + 5 * 60_000 || now - finishedAt > config.offlineMaxAgeMs) throw new HttpError(400, 'too_old', 'Too old to sync.');
            const stats = normalizeStats(item, customer, mode);
            const duration = finishedAt - startedAt;
            if (duration < minPlausibleMs(stats.completed, mode) || duration > config.treatmentMaxAgeMs) throw new HttpError(422, 'too_fast', 'Not plausible.');
            const since = now - 86400_000;
            const used = await t.get("SELECT COUNT(*) AS n FROM treatments WHERE user_id = ? AND source = 'offline' AND finished_at >= ?", [req.user.id, since]);
            if (Number(used.n) >= config.offlineDailyCap) throw new HttpError(429, 'offline_cap', 'Daily limit for offline results reached.');
            const timeMs = Math.min(stats.timeMs || duration, duration);
            const { state: next, result } = applyTreatment(
              state,
              { ...item, customerId: customer.id, mode, stats: { ...stats, timeMs }, completed: stats.completed, timeMs, blemishTypesDone: stats.byType, stages: stats.stages },
              now,
            );
            const tid = newId();
            if (live) await t.run('DELETE FROM treatments WHERE id = ? AND finished_at IS NULL', [live.id]); // this row takes its place
            await t.run(
              'INSERT INTO treatments (id, user_id, customer_id, mode, source, client_ref, started_at, finished_at, score, stars, coins, xp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [live ? live.id : tid, req.user.id, customer.id, mode, 'offline', clientRef, startedAt, now, result.score, result.stars, result.coins, result.xp],
            );
            return { state: next, result, ledger: { reason: `offline:${customer.id}`, ref: live ? live.id : tid }, after: (tx, r2, n) => addWeeklyPoints(tx, req.user.id, r2, n) };
          });
          outcomes.push({ clientRef, status: 'saved', result: last.result });
        } catch (e) {
          if (!(e instanceof HttpError) || e.status >= 500) throw e; // our fault, not the result's: the game keeps it and tries again
          const code = e.code || 'error';
          outcomes.push({ clientRef, status: code === 'duplicate' ? 'duplicate' : 'rejected', reason: code, message: e.message });
        }
      }
      const { state } = await store.loadState(db, req.user.id);
      res.json({ outcomes, ...fullProfile(state, req.user.username, clock()) });
    }),
  );

  // ---- shop, tools, challenges, settings
  const simple = (path, action, reason) =>
    r.post(
      path,
      asyncRoute(async (req, res) => {
        const out = await store.mutate(req.user.id, async (state, now) => ({ ...action(state, req.body || {}, now), ledger: { reason } }));
        await respond(req, res, out);
      }),
    );

  simple('/shop/purchase', (s, b, now) => purchase(s, str(b, 'itemId', { max: 60 }), now), 'shop');
  simple('/shop/equip', (s, b) => equip(s, str(b, 'itemId', { max: 60 }), str(b, 'slot', { max: 10, optional: true })), 'equip');
  simple('/tools/upgrade', (s, b, now) => upgradeTool(s, str(b, 'toolId', { max: 40 }), now), 'tool_upgrade');
  r.put(
    '/settings',
    asyncRoute(async (req, res) => {
      const out = await store.mutate(req.user.id, async (state) => updateSettings(state, req.body?.settings));
      await respond(req, res, out);
    }),
  );

  const claim = (path, kind, action) =>
    r.post(
      path,
      asyncRoute(async (req, res) => {
        const out = await store.mutate(req.user.id, async (state, now, t) => {
          const { state: next, result } = action(state, now);
          const period = kind === 'daily' ? result.day : result.weekId;
          // database-level guard: one claim per player per period, whatever the state says
          const ins = await t.run('INSERT INTO reward_claims (user_id, kind, period_id, claimed_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', [
            req.user.id, kind, period, now,
          ]);
          if (ins.changes !== 1) throw new HttpError(409, 'already_claimed', 'You already claimed this reward.');
          return { state: next, result, ledger: { reason: `${kind}:${period}` } };
        });
        await respond(req, res, out);
      }),
    );
  claim('/daily/claim', 'daily', claimDaily);
  claim('/event/claim', 'weekly', claimWeekly);

  // ---- rewarded ads: one claim per reward per period, guarded in the database.
  // Google's web ads give the server no proof that an ad was watched: the browser's word is all there
  // is. So this is off until the site really runs reward ads (AD_REWARDS=on).
  r.post(
    '/ads/reward',
    asyncRoute(async (req, res) => {
      if (!config.adRewards) throw new HttpError(403, 'ads_off', 'Ad rewards are switched off.');
      const kind = str(req.body || {}, 'kind', { max: 30 });
      const ref = str(req.body || {}, 'ref', { max: 40, optional: true });
      const out = await store.mutate(req.user.id, async (state, now, t) => {
        const { state: next, result, periodId } = claimAdReward(state, kind, ref, now);
        const ins = await t.run('INSERT INTO reward_claims (user_id, kind, period_id, claimed_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', [
          req.user.id, 'ad', periodId, now,
        ]);
        if (ins.changes !== 1) throw new HttpError(409, 'already_claimed', 'You already claimed this reward.');
        return { state: next, result, ledger: { reason: `ad:${periodId}` } };
      });
      await respond(req, res, out);
    }),
  );

  // ---- leaderboard: usernames, levels and points only
  r.get(
    '/leaderboard',
    asyncRoute(async (req, res) => {
      const period = req.query.period === 'all' ? 'all' : 'weekly';
      const weekId = weekInfo(clock()).weekId;
      let rows;
      let mine;
      if (period === 'weekly') {
        rows = await db.all(
          'SELECT u.username, p.level, w.points FROM weekly_scores w JOIN users u ON u.id = w.user_id JOIN profiles p ON p.user_id = w.user_id WHERE w.week_id = ? ORDER BY w.points DESC, u.username ASC LIMIT 50',
          [weekId],
        );
        mine = await db.get('SELECT points FROM weekly_scores WHERE user_id = ? AND week_id = ?', [req.user.id, weekId]);
      } else {
        rows = await db.all(
          'SELECT u.username, p.level, p.xp AS points FROM profiles p JOIN users u ON u.id = p.user_id ORDER BY p.xp DESC, u.username ASC LIMIT 50',
        );
        mine = await db.get('SELECT xp AS points FROM profiles WHERE user_id = ?', [req.user.id]);
      }
      res.json({
        period,
        weekId,
        entries: rows.map((row, i) => ({ rank: i + 1, username: row.username, level: Number(row.level), points: Number(row.points), me: row.username === req.user.username })),
        me: { username: req.user.username, points: Number(mine?.points || 0) },
      });
    }),
  );

  return r;
}
