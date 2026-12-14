const { pool } = require('../config/db');

function buildNotificationScope(userId, userRole) {
  const role = String(userRole || '').toLowerCase();
  if (role === 'admin' || role === 'superadmin') {
    return {
      where: '(recipient_user_id = ? OR is_for_admin = 1)',
      params: [userId],
    };
  }
  if (role === 'manager') {
    return {
      where: `(
        recipient_user_id = ?
        OR (is_for_admin = 1 AND related_type IN ('pickup_request', 'public_inquiry'))
      )`,
      params: [userId],
    };
  }
  if (role === 'collector') {
    return {
      where: `(
        recipient_user_id = ?
        OR (
          is_for_admin = 1
          AND related_type = 'pickup_request'
          AND EXISTS (
            SELECT 1 FROM pickup_requests pr
            WHERE pr.request_id = notifications.related_id
              AND pr.assigned_collector_id = ?
          )
        )
      )`,
      params: [userId, userId],
    };
  }
  return {
    where: 'recipient_user_id = ?',
    params: [userId],
  };
}

async function getUserNotifications(userId, { page = 1, perPage = 10, userRole = 'individual' } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.max(5, Math.min(100, Number(perPage) || 10));
  const offset = (safePage - 1) * safePerPage;
  const scope = buildNotificationScope(userId, userRole);

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM notifications WHERE ${scope.where}`,
    scope.params
  );
  const total = Number(countRow.total || 0);

  const [[unreadRow]] = await pool.query(
    `SELECT COUNT(*) AS unread FROM notifications WHERE ${scope.where} AND is_read = 0`,
    scope.params
  );
  const unreadCount = Number(unreadRow.unread || 0);

  const [notifications] = await pool.query(
    `SELECT id, recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
     FROM notifications
     WHERE ${scope.where}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...scope.params, safePerPage, offset]
  );

  return {
    notifications,
    unread_count: unreadCount,
    pagination: {
      total,
      page: safePage,
      per_page: safePerPage,
      total_pages: safePerPage > 0 ? Math.ceil(total / safePerPage) : 0,
    },
  };
}

async function markUserNotificationRead(userId, notificationId, userRole = 'individual') {
  const scope = buildNotificationScope(userId, userRole);
  const [result] = await pool.query(
    `UPDATE notifications
     SET is_read = 1
     WHERE id = ? AND ${scope.where}`,
    [notificationId, ...scope.params]
  );

  if (result.affectedRows === 0) {
    return { found: false };
  }

  return { found: true };
}

async function markAllUserNotificationsRead(userId, userRole = 'individual') {
  const scope = buildNotificationScope(userId, userRole);
  await pool.query(
    `UPDATE notifications
     SET is_read = 1
     WHERE ${scope.where} AND is_read = 0`,
    scope.params
  );
}

module.exports = {
  getUserNotifications,
  markUserNotificationRead,
  markAllUserNotificationsRead,
};
