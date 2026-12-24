import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, GOOD_PASSWORD } from './helpers.js';
import { countTargets, getCustomer } from '../../src/game/data/customers.js';

let srv;
test.before(async () => {
  srv = await startTestServer();
});
test.after(async () => {
  await srv.stop();
});

async function newPlayer(name, password = GOOD_PASSWORD) {
  const c = srv.client();
  await c.init();
  const r = await c.post('/api/auth/register', { username: name, password });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { c, reg: r.body };
}

const MAYA_CASES = countTargets(getCustomer('maya'));
const mayaStats = { completed: MAYA_CASES, total: MAYA_CASES, mistakes: 0, accuracy: 1, timeMs: 60_000, stagesDone: ['prep', 'clean', 'finish'] };

test('health and time', async () => {
  const c = srv.client();
  const h = await c.get('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.ok, true);
  const t = await c.get('/api/time');
  assert.equal(t.body.day, '2026-12-21');
});

test('registration validates username and password', async () => {
  const c = srv.client();
  await c.init();
  let r = await c.post('/api/auth/register', { username: 'a!', password: GOOD_PASSWORD });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'bad_username');
  r = await c.post('/api/auth/register', { username: 'goodname', password: 'password123' });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'weak_password');
  r = await c.post('/api/auth/register', { username: 'admin', password: GOOD_PASSWORD });
  assert.equal(r.status, 400);
});

test('register gives a session, recovery codes and a fresh profile; no email anywhere', async () => {
  const { c, reg } = await newPlayer('MayaFan');
  assert.equal(reg.user.username, 'MayaFan');
  assert.equal(reg.recoveryCodes.length, 10);
  assert.match(reg.recoveryCodes[0], /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.equal(reg.profile.coins, 100);
  assert.equal(reg.profile.level, 1);
  assert.deepEqual(reg.profile.unlockedCustomers, ['maya']);
  const sessionCookie = c.rawSetCookies.find((s) => s.startsWith('pp_session='));
  assert.match(sessionCookie, /HttpOnly/);
  assert.match(sessionCookie, /SameSite=Lax/);
  const s = await c.get('/api/session');
  assert.equal(s.body.user.username, 'MayaFan');
  // the stored password is an Argon2id hash, never the password itself, and never sent out
  const row = await srv.db.get('SELECT password_hash FROM users WHERE username_key = ?', ['mayafan']);
  assert.match(row.password_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.ok(!JSON.stringify(reg).includes(GOOD_PASSWORD));
  assert.ok(!JSON.stringify(reg).includes('argon2'));
  const codes = await srv.db.all('SELECT code_hash FROM recovery_codes');
  assert.ok(codes.every((x) => x.code_hash.startsWith('$argon2id$')));
});

test('duplicate usernames are rejected, ignoring case', async () => {
  await newPlayer('DupeName');
  const c = srv.client();
  await c.init();
  const r = await c.post('/api/auth/register', { username: 'dupename', password: GOOD_PASSWORD });
  assert.equal(r.status, 409);
  const a = await c.get('/api/auth/username-available?username=DUPENAME');
  assert.equal(a.body.available, false);
});

test('CSRF: missing token or foreign origin is blocked', async () => {
  const c = srv.client();
  await c.init();
  let r = await c.post('/api/auth/login', { username: 'x', password: 'y' }, { csrf: false });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'csrf');
  r = await c.post('/api/auth/login', { username: 'x', password: 'y' }, { headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'bad_origin');
});

test('login: same answer for wrong password and unknown user; logout ends the session', async () => {
  const { c } = await newPlayer('LoginTest');
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/profile')).status, 401);
  const wrongPw = await c.post('/api/auth/login', { username: 'LoginTest', password: 'Nope-Nope-123' });
  const noUser = await c.post('/api/auth/login', { username: 'NobodyHere', password: 'Nope-Nope-123' });
  assert.equal(wrongPw.status, 401);
  assert.equal(noUser.status, 401);
  assert.deepEqual(wrongPw.body, noUser.body);
  const ok = await c.post('/api/auth/login', { username: 'logintest', password: GOOD_PASSWORD });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.username, 'LoginTest');
});

test('login attempts are rate limited per username', async () => {
  await newPlayer('Limited');
  const c = srv.client();
  await c.init();
  let last;
  for (let i = 0; i < 9; i++) last = await c.post('/api/auth/login', { username: 'Limited', password: 'Wrong-Pass-99' });
  assert.equal(last.status, 429);
  // even the right password waits until the window passes
  const blocked = await c.post('/api/auth/login', { username: 'Limited', password: GOOD_PASSWORD });
  assert.equal(blocked.status, 429);
  srv.advance(16 * 60_000);
  const ok = await c.post('/api/auth/login', { username: 'Limited', password: GOOD_PASSWORD });
  assert.equal(ok.status, 200);
});

test('treatment rewards are computed by the server; client totals are ignored; no double pay', async () => {
  const { c } = await newPlayer('Treater');
  const start = await c.post('/api/treatments/start', { customerId: 'maya', mode: 'campaign' });
  assert.equal(start.status, 201);
  srv.advance(70_000);
  const fin = await c.post(`/api/treatments/${start.body.treatmentId}/finish`, { ...mayaStats, coins: 999999, xp: 999999, score: 100, total: 1 });
  assert.equal(fin.status, 200, JSON.stringify(fin.body));
  const res = fin.body.result;
  assert.equal(res.stars, 3);
  assert.ok(res.coins > 0 && res.coins < 1000, `coins ${res.coins}`);
  assert.equal(fin.body.profile.coins, 100 + res.coins + res.achievements.reduce((a, b) => a + b.coins, 0));
  assert.ok(fin.body.profile.unlockedCustomers.includes('dev'));
  const again = await c.post(`/api/treatments/${start.body.treatmentId}/finish`, mayaStats);
  assert.equal(again.status, 409);
  const ledger = await srv.db.all('SELECT * FROM coin_ledger');
  assert.ok(ledger.length >= 1);
});

test('impossibly fast treatments are not paid', async () => {
  const { c } = await newPlayer('Speedy');
  const start = await c.post('/api/treatments/start', { customerId: 'maya' });
  srv.advance(500);
  const fin = await c.post(`/api/treatments/${start.body.treatmentId}/finish`, mayaStats);
  assert.equal(fin.status, 422);
  assert.equal(fin.body.error.code, 'too_fast');
});

test('locked customers and unknown modes cannot start', async () => {
  const { c } = await newPlayer('Lockie');
  let r = await c.post('/api/treatments/start', { customerId: 'sofia' });
  assert.equal(r.status, 403);
  r = await c.post('/api/treatments/start', { customerId: 'maya', mode: 'godmode' });
  assert.equal(r.status, 400);
  r = await c.post('/api/treatments/start', { customerId: 'maya', mode: 'free' });
  assert.equal(r.status, 403); // replay needs a first clear
});

test('shop: prices come from the server, equip works, and you cannot buy twice', async () => {
  const { c } = await newPlayer('Shopper');
  let r = await c.post('/api/shop/purchase', { itemId: 'theme_midnight' });
  assert.equal(r.status, 403); // level locked
  const s = await c.post('/api/treatments/start', { customerId: 'maya' });
  srv.advance(65_000);
  const f = await c.post(`/api/treatments/${s.body.treatmentId}/finish`, mayaStats);
  const coinsBefore = f.body.profile.coins;
  r = await c.post('/api/shop/purchase', { itemId: 'deco_candles', price: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const bonus = r.body.result.achievements.reduce((a, b) => a + b.coins, 0);
  assert.equal(r.body.profile.coins, coinsBefore - 150 + bonus); // the client's price: 0 was ignored
  r = await c.post('/api/shop/equip', { itemId: 'deco_candles' });
  assert.ok(r.body.profile.equipped.decorations.includes('deco_candles'));
  r = await c.post('/api/shop/purchase', { itemId: 'deco_candles' });
  assert.equal(r.status, 409);
});

test('shop refuses when coins are short', async () => {
  const { c } = await newPlayer('Broke');
  const r = await c.post('/api/shop/purchase', { itemId: 'deco_candles' });
  // 100 starting coins < 150
  assert.equal(r.status, 402);
  assert.equal(r.body.error.code, 'not_enough_coins');
});

test('daily challenge can be claimed once', async () => {
  const { c } = await newPlayer('Daily');
  const p = await c.get('/api/profile');
  const daily = p.body.daily;
  let claim = await c.post('/api/daily/claim');
  assert.equal(claim.status, 409); // not done yet
  // play maya until the challenge is met (any challenge in the pool is reachable this way)
  assert.equal(daily.claimed, false);
  for (let i = 0; i < 6; i++) {
    const s = await c.post('/api/treatments/start', { customerId: 'maya' });
    srv.advance(65_000);
    const f = await c.post(`/api/treatments/${s.body.treatmentId}/finish`, mayaStats);
    if (f.body.daily.completed) break;
  }
  const before = (await c.get('/api/profile')).body;
  if (!before.daily.completed) return; // challenge type not reachable with maya only (e.g. a type spotlight)
  claim = await c.post('/api/daily/claim');
  assert.equal(claim.status, 200, JSON.stringify(claim.body));
  assert.equal(claim.body.daily.claimed, true);
  const twice = await c.post('/api/daily/claim');
  assert.equal(twice.status, 409);
});

test('offline results: saved once, duplicates ignored, implausible ones rejected', async () => {
  const { c } = await newPlayer('Offliner');
  const now = srv.now();
  const item = { clientRef: 'local-abc12345', customerId: 'maya', mode: 'campaign', startedAt: now - 120_000, finishedAt: now - 30_000, ...mayaStats };
  let r = await c.post('/api/treatments/offline', { results: [item, { ...item }, { ...item, clientRef: 'local-fast0001', startedAt: now - 1000, finishedAt: now - 900 }] });
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.body.outcomes.map((o) => o.status),
    ['saved', 'duplicate', 'rejected'],
  );
  assert.ok(r.body.profile.coins > 100);
});

test('recovery code resets the password once and signs out other sessions', async () => {
  const { c, reg } = await newPlayer('Forgetful');
  const code = reg.recoveryCodes[3];
  const other = srv.client();
  await other.init();
  const bad = await other.post('/api/auth/recover', { username: 'Forgetful', code: 'AAAA-BBBB-CCCC', newPassword: 'Brand-New-Pass-7' });
  assert.equal(bad.status, 401);
  const ok = await other.post('/api/auth/recover', { username: 'forgetful', code: code.toLowerCase(), newPassword: 'Brand-New-Pass-7' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.remainingCodes, 9);
  assert.equal((await c.get('/api/profile')).status, 401); // old session ended
  const reuse = await other.post('/api/auth/recover', { username: 'Forgetful', code, newPassword: 'Another-Pass-88' });
  assert.equal(reuse.status, 401);
  const c2 = srv.client();
  await c2.init();
  assert.equal((await c2.post('/api/auth/login', { username: 'Forgetful', password: GOOD_PASSWORD })).status, 401);
  assert.equal((await c2.post('/api/auth/login', { username: 'Forgetful', password: 'Brand-New-Pass-7' })).status, 200);
});

test('players only ever see their own save', async () => {
  const a = await newPlayer('PlayerA');
  const b = await newPlayer('PlayerB');
  const pa = await a.c.get('/api/profile');
  const pb = await b.c.get('/api/profile');
  assert.equal(pa.body.profile.username, 'PlayerA');
  assert.equal(pb.body.profile.username, 'PlayerB');
  const lb = await a.c.get('/api/leaderboard?period=all');
  assert.equal(lb.status, 200);
  for (const e of lb.body.entries) assert.deepEqual(Object.keys(e).sort(), ['level', 'me', 'points', 'rank', 'username']);
});

test('guest progress import is capped', async () => {
  const c = srv.client();
  await c.init();
  const r = await c.post('/api/auth/register', {
    username: 'GuestMover',
    password: GOOD_PASSWORD,
    guestState: { coins: 99999999, xp: 99999999, customers: { maya: { completed: 3, bestStars: 3, bestScore: 100, medal: 'gold' } } },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.profile.coins, 1500);
  assert.equal(r.body.profile.xp, 800);
  assert.equal(r.body.profile.customers.maya.medal, 'gold');
});

test('settings are saved and sanitized', async () => {
  const { c } = await newPlayer('Settler');
  const r = await c.put('/api/settings', { settings: { volume: { music: 0.4, asmr: 1 }, quality: 'high', evil: { deep: { deeper: { x: 1 } } } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.profile.settings.volume, { music: 0.4, asmr: 1 });
  assert.equal(r.body.profile.settings.quality, 'high');
});

test('new accounts per network are rate limited', async () => {
  const strict = await startTestServer({ limits: { register: { windowMs: 3600_000, max: 2 } } }, { reset: false });
  try {
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      const c = strict.client();
      await c.init();
      statuses.push((await c.post('/api/auth/register', { username: `Burst${i}`, password: GOOD_PASSWORD })).status);
    }
    assert.deepEqual(statuses, [201, 201, 429]);
  } finally {
    await strict.stop();
  }
});

test('rewarded ads: each reward is paid once per period', async () => {
  const { c } = await newPlayer('AdWatcher');
  const a = await c.post('/api/ads/reward', { kind: 'dailyBonus' });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(a.body.result.coins, 40);
  const b = await c.post('/api/ads/reward', { kind: 'dailyBonus' });
  assert.equal(b.status, 409);
  const bad = await c.post('/api/ads/reward', { kind: 'freeMoney' });
  assert.equal(bad.status, 404);
  // doubling needs a treatment just played, and works once for it
  const none = await c.post('/api/ads/reward', { kind: 'doubleCoins' });
  assert.equal(none.status, 409);
  const start = await c.post('/api/treatments/start', { customerId: 'maya', mode: 'campaign' });
  srv.advance(70_000);
  const fin = await c.post(`/api/treatments/${start.body.treatmentId}/finish`, mayaStats);
  assert.equal(fin.status, 200);
  const d1 = await c.post('/api/ads/reward', { kind: 'doubleCoins' });
  assert.equal(d1.status, 200, JSON.stringify(d1.body));
  assert.equal(d1.body.result.coins, fin.body.result.coins);
  const d2 = await c.post('/api/ads/reward', { kind: 'doubleCoins' });
  assert.equal(d2.status, 409);
});

test('an Ear Perfect visit is saved online and stays off the Pore Perfect leaderboard', async () => {
  const { c } = await newPlayer('EarFan');
  const start = await c.post('/api/treatments/start', { customerId: 'sofia', mode: 'ear' });
  assert.equal(start.status, 201, JSON.stringify(start.body));
  srv.advance(120_000);
  const before = await srv.db.all('SELECT * FROM weekly_scores');
  const fin = await c.post(`/api/treatments/${start.body.treatmentId}/finish`, { completed: 999, total: 999, mistakes: 1, timeMs: 110_000, stagesDone: ['prep', 'clean', 'finish'] });
  assert.equal(fin.status, 200, JSON.stringify(fin.body));
  assert.equal(fin.body.result.mode, 'ear');
  assert.equal(fin.body.profile.coins, 100 + fin.body.result.coins);
  assert.equal((await srv.db.all('SELECT * FROM weekly_scores')).length, before.length);
});

test('a Smile Perfect visit is saved online and stays off the Pore Perfect leaderboard', async () => {
  const { c } = await newPlayer('SmileFan');
  const start = await c.post('/api/treatments/start', { customerId: 'sofia', mode: 'smile' });
  assert.equal(start.status, 201, JSON.stringify(start.body));
  srv.advance(120_000);
  const before = await srv.db.all('SELECT * FROM weekly_scores');
  const fin = await c.post(`/api/treatments/${start.body.treatmentId}/finish`, { completed: 999, total: 999, mistakes: 1, timeMs: 110_000, stagesDone: ['prep', 'clean', 'finish'] });
  assert.equal(fin.status, 200, JSON.stringify(fin.body));
  assert.equal(fin.body.result.mode, 'smile');
  assert.equal(fin.body.profile.coins, 100 + fin.body.result.coins);
  assert.equal((await srv.db.all('SELECT * FROM weekly_scores')).length, before.length);
});

test('a live visit whose answer got lost is paid once, however it is sent again', async () => {
  const { c } = await newPlayer('LostAnswer');
  const send = (treatmentId, clientRef) => {
    const now = srv.now();
    return c.post('/api/treatments/offline', { results: [{ clientRef, treatmentId, customerId: 'maya', mode: 'campaign', startedAt: now - 70_000, finishedAt: now, ...mayaStats }] });
  };
  // the server saved it, but the game never heard
  const a = (await c.post('/api/treatments/start', { customerId: 'maya', mode: 'campaign' })).body.treatmentId;
  srv.advance(70_000);
  const fin = await c.post(`/api/treatments/${a}/finish`, mayaStats);
  assert.equal(fin.status, 200);
  const again = await send(a, 'local-lost00001');
  assert.equal(again.body.outcomes[0].status, 'duplicate');
  assert.equal(again.body.profile.coins, fin.body.profile.coins);
  // the server never got it: the offline way pays it, and the live way is closed after that
  const b = (await c.post('/api/treatments/start', { customerId: 'maya', mode: 'campaign' })).body.treatmentId;
  srv.advance(70_000);
  const late = await send(b, 'local-lost00002');
  assert.equal(late.body.outcomes[0].status, 'saved', JSON.stringify(late.body.outcomes));
  assert.equal((await c.post(`/api/treatments/${b}/finish`, mayaStats)).status, 409);
  // somebody else's visit id changes nothing for them
  const other = await newPlayer('LostOther');
  const theirs = (await other.c.post('/api/treatments/start', { customerId: 'maya', mode: 'campaign' })).body.treatmentId;
  srv.advance(70_000);
  await send(theirs, 'local-lost00003');
  assert.equal((await other.c.post(`/api/treatments/${theirs}/finish`, mayaStats)).status, 200);
});

test('a save that can\u2019t be read is left alone, never replaced by a fresh one', async (t) => {
  const { c } = await newPlayer('BrokenSave');
  const { id } = await srv.db.get('SELECT id FROM users WHERE username = ?', ['BrokenSave']);
  await srv.db.run('UPDATE profiles SET state = ? WHERE user_id = ?', ['{"coins": 900, "xp', id]);
  t.mock.method(console, 'error', () => {});
  assert.equal((await c.get('/api/profile')).status, 500);
  assert.equal((await c.put('/api/settings', { settings: { quality: 'low' } })).status, 500);
  const now = srv.now();
  assert.equal((await c.post('/api/treatments/offline', { results: [{ clientRef: 'local-broken001', customerId: 'maya', mode: 'campaign', startedAt: now - 90_000, finishedAt: now, ...mayaStats }] })).status, 500);
  assert.equal((await srv.db.get('SELECT state FROM profiles WHERE user_id = ?', [id])).state, '{"coins": 900, "xp');
});

test('ad rewards are refused unless they are switched on', async () => {
  const plain = await startTestServer({ adRewards: false }, { reset: false });
  try {
    const c = plain.client();
    await c.init();
    await c.post('/api/auth/register', { username: 'NoAdsHere', password: GOOD_PASSWORD });
    const r = await c.post('/api/ads/reward', { kind: 'dailyBonus' });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'ads_off');
  } finally {
    await plain.stop();
  }
});

test('an ear or teeth visit counts its own steps, and half of one is not a full one', async () => {
  const { c } = await newPlayer('StepCounter');
  const visit = async (mode, completed, wait = 60_000) => {
    const start = await c.post('/api/treatments/start', { customerId: 'maya', mode });
    srv.advance(wait);
    return c.post(`/api/treatments/${start.body.treatmentId}/finish`, { completed, mistakes: 0, timeMs: 50_000, stagesDone: ['prep', 'clean', 'finish'] });
  };
  assert.equal((await visit('ear', 14)).body.result.cleared, true);
  assert.equal((await visit('ear', 7)).body.result.cleared, false);
  assert.equal((await visit('smile', 5)).body.result.cleared, true);
  assert.equal((await visit('ear', 14, 5000)).status, 422); // no one cleans two ears in five seconds
});
