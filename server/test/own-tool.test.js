// The player picks the tools: the game never changes the one in hand, also for people whose saved settings say otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../../src/app/settings.js', import.meta.url), 'utf8');
const KEY = /const KEY = '([^']+)'/.exec(source)[1];
let saved = null;
globalThis.localStorage = { getItem: (k) => (k === KEY ? saved : null), setItem() {}, removeItem() {} };
// the settings alone: what they import plays sound and needs a page
const alone = source.replace(/^import .*$/gm, '').replace(/^export function applyAudioSettings[\s\S]*/m, '').replaceAll('createStore(load())', 'load()').replace(/^export const useSettings.*$/m, '');
const load = (value) => {
  saved = value === null ? null : JSON.stringify(value);
  return import(`data:text/javascript,${encodeURIComponent(`${alone}\n// ${Math.random()}`)}`).then((m) => m.settingsStore);
};

test('auto tool is off for new players and for everybody who had the old default, and a choice stays', async () => {
  assert.equal((await load(null)).autoTool, false);
  assert.equal((await load({ autoTool: true })).autoTool, false);
  const old = await load({ version: 2, autoTool: true, master: 0.4 });
  assert.deepEqual([old.autoTool, old.master, old.version], [false, 0.4, 3], 'the other settings stay');
  assert.equal((await load({ version: 3, autoTool: true })).autoTool, true, 'switched on by the player since');
});
