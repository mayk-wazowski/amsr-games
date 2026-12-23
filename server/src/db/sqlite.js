// Local development database: Node's built-in SQLite (Node 22.13+), no native installs.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openSqlite(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

  const cache = new Map();
  const prep = (sql) => {
    let st = cache.get(sql);
    if (!st) {
      st = raw.prepare(sql);
      cache.set(sql, st);
    }
    return st;
  };
  const norm = (params = []) => params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
  const direct = {
    get: async (sql, params) => prep(sql).get(...norm(params)),
    all: async (sql, params) => prep(sql).all(...norm(params)),
    run: async (sql, params) => {
      const r = prep(sql).run(...norm(params));
      return { changes: Number(r.changes) };
    },
  };

  // SQLite has one connection, so every call goes through one queue. That keeps a
  // transaction from mixing with another request's statements.
  let queue = Promise.resolve();
  const enqueue = (fn) => {
    const p = queue.then(fn, fn);
    queue = p.catch(() => {});
    return p;
  };

  return {
    kind: 'sqlite',
    get: (sql, params) => enqueue(() => direct.get(sql, params)),
    all: (sql, params) => enqueue(() => direct.all(sql, params)),
    run: (sql, params) => enqueue(() => direct.run(sql, params)),
    exec: (sql) => enqueue(() => raw.exec(sql)),
    tx: (fn) =>
      enqueue(async () => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          const out = await fn(direct);
          raw.exec('COMMIT');
          return out;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      }),
    close: () => enqueue(() => raw.close()),
  };
}
