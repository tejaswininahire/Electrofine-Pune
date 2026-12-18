const { pool } = require('../config/db');
const { logActivity } = require('./activityLog.service');
const { formatRequestId } = require('../utils/formatters');
const { escapeLikePattern } = require('../utils/validators');

const IN_PROGRESS_STATUSES = ['assigned', 'accepted', 'scheduled', 'in_transit'];

async function createPickupRequest(user, input, ipAddress, deps = {}) {
  const { activityLogger = logActivity, beforeCommitHook = null } = deps;

  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'User';
  const contactName = fullName.slice(0, 100);
  const contactEmail = String(user.email || '').slice(0, 100);
  const contactWaste = input.waste_type.slice(0, 100);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [contactRes] = await connection.query(
      `INSERT INTO contact_requests (name, email, type_of_waste, quantity, address, phone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [contactName, contactEmail, contactWaste, input.quantity, input.address, input.phone]
    );
    const contactId = contactRes.insertId;

    const [pickupRes] = await connection.query(
      `INSERT INTO pickup_requests (
         user_id, contact_id, name, email, phone, waste_type, quantity, address, status, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', NOW())`,
      [
        user.user_id,
        contactId,
        fullName,
        user.email,
        input.phone,
        input.waste_type,
        input.quantity,
        input.address,
      ]
    );
    const requestId = pickupRes.insertId;

    // Admin/staff notification
    await connection.query(
      `INSERT INTO notifications (
         recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
       ) VALUES (NULL, ?, ?, 'pickup_request', 0, 1, 'pickup_request', ?, NOW())`,
      [
        `New pickup request (${formatRequestId(requestId)})`,
        `${fullName} requested pickup for ${input.waste_type} - ${input.quantity} kg. Address: ${input.address}`,
        requestId,
      ]
    );

    // Customer notification
    await connection.query(
      `INSERT INTO notifications (
         recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
       ) VALUES (?, ?, ?, 'pickup_request', 0, 0, 'pickup_request', ?, NOW())`,
      [
        user.user_id,
        `Your pickup request (${formatRequestId(requestId)}) received`,
        `We received your request for ${input.waste_type} (${input.quantity} kg). We'll notify you when it's scheduled.`,
        requestId,
      ]
    );

    if (typeof beforeCommitHook === 'function') {
      await beforeCommitHook(connection);
    }

    await activityLogger(
      user,
      'contact_request',
      `Submitted pickup request #${requestId}`,
      ipAddress,
      connection
    );

    await connection.commit();

    return {
      request_id: requestId,
      contact_id: contactId,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function getUserPickupRequests(userId, { status = 'all', search = '' } = {}) {
  const conditions = ['user_id = ?'];
  const params = [userId];

  const normalizedStatus = String(status || 'all').trim().toLowerCase();
  if (normalizedStatus && normalizedStatus !== 'all') {
    if (normalizedStatus === 'assigned' || normalizedStatus === 'in_progress') {
      conditions.push(`LOWER(status) IN (${IN_PROGRESS_STATUSES.map(() => '?').join(', ')})`);
      params.push(...IN_PROGRESS_STATUSES);
    } else {
      conditions.push('LOWER(status) = ?');
      params.push(normalizedStatus);
    }
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    conditions.push('(waste_type LIKE ? OR CAST(request_id AS CHAR) LIKE ?)');
    const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
    params.push(pattern, pattern);
  }

  const [requests] = await pool.query(
    `SELECT request_id, name, email, phone, waste_type, quantity, address, status,
            scheduled_date, completed_date, assigned_to, driver_name, vehicle_number,
            admin_notes, created_at, updated_at
     FROM pickup_requests
     WHERE ${conditions.join(' AND ')}
     ORDER BY created_at DESC, request_id DESC`,
    params
  );

  const [[countRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total_count,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count,
       COALESCE(SUM(CASE WHEN LOWER(status) IN ('assigned', 'accepted', 'scheduled', 'in_transit') THEN 1 ELSE 0 END), 0) AS assigned_count,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'completed' THEN 1 ELSE 0 END), 0) AS completed_count
     FROM pickup_requests
     WHERE user_id = ?`,
    [userId]
  );

  return {
    requests,
    counts: {
      all: Number(countRow.total_count || 0),
      pending: Number(countRow.pending_count || 0),
      assigned: Number(countRow.assigned_count || 0),
      completed: Number(countRow.completed_count || 0),
    },
  };
}

module.exports = {
  createPickupRequest,
  getUserPickupRequests,
};
