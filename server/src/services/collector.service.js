const { pool } = require('../config/db');
const { logActivity } = require('./activityLog.service');
const {
  formatRequestId,
  COMPLETION_PROOF_SELECT_COLUMNS,
  attachCompletionProof,
} = require('../utils/formatters');
const { escapeLikePattern } = require('../utils/validators');

const READY_STATUSES = ['assigned', 'accepted', 'scheduled'];
const ALLOWED_PICKUP_FILTERS = [
  'all',
  'ready',
  'assigned',
  'accepted',
  'scheduled',
  'in_transit',
  'completed',
  'cancelled',
  'rejected',
];
const COMPLETABLE_STATUSES = new Set(['assigned', 'accepted', 'scheduled', 'in_transit']);
const ALLOWED_TRANSITIONS = Object.freeze({
  assigned: 'in_transit',
  accepted: 'in_transit',
  scheduled: 'in_transit',
  in_transit: 'completed',
});

const COLLECTOR_PICKUP_COLUMNS = `
  pr.request_id, pr.name, pr.phone, pr.waste_type, pr.quantity, pr.address, pr.status,
  pr.scheduled_date, pr.completed_date, pr.driver_name, pr.vehicle_number, pr.created_at, pr.updated_at,
  ${COMPLETION_PROOF_SELECT_COLUMNS}
`;

async function getCollectorDashboard(collectorUserId) {
  const [[statsRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total_assigned,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'in_transit' THEN 1 ELSE 0 END), 0) AS in_transit,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
       COALESCE(SUM(CASE WHEN LOWER(status) IN ('assigned', 'accepted', 'scheduled') THEN 1 ELSE 0 END), 0) AS pending_action
     FROM pickup_requests
     WHERE assigned_collector_id = ?`,
    [collectorUserId]
  );

  const [recentPickups] = await pool.query(
    `SELECT ${COLLECTOR_PICKUP_COLUMNS}
     FROM pickup_requests pr
     LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
     WHERE pr.assigned_collector_id = ?
     ORDER BY COALESCE(pr.scheduled_date, pr.created_at) DESC, pr.request_id DESC
     LIMIT 5`,
    [collectorUserId]
  );

  return {
    stats: {
      total_assigned: Number(statsRow.total_assigned || 0),
      in_transit: Number(statsRow.in_transit || 0),
      completed: Number(statsRow.completed || 0),
      pending_action: Number(statsRow.pending_action || 0),
    },
    recent_pickups: recentPickups.map(attachCompletionProof),
  };
}

async function getCollectorPickups(collectorUserId, { status = 'all', search = '' } = {}) {
  const conditions = ['pr.assigned_collector_id = ?'];
  const params = [collectorUserId];

  const normalizedStatus = String(status || 'all').trim().toLowerCase();
  if (normalizedStatus && normalizedStatus !== 'all') {
    if (normalizedStatus === 'ready') {
      conditions.push(`LOWER(pr.status) IN (${READY_STATUSES.map(() => '?').join(', ')})`);
      params.push(...READY_STATUSES);
    } else {
      conditions.push('LOWER(pr.status) = ?');
      params.push(normalizedStatus);
    }
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    conditions.push(
      '(pr.waste_type LIKE ? OR pr.address LIKE ? OR pr.name LIKE ? OR CAST(pr.request_id AS CHAR) LIKE ?)'
    );
    const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  const [pickups] = await pool.query(
    `SELECT ${COLLECTOR_PICKUP_COLUMNS}
     FROM pickup_requests pr
     LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY COALESCE(pr.scheduled_date, pr.created_at) DESC, pr.request_id DESC`,
    params
  );

  const [[countRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total_count,
       COALESCE(SUM(CASE WHEN LOWER(status) IN ('assigned', 'accepted', 'scheduled') THEN 1 ELSE 0 END), 0) AS ready_count,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'in_transit' THEN 1 ELSE 0 END), 0) AS in_transit_count,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'completed' THEN 1 ELSE 0 END), 0) AS completed_count
     FROM pickup_requests
     WHERE assigned_collector_id = ?`,
    [collectorUserId]
  );

  return {
    pickups: pickups.map(attachCompletionProof),
    counts: {
      all: Number(countRow.total_count || 0),
      ready: Number(countRow.ready_count || 0),
      in_transit: Number(countRow.in_transit_count || 0),
      completed: Number(countRow.completed_count || 0),
    },
  };
}

async function updateCollectorPickupStatus(collectorUser, requestId, nextStatus, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;
  const normalizedNext = String(nextStatus || '').trim().toLowerCase();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT request_id, user_id, assigned_collector_id, waste_type, quantity, status, completed_date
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
    const expectedNext = ALLOWED_TRANSITIONS[currentStatus];
    if (!expectedNext || expectedNext !== normalizedNext) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: `Invalid status transition from '${currentStatus}' to '${normalizedNext}'.`,
      };
    }

    const completedExpr = normalizedNext === 'completed' ? 'NOW()' : 'completed_date';
    await connection.query(
      `UPDATE pickup_requests
       SET status = ?,
           completed_date = ${completedExpr},
           updated_at = NOW()
       WHERE request_id = ?`,
      [normalizedNext, requestId]
    );

    if (row.user_id) {
      const formattedRequestId = formatRequestId(requestId);
      const title =
        normalizedNext === 'completed'
          ? `Pickup request ${formattedRequestId} completed`
          : `Pickup request ${formattedRequestId} is now in transit`;
      const message =
        normalizedNext === 'completed'
          ? `Your e-waste pickup for ${row.waste_type || 'e-waste'} (${row.quantity ?? 0} kg) has been completed.`
          : `Your collector is on the way for ${row.waste_type || 'e-waste'} (${row.quantity ?? 0} kg).`;

      await connection.query(
        `INSERT INTO notifications (
           recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
         ) VALUES (?, ?, ?, 'pickup_request', 0, 0, 'pickup_request', ?, NOW())`,
        [row.user_id, title, message, requestId]
      );
    }

    await activityLogger(
      collectorUser,
      'collector_status_update',
      `Updated pickup request #${requestId} status from ${currentStatus} to ${normalizedNext}`,
      ipAddress,
      connection
    );

    const [[updatedRow]] = await connection.query(
      `SELECT ${COLLECTOR_PICKUP_COLUMNS}
       FROM pickup_requests pr
       LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
       WHERE pr.request_id = ?
       LIMIT 1`,
      [requestId]
    );

    await connection.commit();

    return {
      ok: true,
      pickup: attachCompletionProof(updatedRow),
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function completeCollectorPickupWithProof(
  collectorUser,
  requestId,
  proofPayload,
  ipAddress,
  deps = {}
) {
  const { activityLogger = logActivity } = deps;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT request_id, user_id, assigned_collector_id, waste_type, quantity, status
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
    if (!COMPLETABLE_STATUSES.has(currentStatus)) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: `Cannot complete pickup from status '${currentStatus}'.`,
      };
    }

    await connection.query(
      `UPDATE pickup_requests
       SET status = 'completed',
           completed_date = NOW(),
           updated_at = NOW()
       WHERE request_id = ?`,
      [requestId]
    );

    await connection.query(
      `INSERT INTO pickup_completion_proofs (
         request_id, collector_user_id, collected_weight, photo_data_url,
         signature_data_url, gps_lat, gps_lng, gps_accuracy, remarks, captured_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, NOW()))
       ON DUPLICATE KEY UPDATE
         collector_user_id = VALUES(collector_user_id),
         collected_weight = VALUES(collected_weight),
         photo_data_url = VALUES(photo_data_url),
         signature_data_url = VALUES(signature_data_url),
         gps_lat = VALUES(gps_lat),
         gps_lng = VALUES(gps_lng),
         gps_accuracy = VALUES(gps_accuracy),
         remarks = VALUES(remarks),
         captured_at = VALUES(captured_at)`,
      [
        requestId,
        collectorUser.user_id,
        proofPayload.collectedWeight,
        proofPayload.photoDataUrl,
        proofPayload.signatureDataUrl || null,
        proofPayload.gps ? proofPayload.gps.lat : null,
        proofPayload.gps ? proofPayload.gps.lng : null,
        proofPayload.gps && proofPayload.gps.accuracy !== null ? proofPayload.gps.accuracy : null,
        proofPayload.remarks || '',
        proofPayload.capturedAt || null,
      ]
    );

    if (row.user_id) {
      const formattedRequestId = formatRequestId(requestId);
      await connection.query(
        `INSERT INTO notifications (
           recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
         ) VALUES (?, ?, ?, 'pickup_request', 0, 0, 'pickup_request', ?, NOW())`,
        [
          row.user_id,
          `Pickup request ${formattedRequestId} completed`,
          `Your e-waste pickup for ${row.waste_type || 'e-waste'} (${proofPayload.collectedWeight} kg collected) has been completed.`,
          requestId,
        ]
      );
    }

    await activityLogger(
      collectorUser,
      'collector_complete_pickup',
      `Completed pickup request #${requestId} with proof (${proofPayload.collectedWeight} kg collected)`,
      ipAddress,
      connection
    );

    const [[updatedRow]] = await connection.query(
      `SELECT ${COLLECTOR_PICKUP_COLUMNS}
       FROM pickup_requests pr
       LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
       WHERE pr.request_id = ?
       LIMIT 1`,
      [requestId]
    );

    await connection.commit();

    return {
      ok: true,
      pickup: attachCompletionProof(updatedRow),
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  ALLOWED_PICKUP_FILTERS,
  ALLOWED_TRANSITIONS,
  getCollectorDashboard,
  getCollectorPickups,
  updateCollectorPickupStatus,
  completeCollectorPickupWithProof,
};
