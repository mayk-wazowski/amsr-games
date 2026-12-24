// The admin role: only the script on the server's own computer gives it. Nothing a visitor sends does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startTestServer, GOOD_PASSWORD } from './helpers.js';
import { makeAdmin } from '../src/admin.js';
import { createHasher } from '../src/security/password.js';
import { createStore } from '../src/store.js';
import { readConfig, SERVER_DIR } from '../src/config.js';

const OWNER_PASSWORD = 'Test-Owner-77!';
let srv;
let tools;
test.beforeEach(async () => {
  srv = await startTestServer();
  tools = { db: srv.db, hasher: createHasher(readConfig({}).argon2), store: createStore(srv.db, srv.now), clock: srv.now };
});
test.afterEach(() => srv.stop());

const visitor = async (username, extra = {}) => {
  const c = srv.client();
  await c.init();
  const r = await c.post('/api/auth/register', { username, password: GOOD_PASSWORD, ...extra });
  assert.equal(r.status, 201);
  return { c, r };
};
const adminNow = async (c) => (await c.get('/api/session')).body.user?.admin;
const admins = async () => (await srv.db.all('SELECT user_id FROM admins')).length;

test('a visitor cannot sign up as admin, whatever they send', async () => {
  const { c, r } = await visitor('sneaky', {
    admin: true, isAdmin: true, role: 'admin', user: { admin: true }, admins: ['sneaky'],
    guestState: { admin: true, role: 'admin', coins: 50 },
  });
  assert.equal(r.body.user.admin, false);
  assert.equal(await adminNow(c), false);
  assert.equal(await admins(), 0);
  const c2 = srv.client();
  await c2.init();
  assert.equal((await c2.post('/api/auth/register', { username: 'admin', password: GOOD_PASSWORD })).status, 400);
});

test('a signed-in visitor cannot give themselves the role', async () => {
  await makeAdmin(tools, 'owner_one', OWNER_PASSWORD);
  const { c, r } = await visitor('visitor1');
  for (const p of ['/api/admin', '/api/admins', '/api/auth/admin', '/api/make-admin', '/api/auth/make-admin']) {
    for (const m of ['GET', 'POST', 'PUT', 'DELETE']) {
      assert.equal((await c.req(m, p, m === 'GET' ? undefined : { username: 'visitor1', admin: true })).status, 404, `${m} ${p}`);
    }
  }
  // every account route, with the role slipped in
  await c.put('/api/settings', { admin: true, settings: { admin: true, role: 'admin' } });
  await c.post('/api/auth/password', { password: GOOD_PASSWORD, newPassword: 'Another-Good-1!', admin: true });
  assert.equal(await adminNow(c), false);
  const again = await c.post('/api/auth/login', { username: 'visitor1', password: 'Another-Good-1!', admin: true });
  assert.equal(again.body.user.admin, false);
  const back = await c.post('/api/auth/recover', { username: 'visitor1', code: r.body.recoveryCodes[0], newPassword: GOOD_PASSWORD, admin: true });
  assert.equal(back.body.user.admin, false);
  // made-up cookies
  c.cookies.admin = 'true';
  c.cookies.role = 'admin';
  assert.equal(await adminNow(c), false);
  c.cookies.pp_session = 'x'.repeat(43);
  assert.equal((await c.get('/api/session')).body.user, null);
  assert.equal(await admins(), 1);
});

test('the owner signs in as admin and stays signed in, with nothing secret in the answers', async () => {
  await makeAdmin(tools, 'Owner_One', OWNER_PASSWORD);
  const c = srv.client();
  await c.init();
  const wrong = await c.post('/api/auth/login', { username: 'owner_one', password: GOOD_PASSWORD });
  assert.equal(wrong.status, 401);
  assert.ok(!JSON.stringify(wrong.body).includes('admin'));
  const r = await c.post('/api/auth/login', { username: 'owner_one', password: OWNER_PASSWORD });
  assert.equal(r.body.user.admin, true);
  assert.ok(!JSON.stringify(r.body).includes('argon2'));
  // used every few weeks, the login goes on (30 days, renewed while used)
  for (let i = 0; i < 4; i++) {
    srv.advance(25 * 86400_000);
    assert.equal(await adminNow(c), true);
  }
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/session')).body.user, null);
});

test('making an existing name admin locks out whoever had it, and there is one admin', async () => {
  const { c, r } = await visitor('squatter');
  await makeAdmin(tools, 'first_owner', OWNER_PASSWORD);
  const out = await makeAdmin(tools, 'squatter', OWNER_PASSWORD);
  assert.equal(out.existed, true);
  assert.equal((await c.get('/api/session')).body.user, null, 'signed out');
  assert.equal((await c.post('/api/auth/login', { username: 'squatter', password: GOOD_PASSWORD })).status, 401);
  assert.equal((await c.post('/api/auth/recover', { username: 'squatter', code: r.body.recoveryCodes[0], newPassword: GOOD_PASSWORD })).status, 401);
  assert.equal(await admins(), 1);
  const old = srv.client();
  await old.init();
  assert.equal((await old.post('/api/auth/login', { username: 'first_owner', password: OWNER_PASSWORD })).body.user.admin, false);
  await assert.rejects(makeAdmin(tools, 'ok_name', 'short'), /at least 10/);
  await assert.rejects(makeAdmin(tools, 'root', OWNER_PASSWORD), /reserved/);
});

test('the setup script asks again until the answers are right, and never prints the password', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-admin-'));
  const env = { ...process.env, SQLITE_PATH: path.join(dir, 'a.db'), DATABASE_URL: '' };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/make-admin.js'], { cwd: SERVER_DIR, env });
  let said = '';
  child.stdout.on('data', (d) => (said += d));
  child.stderr.on('data', (d) => (said += d));
  child.stdin.end(['ad', 'mac_owner', 'short', OWNER_PASSWORD, 'different', OWNER_PASSWORD, OWNER_PASSWORD, ''].join('\n'));
  const code = await new Promise((done) => child.on('close', done));
  assert.equal(code, 0, said);
  assert.match(said, /"mac_owner" is now the admin/);
  assert.ok(!said.includes(OWNER_PASSWORD));
  fs.rmSync(dir, { recursive: true, force: true });
});
