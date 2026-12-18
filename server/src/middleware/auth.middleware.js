const { pool } = require('../config/db');
const { destroySession } = require('../config/session');

function hasLoginVerification(user) {
  if (!user) return false;
  if (user.user_type === 'individual') {
    return Number(user.is_verified) === 1 || Number(user.phone_verified) === 1;
  }
  return Number(user.is_verified) === 1;
}

function toSafeUser(row) {
  return {
    user_id: row.user_id,
    first_name: row.first_name,
    last_name: row.last_name,
    email: row.email,
    phone: row.phone,
    user_type: row.user_type,
    status: row.status,
    is_verified: Boolean(row.is_verified),
    phone_verified: Boolean(row.phone_verified),
    last_login: row.last_login || null,
    created_at: row.created_at || null,
  };
}

/**
 * Verifies an active session and loads current user & role from MySQL.
 * Never trusts roles supplied by the client.
 */
async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;
    const sessionAuthVersion = req.session?.authVersion;
    if (!userId) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Please login.',
      });
    }

    const [rows] = await pool.query(
      `SELECT user_id, first_name, last_name, email, phone, user_type, status, auth_version, is_verified, phone_verified, last_login, created_at
       FROM users
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );

    if (rows.length === 0) {
      await destroySession(req, res);
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Please login.',
      });
    }

    const user = rows[0];
    if (
      sessionAuthVersion === undefined ||
      sessionAuthVersion === null ||
      Number(sessionAuthVersion) !== Number(user.auth_version)
    ) {
      await destroySession(req, res);
      return res.status(401).json({
        status: 'error',
        message: 'Session expired. Please login again.',
      });
    }
    if (user.status !== 'active' || !hasLoginVerification(user)) {
      await destroySession(req, res);
      return res.status(403).json({
        status: 'error',
        message: 'Account is inactive or not verified.',
      });
    }

    req.user = toSafeUser(user);
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  toSafeUser,
  hasLoginVerification,
  requireAuth,
};
