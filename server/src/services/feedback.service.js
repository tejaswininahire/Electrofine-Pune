const { pool } = require('../config/db');
const { logActivity } = require('./activityLog.service');

async function submitFeedback(user, { rating, comments }, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;
  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim().slice(0, 150) || 'Registered User';

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [insertRes] = await connection.query(
      `INSERT INTO feedback (user_id, name, email, rating, comments, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [user.user_id, fullName, user.email, rating, comments]
    );

    await activityLogger(
      user,
      'feedback',
      'Submitted feedback',
      ipAddress,
      connection
    );

    await connection.commit();
    return { feedback_id: insertRes.insertId };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  submitFeedback,
};
