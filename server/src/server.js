const app = require('./app');
const { env, REQUIRED_APP_VARS, getMissingEnvVars } = require('./config/env');
const { pool, checkDatabaseConnection } = require('./config/db');
const { closeSessionStore } = require('./config/session');

let server;

async function startServer() {
  const missingVars = getMissingEnvVars(REQUIRED_APP_VARS);
  if (missingVars.length > 0) {
    console.warn(
      `[Env] Missing required environment variable(s): ${missingVars.join(', ')}`
    );
  }

  const dbStatus = await checkDatabaseConnection();
  if (dbStatus.connected) {
    console.log('[DB] MySQL connection pool verified successfully.');
  } else {
    console.warn(`[DB] MySQL connection check failed (${dbStatus.errorCode}).`);
  }

  server = app.listen(env.port, () => {
    console.log(
      `[Server] Electrofine Express API running on http://localhost:${env.port} (${env.nodeEnv})`
    );
  });
}

async function shutdown(signal) {
  console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
  const closeResources = async () => {
    try {
      await closeSessionStore();
      await pool.end();
      console.log('[DB] Session store and MySQL pool closed.');
    } catch (err) {
      console.error('[DB] Error closing resources:', err.message);
    }
    process.exit(0);
  };

  if (server) {
    server.close(closeResources);
  } else {
    await closeResources();
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer().catch((err) => {
  console.error('[Server] Failed to start:', err.message);
  process.exit(1);
});
