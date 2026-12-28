// End-to-end check of the game's own save code (src/services) against a real server:
// guest play, sign-up with guest import, online saving, going offline, and syncing back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { countTargets, getCustomer } from '../../src/game/data/customers.js';
import { startTestServer, GOOD_PASSWORD } from './helpers.js';

let srv;
let offline = false;
const realNow = Date.now;
let skew = 0; // how far the player's clock is ahead
let loseAnswer = null; // a path whose next answer gets lost after the server has done its work
const jar = {};

test.before(async () => {
  srv = await startTestServer();
  // the player's clock follows the test server's fake one from the start (mixing it with today's date broke this test a week later)
  Date.now = () => srv.now() + skew;
  const realFetch = globalThis.fetch;
  // a browser-like fetch: relative /api URLs, a cookie jar, and a switch to cut the network
  globalThis.fetch = async (url, opts = {}) => {
    if (offline) throw new TypeError('Failed to fetch');
    const headers = { ...(opts.headers || {}) };
    const cookie = Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
    if (cookie) headers.cookie = cookie;
    const { signal, credentials, ...rest } = opts;
    void signal;
    void credentials;
    const res = await realFetch(srv.base + url, { ...rest, headers });
    if (loseAnswer && url.includes(loseAnswer)) {
      loseAnswer = null;
      throw new TypeError('Failed to fetch');
    }
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(';');
      const i = pair.indexOf('=');
      jar[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
    }
    return res;
  };
});
test.after(async () => {
  Date.now = realNow;
  await srv.stop();
});

const MAYA_CASES = countTargets(getCustomer('maya'));
const stats = { completed: MAYA_CASES, total: MAYA_CASES, mistakes: 1, accuracy: 0.9, timeMs: 50_000 };

test('guest -> account -> online -> offline -> sync', async () => {
  const progress = await import('../../src/services/progress.js');
  const auth = await import('../../src/services/auth.js');

  // 1. guest
  let p = await progress.loadProfile();
  assert.equal(p.mode, 'guest');
  assert.equal(p.coins, 100);
  await progress.startTreatment('maya');
  let r = await progress.saveTreatmentResult({ customerId: 'maya', stats, stagesDone: ['prep', 'clean', 'finish'] });
  assert.ok(r.coins > 0);
  assert.equal(r.pending, false);
  const guestCoins = progress.getProfile().coins;
  assert.ok(guestCoins > 100);
  await assert.rejects(progress.startTreatment('sofia'), /locked/);

  // sandbox pays nothing
  r = await progress.saveTreatmentResult({ customerId: 'maya', sandbox: true, stats });
  assert.equal(r.coins, 0);
  assert.equal(progress.getProfile().coins, guestCoins);

  // 2. sign up: guest save moves into the account (capped by the server)
  const reg = await auth.register('ClientTester', GOOD_PASSWORD);
  assert.equal(reg.recoveryCodes.length, 10);
  p = progress.getProfile();
  assert.equal(p.mode, 'online');
  assert.equal(p.username, 'ClientTester');
  assert.equal(p.coins, guestCoins);
  assert.ok(p.unlockedCustomers.includes('dev'));

  // 3. online treatment: the server measures the time and pays
  await progress.startTreatment('dev');
  srv.advance(60_000);
  r = await progress.saveTreatmentResult({ customerId: 'dev', stats: { completed: 6, total: 6, mistakes: 0, timeMs: 55_000 } });
  assert.equal(r.pending, false);
  assert.ok(r.coins > 0);
  const onlineCoins = progress.getProfile().coins;

  // shop works online
  const items = await progress.getShopItems();
  assert.ok(items.find((i) => i.id === 'deco_candles'));
  await progress.purchase('deco_candles');
  assert.ok(progress.getProfile().owned.includes('deco_candles'));

  // 4. the network drops: play continues and results wait in a queue
  offline = true;
  // a minute passes on the treatment
  await progress.startTreatment('maya');
  skew = 60_000;
  r = await progress.saveTreatmentResult({ customerId: 'maya', stats });
  assert.equal(r.pending, true);
  assert.equal(progress.getMode(), 'offline');
  assert.equal(progress.getProfile().pendingResults, 1);
  await assert.rejects(progress.purchase('deco_art'), /offline/);

  // 5. back online: the queue is sent and the server's numbers replace the local ones
  offline = false;
  const sync = await progress.syncNow();
  skew = 0;
  assert.deepEqual(sync, { saved: 1, rejected: 0 });
  p = progress.getProfile();
  assert.equal(p.mode, 'online');
  assert.equal(p.pendingResults, 0);
  assert.ok(p.coins > onlineCoins - 150);
  assert.ok(Array.isArray((await progress.getLeaderboard('weekly')).entries));

  // 6. a fresh visit (page reload) finds the session via the cookie
  const s = await auth.getSession({ refresh: true });
  assert.equal(s.username, 'ClientTester');

  // 7. log out: back to the guest save on this device
  await auth.logout();
  assert.equal(progress.getMode(), 'guest');
  assert.equal(progress.getProfile().coins, guestCoins);
});

test('lost answers, the daily limit and signing out offline', async (t) => {
  const progress = await import('../../src/services/progress.js');
  const auth = await import('../../src/services/auth.js');
  let skew = 0;
  t.mock.method(Date, 'now', () => srv.now() + skew);
  await auth.register('LostAndFound', GOOD_PASSWORD, { importGuest: false });

  // 1. the server saves a visit but its answer never arrives: it is paid once
  await progress.startTreatment('maya');
  srv.advance(70_000);
  loseAnswer = '/finish';
  let r = await progress.saveTreatmentResult({ customerId: 'maya', stats });
  assert.equal(r.pending, true);
  await progress.syncNow();
  let p = progress.getProfile();
  assert.equal(p.pendingResults, 0);
  assert.equal(p.coins, r.totals.coins); // once, not twice
  assert.equal(p.customers.maya.completed, 1);

  // 2. more offline rounds than the server takes in a day: the rest stay in line
  offline = true;
  for (let i = 0; i < 14; i++) {
    await progress.startTreatment('maya');
    srv.advance(70_000);
    r = await progress.saveTreatmentResult({ customerId: 'maya', stats });
    assert.equal(r.pending, true);
  }
  offline = false;
  assert.deepEqual(await progress.syncNow(), { saved: 12, rejected: 0, waiting: 2 });
  srv.advance(25 * 3600_000);
  assert.deepEqual(await progress.syncNow(), { saved: 2, rejected: 0 });
  p = progress.getProfile();
  assert.equal(p.pendingResults, 0);
  assert.equal(p.customers.maya.completed, 15);

  // 3. a server error isn't a verdict: the result waits
  const broken = globalThis.fetch;
  await progress.startTreatment('maya');
  srv.advance(70_000);
  globalThis.fetch = async () => new Response('{"error":{"code":"server_error"}}', { status: 500, headers: { 'content-type': 'application/json' } });
  r = await progress.saveTreatmentResult({ customerId: 'maya', stats });
  globalThis.fetch = broken;
  assert.equal(r.pending, true);
  assert.deepEqual(await progress.syncNow(), { saved: 1, rejected: 0 });

  // 4. signing out with no connection: signed out here now, on the server at the next visit
  offline = true;
  assert.deepEqual(await auth.logout(), { done: false });
  assert.equal(progress.getMode(), 'guest');
  offline = false;
  assert.equal(await auth.getSession({ refresh: true }), null);
  assert.equal(jar.pp_session, '');
  skew = 0;
});
