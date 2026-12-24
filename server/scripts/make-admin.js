// Sets up the owner's admin login. Run it on the computer that holds the accounts:
//   npm run make-admin        (or double-click "Set Up Admin.command" on a Mac)
// It asks for a username and a password. The password is never shown, logged or kept as text.
import { createInterface } from 'node:readline';
import { loadEnvFile, readConfig } from '../src/config.js';
import { openDatabase } from '../src/db/index.js';
import { createHasher } from '../src/security/password.js';
import { createStore } from '../src/store.js';
import { makeAdmin } from '../src/admin.js';
import { validateUsername, checkPassword } from '../src/shared.js';

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY, historySize: 0 });
const show = rl._writeToOutput?.bind(rl);
let hide = false;
rl._writeToOutput = (text) => {
  if (!hide) show?.(text);
};
const lines = rl[Symbol.asyncIterator]();
async function ask(question, secret = false) {
  process.stdout.write(question);
  hide = secret;
  const { value, done } = await lines.next();
  hide = false;
  if (secret) process.stdout.write('\n');
  if (done) throw new Error('Stopped. Nothing was changed.');
  return value;
}

let db;
try {
  let username;
  let password;
  for (;;) {
    username = (await ask('Choose your admin username: ')).trim();
    const problem = validateUsername(username);
    if (!problem) break;
    console.log(`  ${problem}`);
  }
  console.log('Now choose a password of 10 or more characters. It stays hidden while you type.');
  for (;;) {
    password = await ask('Password: ', true);
    const check = checkPassword(password, username);
    if (!check.ok) console.log(`  ${check.problems[0]}`);
    else if ((await ask('Same password again: ', true)) === password) break;
    else console.log('  Those two were different. Try again.');
  }
  loadEnvFile();
  const config = readConfig();
  db = await openDatabase(config);
  const out = await makeAdmin({ db, hasher: createHasher(config.argon2), store: createStore(db, Date.now) }, username, password);
  console.log(`\nDone. "${out.username}" is now the admin${out.existed ? ', with the new password' : ''}.`);
} catch (e) {
  console.error(`\n${e.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  await db?.close();
}
