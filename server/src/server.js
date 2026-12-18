const { env, validateStartupEnv } = require('./config/env');

let server;
let poolRef;
let closeSessionStoreRef;

async function startServer() {
  const validation = validateStartupEnv();
  for (const warning of validation.warnings) {
    console.warn(`[Env] Warning: ${warning}`);
  }
  if (!validation.valid) {
    for (const errMsg of validation.errors) {
      console.error(`[Env] Configuration error: ${errMsg}`);
    }
    process.exit(1);
  }

  const app = require('./app');
  const { pool, checkDatabaseConnection } = require('./config/db');
  const { closeSessionStore } = require('./config/session');
  const { validateSmtpConfig, verifySmtpConnection } = require('./config/mailer');
  poolRef = pool;
  closeSessionStoreRef = closeSessionStore;

  const dbStatus = await checkDatabaseConnection();
  if (dbStatus.connected) {
    console.log('[DB] MySQL connection pool verified successfully.');
  } else {
    console.error(
      `[DB] MySQL connection check failed (${dbStatus.errorCode}). Ensure XAMPP MySQL/MariaDB is running on ${env.db.host}:${env.db.port} for database "${env.db.database}".`
    );
  }

  const smtpCheck = validateSmtpConfig(env.smtp);
  if (!smtpCheck.valid) {
    console.warn(
      `[Email] SMTP configuration incomplete (${smtpCheck.errorCode}). Verification emails will not send until SMTP_* env variables are set.`
    );
  } else {
    verifySmtpConnection()
      .then((res) => {
        if (res.ok) {
          console.log('[Email] SMTP transporter verified successfully.');
        } else {
          console.warn(
            `[Email] SMTP connectivity verification failed (${res.errorCode}). Check SMTP_HOST, SMTP_PORT, SMTP_SECURE, and SMTP credentials.`
          );
        }
      })
      .catch(() => {});
  }

  server = app.listen(env.port, () => {
    const bindLocation =
      env.nodeEnv === 'production' ? `port ${env.port}` : `http://localhost:${env.port}`;
    console.log(
      `[Server] Electrofine Express API running on ${bindLocation} (${env.nodeEnv})`
    );
  });
}

async function shutdown(signal) {
  console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
  const closeResources = async () => {
    try {
      if (closeSessionStoreRef) {
        await closeSessionStoreRef();
      }
      if (poolRef) {
        await poolRef.end();
      }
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
