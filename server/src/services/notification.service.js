const { pool } = require('../config/db');

function buildNotificationScope(userId, userRole, alias = 'n') {
  const role = String(userRole || '').toLowerCase();
  if (role === 'admin' || role === 'superadmin') {
    return {
      where: `(${alias}.recipient_user_id = ? OR ${alias}.is_for_admin = 1)`,
      params: [userId],
    };
  }
  if (role === 'manager') {
    return {
      where: `(
        ${alias}.recipient_user_id = ?
        OR (${alias}.is_for_admin = 1 AND ${alias}.related_type IN ('pickup_request', 'public_inquiry'))
      )`,
      params: [userId],
    };
  }
  if (role === 'collector') {
    return {
      where: `(
        ${alias}.recipient_user_id = ?
        OR (
          ${alias}.is_for_admin = 1
          AND ${alias}.related_type = 'pickup_request'
          AND EXISTS (
            SELECT 1 FROM pickup_requests pr
            WHERE pr.request_id = ${alias}.related_id
              AND pr.assigned_collector_id = ?
          )
        )
      )`,
      params: [userId, userId],
    };
  }
  return {
    where: `${alias}.recipient_user_id = ?`,
    params: [userId],
  };
}

async function getUserNotifications(userId, { page = 1, perPage = 10, userRole = 'individual' } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.max(5, Math.min(100, Number(perPage) || 10));
  const offset = (safePage - 1) * safePerPage;
  const scope = buildNotificationScope(userId, userRole, 'n');

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM notifications n WHERE ${scope.where}`,
    scope.params
  );
  const total = Number(countRow.total || 0);

  const [[unreadRow]] = await pool.query(
    `SELECT COUNT(*) AS unread
     FROM notifications n
     LEFT JOIN notification_reads nr
       ON nr.notification_id = n.id AND nr.user_id = ?
     WHERE ${scope.where}
       AND (
         (n.recipient_user_id IS NOT NULL AND n.is_read = 0)
         OR (n.recipient_user_id IS NULL AND n.is_read = 0 AND nr.id IS NULL)
       )`,
    [userId, ...scope.params]
  );
  const unreadCount = Number(unreadRow.unread || 0);

  const [notifications] = await pool.query(
    `SELECT n.id,
            n.recipient_user_id,
            n.title,
            n.message,
            n.type,
            CASE
              WHEN n.recipient_user_id IS NOT NULL THEN n.is_read
              WHEN nr.id IS NOT NULL OR n.is_read = 1 THEN 1
              ELSE 0
            END AS is_read,
            n.is_for_admin,
            n.related_type,
            n.related_id,
            n.created_at
     FROM notifications n
     LEFT JOIN notification_reads nr
       ON nr.notification_id = n.id AND nr.user_id = ?
     WHERE ${scope.where}
     ORDER BY n.created_at DESC, n.id DESC
     LIMIT ? OFFSET ?`,
    [userId, ...scope.params, safePerPage, offset]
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
  const scope = buildNotificationScope(userId, userRole, 'n');
  const [rows] = await pool.query(
    `SELECT n.id, n.recipient_user_id
     FROM notifications n
     WHERE n.id = ? AND ${scope.where}
     LIMIT 1`,
    [notificationId, ...scope.params]
  );

  if (rows.length === 0) {
    return { found: false };
  }

  if (rows[0].recipient_user_id !== null) {
    await pool.query(
      `UPDATE notifications
       SET is_read = 1
       WHERE id = ? AND recipient_user_id = ?`,
      [notificationId, userId]
    );
  } else {
    await pool.query(
      `INSERT IGNORE INTO notification_reads (notification_id, user_id, read_at)
       VALUES (?, ?, NOW())`,
      [notificationId, userId]
    );
  }

  return { found: true };
}

async function markAllUserNotificationsRead(userId, userRole = 'individual') {
  await pool.query(
    `UPDATE notifications
     SET is_read = 1
     WHERE recipient_user_id = ? AND is_read = 0`,
    [userId]
  );

  const role = String(userRole || '').toLowerCase();
  if (role === 'admin' || role === 'superadmin' || role === 'manager' || role === 'collector') {
    const scope = buildNotificationScope(userId, userRole, 'n');
    await pool.query(
      `INSERT IGNORE INTO notification_reads (notification_id, user_id, read_at)
       SELECT n.id, ?, NOW()
       FROM notifications n
       WHERE n.recipient_user_id IS NULL
         AND n.is_for_admin = 1
         AND n.is_read = 0
         AND ${scope.where}`,
      [userId, ...scope.params]
    );
  }
}

module.exports = {
  getUserNotifications,
  markUserNotificationRead,
  markAllUserNotificationsRead,
};
