const mysql = require('mysql2/promise');
const { env, getMissingEnvVars } = require('./env');

const pool = mysql.createPool({
  host: env.db.host || 'localhost',
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  ...(env.db.ssl ? { ssl: { rejectUnauthorized: env.db.sslRejectUnauthorized } } : {}),
});

/**
 * Safely tests MySQL connectivity without exposing credentials or internal host details.
 */
async function checkDatabaseConnection() {
  const missing = getMissingEnvVars();
  if (missing.length > 0) {
    return {
      connected: false,
      errorCode: 'MISSING_ENV_CONFIG',
      missingVars: missing,
    };
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.query('SELECT 1');
    return { connected: true };
  } catch (err) {
    return {
      connected: false,
      errorCode: err.code || 'DB_CONNECTION_ERROR',
    };
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = {
  pool,
  checkDatabaseConnection,
};
