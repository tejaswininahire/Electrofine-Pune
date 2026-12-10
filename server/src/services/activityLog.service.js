const { pool } = require('../config/db');

async function logActivity(user, activityType, description, ipAddress, executor = pool) {
  const fullName =
    `${user.first_name || ''} ${user.last_name || ''}`.trim().slice(0, 100) || 'User';
  await executor.query(
    `INSERT INTO activity_logs (user_id, username, user_role, activity_type, description, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`,
    [user.user_id, fullName, user.user_type, activityType, description, ipAddress || null]
  );
}

module.exports = {
  logActivity,
};
