// Starts the Pore Perfect API server.
import { loadEnvFile, readConfig } from './config.js';
import { openDatabase } from './db/index.js';
import { createApp } from './app.js';

loadEnvFile();
const config = readConfig();
const db = await openDatabase(config);
const app = createApp({ config, db });
await app.locals.hasher.warmUp();

const server = app.listen(config.port, config.host, (err) => {
  if (err) {
    console.error(`The account server can't start: ${err.code === 'EADDRINUSE' ? `another program is using port ${config.port}` : err.message}`);
    process.exit(1);
  }
  console.log(`Pore Perfect server on http://${config.host}:${config.port}  (database: ${db.kind}${db.kind === 'sqlite' ? ` at ${config.sqlitePath}` : ''})`);
  if (!config.production) console.log('Development mode: cookies are not marked Secure. Set NODE_ENV=production behind HTTPS.');
});

const shutdown = () => {
  server.close(async () => {
    app.locals.stop();
    await db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
