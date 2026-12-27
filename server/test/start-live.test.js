// "Start Live.command" on a pretend Mac (pretend-mac.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { count, pretendMac, ROOT } from './pretend-mac.js';

test('a double double-click: only one window gets the game ready and opens it', async (t) => {
  const m = pretendMac(t);
  const both = [m.start(), m.start()];
  await Promise.any(both.map((s) => s.says('Two windows are open')));
  const other = both.find((s) => !s.text.includes('Two windows are open'));
  await other.says('Start Live is already open in another window', 2000);
  assert.equal(count(m.log(), 'CLASH'), 0, m.log());
  assert.equal(count(m.log(), 'ci ASMR-Live'), 1);
  assert.equal(count(m.log(), 'open -na'), 2, 'the stream page and the controls, once each');
});

test('a Start Live window that was cut off does not block the next start', async (t) => {
  const m = pretendMac(t);
  const gone = spawn('true');
  await new Promise((r) => gone.on('exit', r));
  fs.symlinkSync(String(gone.pid), path.join(m.mac, '.asmr-live-open'));
  await m.start().says('Two windows are open');
});

test('another program on the game\'s address is named as that, before anything opens', async (t) => {
  // it answers; it takes the call but never answers (curl: 28); it sits on [::1], which Chrome may try first
  for (const [at, code] of [['v4', '0'], ['v4', '28'], ['v6', '0']]) {
    const m = pretendMac(t);
    m.put(at, code);
    await m.start().says('Another program is using the game\'s address', 3000);
    assert.equal(m.log(), '');
  }
  const m = pretendMac(t);
  m.put('v6', '28');
  await m.start().says('Two windows are open');
});

test('last time\'s Chrome closes slowly: the stream page is not handed to it and lost', async (t) => {
  const m = pretendMac(t);
  m.put('chrome-open');
  await m.start().says('Two windows are open');
  assert.equal(count(m.log(), 'LOST'), 0, m.log());
  assert.equal(count(m.log(), 'open -na'), 2);
});

test('Start Live and Set Up Admin never fetch the account server at the same moment', async (t) => {
  const m = pretendMac(t);
  const both = [1, 2].map(() => m.run('-c', '. server/scripts/on-mac.sh; prepare_accounts && echo ready'));
  await Promise.all(both.map((b) => b.says('ready')));
  assert.equal(m.log(), 'ci server\n', 'once, and the second waited for it');
});

test('when the game could not be prepared, the next start fetches its parts again', async (t) => {
  const m = pretendMac(t);
  m.put('build-fails');
  const first = m.start();
  await first.says('could not be prepared');
  first.child.stdin.write('\n');
  await first.done;
  fs.rmSync(path.join(m.mac, 'build-fails'));
  await m.start().says('Two windows are open');
  assert.equal(count(m.log(), 'ci ASMR-Live'), 2, m.log());
});

test('the account server says so when another program has its port', async (t) => {
  const taken = net.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => taken.on('listening', r));
  const m = pretendMac(t);
  const env = `PORT=${taken.address().port} HOST=127.0.0.1 NODE_ENV=development DATABASE_URL= STATIC_DIR= SQLITE_PATH="$MAC/a.db"`;
  const s = m.run('-c', `${env} exec node --disable-warning=ExperimentalWarning "${ROOT}/server/src/index.js"`);
  assert.equal(await s.done, 1);
  assert.match(s.text, /another program is using port/);
  assert.doesNotMatch(s.text, /server on http/);
  taken.close();
});
