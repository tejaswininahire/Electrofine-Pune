const { pool } = require('../config/db');
const { toSafeUser } = require('../middleware/auth.middleware');
const { logActivity } = require('./activityLog.service');

async function updateUserProfile(user, { first_name, last_name, phone }, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    await connection.query(
      `UPDATE users
       SET first_name = ?,
           last_name = ?,
           phone = ?,
           updated_at = NOW()
       WHERE user_id = ?`,
      [first_name, last_name, phone, user.user_id]
    );

    const updatedUserPayload = {
      ...user,
      first_name,
      last_name,
      phone,
    };

    await activityLogger(
      updatedUserPayload,
      'profile_update',
      'User updated their profile',
      ipAddress,
      connection
    );

    const [rows] = await connection.query(
      `SELECT user_id, first_name, last_name, email, phone, user_type, status, is_verified, phone_verified, last_login, created_at
       FROM users
       WHERE user_id = ?
       LIMIT 1`,
      [user.user_id]
    );

    await connection.commit();
    return toSafeUser(rows[0]);
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  updateUserProfile,
};
