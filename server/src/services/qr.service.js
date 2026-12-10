const { pool } = require('../config/db');
const { generateRandomToken, sha256Hex } = require('../utils/crypto');
const { logActivity } = require('./activityLog.service');

const CLOSED_STATUSES = new Set(['completed', 'rejected', 'cancelled']);
const HEX_64_REGEX = /^[a-f0-9]{64}$/i;

async function generateCollectorPickupQr(collectorUser, requestId, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT request_id, assigned_collector_id, status
       FROM pickup_requests
       WHERE request_id = ?
       FOR UPDATE`,
      [requestId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { ok: false, statusCode: 404, message: 'Pickup request not found.' };
    }

    const row = rows[0];
    if (
      row.assigned_collector_id === null ||
      Number(row.assigned_collector_id) !== Number(collectorUser.user_id)
    ) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 403,
        message: 'Access denied. This pickup is not assigned to you.',
      };
    }

    const currentStatus = String(row.status || '').trim().toLowerCase();
    if (CLOSED_STATUSES.has(currentStatus)) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: `Cannot generate QR code for a ${currentStatus} pickup.`,
      };
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = sha256Hex(rawToken);

    await connection.query(
      `UPDATE pickup_requests
       SET qr_token_hash = ?,
           qr_token_expires = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR),
           updated_at = NOW()
       WHERE request_id = ?`,
      [tokenHash, requestId]
    );

    const [[updated]] = await connection.query(
      `SELECT DATE_FORMAT(qr_token_expires, '%Y-%m-%dT%H:%i:%sZ') AS expires_at
       FROM pickup_requests
       WHERE request_id = ?
       LIMIT 1`,
      [requestId]
    );

    await activityLogger(
      collectorUser,
      'collector_qr_generate',
      `Generated 24h QR token for pickup request #${requestId}`,
      ipAddress,
      connection
    );

    await connection.commit();

    return {
      ok: true,
      request_id: requestId,
      token: rawToken,
      expires_at: updated?.expires_at || null,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function revokeCollectorPickupQr(collectorUser, requestId, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT request_id, assigned_collector_id
       FROM pickup_requests
       WHERE request_id = ?
       FOR UPDATE`,
      [requestId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { ok: false, statusCode: 404, message: 'Pickup request not found.' };
    }

    const row = rows[0];
    if (
      row.assigned_collector_id === null ||
      Number(row.assigned_collector_id) !== Number(collectorUser.user_id)
    ) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 403,
        message: 'Access denied. This pickup is not assigned to you.',
      };
    }

    await connection.query(
      `UPDATE pickup_requests
       SET qr_token_hash = NULL,
           qr_token_expires = NULL,
           updated_at = NOW()
       WHERE request_id = ?`,
      [requestId]
    );

    await activityLogger(
      collectorUser,
      'collector_qr_revoke',
      `Revoked QR token for pickup request #${requestId}`,
      ipAddress,
      connection
    );

    await connection.commit();
    return { ok: true, request_id: requestId };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function verifyCollectorQrToken(collectorUser, rawToken) {
  const trimmed = typeof rawToken === 'string' ? rawToken.trim().toLowerCase() : '';
  if (!trimmed || !HEX_64_REGEX.test(trimmed)) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Invalid QR token format.',
    };
  }

  const tokenHash = sha256Hex(trimmed);
  const [rows] = await pool.query(
    `SELECT request_id,
            assigned_collector_id,
            waste_type,
            quantity,
            status,
            scheduled_date,
            driver_name,
            vehicle_number,
            DATE_FORMAT(qr_token_expires, '%Y-%m-%dT%H:%i:%sZ') AS qr_expires_at,
            (qr_token_expires IS NOT NULL AND qr_token_expires > UTC_TIMESTAMP()) AS is_not_expired
     FROM pickup_requests
     WHERE qr_token_hash = ?
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0) {
    return {
      ok: false,
      statusCode: 404,
      message: 'Invalid or revoked QR token.',
    };
  }

  const row = rows[0];
  if (
    row.assigned_collector_id === null ||
    Number(row.assigned_collector_id) !== Number(collectorUser.user_id)
  ) {
    return {
      ok: false,
      statusCode: 403,
      message: 'Access denied. This pickup is not assigned to you.',
    };
  }

  if (Number(row.is_not_expired) !== 1) {
    return {
      ok: false,
      statusCode: 410,
      message: 'QR token has expired. Please generate a new QR code.',
    };
  }

  return {
    ok: true,
    pickup: {
      request_id: Number(row.request_id),
      waste_type: row.waste_type,
      quantity: row.quantity !== null ? Number(row.quantity) : null,
      status: row.status,
      scheduled_date: row.scheduled_date,
      driver_name: row.driver_name,
      vehicle_number: row.vehicle_number,
      qr_expires_at: row.qr_expires_at,
    },
  };
}

module.exports = {
  generateCollectorPickupQr,
  revokeCollectorPickupQr,
  verifyCollectorQrToken,
};
