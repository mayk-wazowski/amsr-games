// Production database: PostgreSQL through the `pg` package (npm install pg).
const toPg = (sql) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

export async function openPostgres(url, { ssl = false } = {}) {
  let pg;
  try {
    pg = (await import('pg')).default;
  } catch {
    throw new Error('DATABASE_URL is set but the "pg" package is missing. Run: npm install pg');
  }
  // BIGINT columns come back as strings by default; our values fit safely in JS numbers.
  pg.types.setTypeParser(20, (v) => Number(v));
  const pool = new pg.Pool({ connectionString: url, ssl: ssl ? { rejectUnauthorized: true } : undefined, max: 10 });
  const wrap = (client) => ({
    get: async (sql, params = []) => (await client.query(toPg(sql), params)).rows[0],
    all: async (sql, params = []) => (await client.query(toPg(sql), params)).rows,
    run: async (sql, params = []) => ({ changes: (await client.query(toPg(sql), params)).rowCount }),
  });
  const base = wrap(pool);
  return {
    kind: 'postgres',
    ...base,
    exec: async (sql) => {
      await pool.query(sql);
    },
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
