// Picks the database: PostgreSQL when DATABASE_URL is set, otherwise local SQLite.
// Both adapters expose the same async API:
//   get(sql, params) -> row | undefined, all(sql, params) -> rows, run(sql, params) -> { changes }
//   tx(async (t) => ...) runs inside one transaction (t has get/all/run), exec(sql), close()
// SQL uses ? placeholders; the Postgres adapter rewrites them to $1, $2, ...
import fs from 'node:fs';
import path from 'node:path';
import { SERVER_DIR } from '../config.js';

export async function openDatabase(config) {
  const schema = fs.readFileSync(path.join(SERVER_DIR, 'schema.sql'), 'utf8');
  let db;
  if (config.databaseUrl) {
    const { openPostgres } = await import('./postgres.js');
    db = await openPostgres(config.databaseUrl, { ssl: config.databaseSsl });
  } else {
    const { openSqlite } = await import('./sqlite.js');
    db = openSqlite(config.sqlitePath);
  }
  await db.exec(schema);
  return db;
}
