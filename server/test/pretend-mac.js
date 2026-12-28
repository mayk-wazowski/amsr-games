// A pretend Mac for "Start Live.command": stand-ins for npm, Chrome, curl and the game's server, in a folder of its own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// what each stand-in does; $MAC is the pretend Mac's own folder, $MAC/log what happened in order
const TOOLS = {
  // two of these in one folder at once is what breaks a real npm ci
  npm: `if [ "$1" = ci ]; then
  mkdir "$PWD/.busy" 2>/dev/null || echo "CLASH $(basename "$PWD")" >> "$MAC/log"
  echo "ci $(basename "$PWD")" >> "$MAC/log"; sleep 1; mkdir -p node_modules/vite/bin; cp "$MAC/vite.js" node_modules/vite/bin/; rmdir "$PWD/.busy"
else echo build >> "$MAC/log"; [ -e "$MAC/build-fails" ] && exit 1; mkdir -p dist-new; echo game > dist-new/index.html; fi`,
  curl: `[ -e "$MAC/proxy" ] && case "$*" in *--noproxy*) ;; *) echo '<h1>the proxy</h1>'; exit 0 ;; esac
case "$*" in *::1*) at=v6 ;; *) at=v4 ;; esac
[ $at = v4 ] && [ -e "$MAC/up" ] && { echo '{"relay":true}'; exit 0; }
[ -e "$MAC/$at" ] || exit 7
[ "$(cat "$MAC/$at")" = 0 ] && echo '<h1>another project</h1>'; exit "$(cat "$MAC/$at")"`,
  open: 'if [ -e "$MAC/chrome-closing" ]; then echo "LOST $*" >> "$MAC/log"; else echo "open $*" >> "$MAC/log"; fi',
  pkill: '[ -e "$MAC/chrome-open" ] || exit 1; mv "$MAC/chrome-open" "$MAC/chrome-closing"; (sleep 5; rm "$MAC/chrome-closing") >/dev/null 2>&1 & exit 0',
  pgrep: '[ -e "$MAC/chrome-closing" ]',
  caffeinate: 'exit 0',
};
const VITE = `import fs from 'node:fs'; const up = process.env.MAC + '/up'; fs.writeFileSync(up, '');
process.on('SIGTERM', () => { fs.rmSync(up, { force: true }); process.exit(0); }); setInterval(() => {}, 1000);`;

export function pretendMac(t) {
  const mac = fs.mkdtempSync(path.join(os.tmpdir(), 'pretend mac '));
  const game = path.join(mac, 'ASMR-Live');
  for (const d of ['bin', 'Chrome.app', 'ASMR-Live/src', 'ASMR-Live/public', 'ASMR-Live/server/live', 'ASMR-Live/server/scripts', 'ASMR-Live/server/src']) fs.mkdirSync(path.join(mac, d), { recursive: true });
  for (const [name, body] of Object.entries(TOOLS)) fs.writeFileSync(path.join(mac, 'bin', name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(mac, 'vite.js'), VITE);
  fs.writeFileSync(path.join(mac, 'log'), '');
  for (const f of ['index.html', 'vite.config.js', 'package-lock.json', 'server/package-lock.json']) fs.writeFileSync(path.join(game, f), '{}');
  fs.writeFileSync(path.join(game, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(game, 'server/src/index.js'), 'setInterval(() => {}, 1000);');
  fs.copyFileSync(path.join(ROOT, 'server/scripts/on-mac.sh'), path.join(game, 'server/scripts/on-mac.sh'));
  const script = fs.readFileSync(path.join(ROOT, 'Start Live.command'), 'utf8').replace('/Applications/Google Chrome.app', path.join(mac, 'Chrome.app'));
  fs.writeFileSync(path.join(game, 'Start Live.command'), script, { mode: 0o755 });
  const running = [];
  const run = (...args) => {
    const env = { ...process.env, MAC: mac, HOME: mac, NVM_DIR: '', PATH: `${mac}/bin:${process.env.PATH}` };
    const child = spawn('/bin/bash', args, { cwd: game, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const me = { child, text: '', done: new Promise((r) => child.on('exit', r)) };
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (me.text += d));
    me.says = async (what, ms = 20000) => {
      for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (me.text.includes(what)) return;
      assert.fail(`never said "${what}", but:\n${me.text}\n${log()}`);
    };
    running.push(me);
    return me;
  };
  const log = () => fs.readFileSync(path.join(mac, 'log'), 'utf8');
  t.after(async () => {
    for (const { child } of running) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        /* it has ended */
      }
    }
    await Promise.all(running.map((r) => r.done));
    fs.rmSync(mac, { recursive: true, force: true, maxRetries: 5 });
  });
  return { mac, log, run, start: () => run(path.join(game, 'Start Live.command')), put: (name, text = '') => fs.writeFileSync(path.join(mac, name), text) };
}

export const count = (text, what) => text.split(what).length - 1;
