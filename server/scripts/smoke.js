// Smoke test against a running server: node scripts/smoke.js [http://127.0.0.1:8787]
// Registers a throwaway player, plays one treatment (waits ~6 s so it counts),
// buys nothing, and checks the main safety rules. Exits 1 on any failure.
const base = process.argv[2] || process.env.SMOKE_URL || 'http://127.0.0.1:8787';
const jar = {};
async function call(method, path, body) {
  const headers = { 'content-type': 'application/json', origin: base };
  if (jar.pp_csrf) headers['x-csrf-token'] = jar.pp_csrf;
  const cookie = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
  if (cookie) headers.cookie = cookie;
  const res = await fetch(base + '/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    jar[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
  }
  return { status: res.status, body: await res.json().catch(() => null) };
}
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) process.exitCode = 1;
};

const name = `smoke_${Date.now().toString(36)}`.slice(0, 20);
const pw = 'Smoke-Test-Pass-42!';
check((await call('GET', '/health')).body?.ok === true, 'server answers /api/health');
await call('GET', '/session');
check(Boolean(jar.pp_csrf), 'CSRF cookie issued');
const noCsrf = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
check(noCsrf.status === 403, 'POST without CSRF token is refused');
const reg = await call('POST', '/auth/register', { username: name, password: pw });
check(reg.status === 201 && reg.body.recoveryCodes?.length === 10, `register ${name} (10 recovery codes)`);
const start = await call('POST', '/treatments/start', { customerId: 'maya' });
check(start.status === 201, 'treatment started on the server');
const early = await call('POST', `/treatments/${start.body.treatmentId}/finish`, { completed: 4, total: 4, mistakes: 0, timeMs: 1000 });
check(early.status === 422, 'an instant finish is refused');
console.log('      waiting 6 seconds like a real treatment...');
await new Promise((r) => setTimeout(r, 6000));
const fin = await call('POST', `/treatments/${start.body.treatmentId}/finish`, { completed: 4, total: 4, mistakes: 0, timeMs: 6000, coins: 1e9, stagesDone: ['prep', 'clean', 'finish'] });
check(fin.status === 200 && fin.body.result.coins < 1000, `treatment paid by server rules (${fin.body?.result?.coins} coins, ${fin.body?.result?.stars} stars)`);
check((await call('POST', `/treatments/${start.body.treatmentId}/finish`, {})).status === 409, 'the same treatment cannot be paid twice');
await call('POST', '/auth/logout');
check((await call('GET', '/profile')).status === 401, 'logged out');
const bad = await call('POST', '/auth/login', { username: name, password: 'Wrong-Password-1' });
const ghost = await call('POST', '/auth/login', { username: 'no_such_player_x', password: 'Wrong-Password-1' });
check(bad.status === 401 && JSON.stringify(bad.body) === JSON.stringify(ghost.body), 'wrong password and unknown user look the same');
const ok = await call('POST', '/auth/login', { username: name, password: pw });
check(ok.status === 200 && ok.body.profile.coins === fin.body.profile.coins, 'progress survives logging out and back in');
await call('POST', '/auth/delete-account', { password: pw });
console.log(process.exitCode ? '\nSmoke test FAILED' : '\nSmoke test passed (throwaway account deleted).');
