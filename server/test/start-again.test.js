// "Start Live.command" must never be stopped by what the last stream left behind (pretend-mac.js is the pretend Mac).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { count, pretendMac } from './pretend-mac.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('a double double-click after a stream that was cut off: still only one window goes on', async (t) => {
  const m = pretendMac(t);
  const gone = spawn('true');
  await new Promise((r) => gone.on('exit', r));
  for (let i = 0; i < 4; i += 1) {
    fs.rmSync(path.join(m.mac, '.asmr-live-open'), { force: true });
    fs.symlinkSync(String(gone.pid), path.join(m.mac, '.asmr-live-open'));
    const both = [m.start(), m.start()];
    await Promise.any(both.map((s) => s.says('Two windows are open')));
    await Promise.any(both.map((s) => s.says('already open in another window', 500)));
    assert.equal(count(m.log(), 'open -na'), 2, `the stream page and the controls, once each\n${m.log()}`);
    for (const { child } of both) process.kill(-child.pid, 'SIGTERM');
    await Promise.all(both.map((s) => s.done));
    fs.rmSync(path.join(m.mac, 'up'), { force: true });
    m.put('log');
  }
});

test('a window that gets the same process number as the last one is not taken for another window', async (t) => {
  const m = pretendMac(t);
  // the number is written first, and the script then runs under that very number
  await m.run('-c', 'ln -s $$ "$HOME/.asmr-live-open"; exec /bin/bash "$PWD/Start Live.command"').says('Two windows are open');
});

test('closing the window leaves nothing behind for the next start', async (t) => {
  const m = pretendMac(t);
  const s = m.start();
  await s.says('Two windows are open');
  await wait(300);
  process.kill(-s.child.pid, 'SIGHUP');
  await s.done;
  assert.throws(() => fs.readlinkSync(path.join(m.mac, '.asmr-live-open')));
});

test('a proxy in the settings of this Mac is not taken for another program on the game\'s address', async (t) => {
  const m = pretendMac(t);
  m.put('proxy');
  await m.start().says('Two windows are open');
});
