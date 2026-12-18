const { pool } = require('../config/db');
const { logActivity } = require('./activityLog.service');
const { sendPickupScheduleEmail } = require('./email.service');
const {
  formatRequestId,
  formatInquiryId,
  formatNotificationStatus,
  formatNotificationDate,
  COMPLETION_PROOF_SELECT_COLUMNS,
  attachCompletionProof,
} = require('../utils/formatters');
const { escapeLikePattern, parseStrictNumber } = require('../utils/validators');

const ALLOWED_INQUIRY_STATUSES = ['new', 'contacted', 'closed'];

const ALLOWED_STATUSES = [
  'pending',
  'accepted',
  'scheduled',
  'assigned',
  'in_transit',
  'completed',
  'rejected',
  'cancelled',
];

const TERMINAL_STATUSES = new Set(['completed', 'rejected', 'cancelled']);

const SORT_MAP = Object.freeze({
  date_desc: 'pr.created_at DESC, pr.request_id DESC',
  date_asc: 'pr.created_at ASC, pr.request_id ASC',
  scheduled_asc: 'pr.scheduled_date IS NULL ASC, pr.scheduled_date ASC, pr.request_id DESC',
  scheduled_desc: 'pr.scheduled_date IS NULL ASC, pr.scheduled_date DESC, pr.request_id DESC',
  qty_desc: 'pr.quantity DESC, pr.request_id DESC',
  qty_asc: 'pr.quantity ASC, pr.request_id ASC',
  name_asc: 'pr.name ASC, pr.request_id DESC',
});

function normalizeComparableDateTime(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
  }
  const trimmed = String(value).trim();
  return trimmed || null;
}

async function getTimeSeriesData(period = 'day') {
  const normalized = String(period || 'day').trim().toLowerCase();
  const labels = [];
  const values = [];
  const map = new Map();
  const now = new Date();

  if (normalized === 'month') {
    const startUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1, 0, 0, 0);
    const [rows] = await pool.query(
      `SELECT UNIX_TIMESTAMP(created_at) AS ts
       FROM pickup_requests
       WHERE created_at >= FROM_UNIXTIME(?)`,
      [Math.floor(startUtc / 1000)]
    );
    for (const r of rows) {
      if (r.ts === null || r.ts === undefined) continue;
      const d = new Date(Number(r.ts) * 1000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      map.set(key, (map.get(key) || 0) + 1);
    }

    for (let i = 11; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      labels.push(d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }));
      values.push(map.get(key) || 0);
    }
    return { period: 'month', labels, values };
  }

  if (normalized === 'year') {
    const startUtc = Date.UTC(now.getUTCFullYear() - 4, 0, 1, 0, 0, 0);
    const [rows] = await pool.query(
      `SELECT UNIX_TIMESTAMP(created_at) AS ts
       FROM pickup_requests
       WHERE created_at >= FROM_UNIXTIME(?)`,
      [Math.floor(startUtc / 1000)]
    );
    for (const r of rows) {
      if (r.ts === null || r.ts === undefined) continue;
      const d = new Date(Number(r.ts) * 1000);
      const key = String(d.getUTCFullYear());
      map.set(key, (map.get(key) || 0) + 1);
    }

    const currentYear = now.getUTCFullYear();
    for (let i = 4; i >= 0; i -= 1) {
      const y = String(currentYear - i);
      labels.push(y);
      values.push(map.get(y) || 0);
    }
    return { period: 'year', labels, values };
  }

  const startUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29, 0, 0, 0);
  const [rows] = await pool.query(
    `SELECT UNIX_TIMESTAMP(created_at) AS ts
     FROM pickup_requests
     WHERE created_at >= FROM_UNIXTIME(?)`,
    [Math.floor(startUtc / 1000)]
  );
  for (const r of rows) {
    if (r.ts === null || r.ts === undefined) continue;
    const d = new Date(Number(r.ts) * 1000);
    const key = d.toISOString().slice(0, 10);
    map.set(key, (map.get(key) || 0) + 1);
  }

  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    labels.push(d.toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }));
    values.push(map.get(key) || 0);
  }
  return { period: 'day', labels, values };
}

async function getFeedbackSummary({ page = 1, perPage = 5 } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.max(1, Math.min(50, Number(perPage) || 5));
  const offset = (safePage - 1) * safePerPage;

  const [[aggRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total,
       COALESCE(AVG(rating), 0) AS avg_rating
     FROM feedback`
  );

  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const [bdRows] = await pool.query(
    'SELECT rating, COUNT(*) AS cnt FROM feedback GROUP BY rating'
  );
  for (const r of bdRows) {
    const star = Number(r.rating);
    if (Object.prototype.hasOwnProperty.call(breakdown, star)) {
      breakdown[star] = Number(r.cnt || 0);
    }
  }

  const [rows] = await pool.query(
    `SELECT id, user_id, name, email, rating, comments, created_at
     FROM feedback
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [safePerPage, offset]
  );

  const total = Number(aggRow.total || 0);
  return {
    feedback: rows,
    avg_rating: Number(Number(aggRow.avg_rating || 0).toFixed(2)),
    breakdown,
    pagination: {
      total,
      page: safePage,
      per_page: safePerPage,
      total_pages: safePerPage > 0 ? Math.ceil(total / safePerPage) : 0,
    },
  };
}

async function getManagerDashboard({ period = 'day' } = {}) {
  const [[metricsRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total_pickups,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'pending' THEN 1 ELSE 0 END), 0) AS pending_pickups,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'completed' THEN 1 ELSE 0 END), 0) AS completed_pickups,
       COALESCE(SUM(CASE WHEN LOWER(status) NOT IN ('rejected', 'cancelled') THEN quantity ELSE 0 END), 0) AS total_waste,
       COALESCE(SUM(CASE WHEN created_at >= DATE_FORMAT(NOW(), '%Y-%m-01') THEN 1 ELSE 0 END), 0) AS this_month,
       COALESCE(SUM(CASE WHEN created_at >= DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 1 MONTH), '%Y-%m-01')
                          AND created_at < DATE_FORMAT(NOW(), '%Y-%m-01') THEN 1 ELSE 0 END), 0) AS last_month
     FROM pickup_requests`
  );

  const totalWaste = Number(metricsRow.total_waste || 0);
  const co2Saved = Number((totalWaste * 0.41).toFixed(2));

  const [materialRows] = await pool.query(
    `SELECT COALESCE(NULLIF(TRIM(waste_type), ''), 'Unknown') AS wt, COUNT(*) AS cnt
     FROM pickup_requests
     GROUP BY wt
     ORDER BY cnt DESC
     LIMIT 10`
  );

  const [recentRequests] = await pool.query(
    `SELECT pr.request_id, pr.user_id, pr.name, pr.email, pr.phone, pr.waste_type, pr.quantity, pr.address, pr.status,
            pr.scheduled_date, pr.completed_date, pr.assigned_to, pr.assigned_collector_id,
            pr.driver_name, pr.vehicle_number, pr.admin_notes, pr.created_at, pr.updated_at,
            ${COMPLETION_PROOF_SELECT_COLUMNS}
     FROM pickup_requests pr
     LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
     ORDER BY pr.created_at DESC, pr.request_id DESC
     LIMIT 5`
  );

  const [timeSeries, feedbackSummary] = await Promise.all([
    getTimeSeriesData(period),
    getFeedbackSummary({ page: 1, perPage: 5 }),
  ]);

  return {
    metrics: {
      total_pickups: Number(metricsRow.total_pickups || 0),
      pending_pickups: Number(metricsRow.pending_pickups || 0),
      completed_pickups: Number(metricsRow.completed_pickups || 0),
      total_waste: totalWaste,
      co2_saved: co2Saved,
      this_month: Number(metricsRow.this_month || 0),
      last_month: Number(metricsRow.last_month || 0),
    },
    time_series: timeSeries,
    material_breakdown: {
      labels: materialRows.map((r) => r.wt),
      values: materialRows.map((r) => Number(r.cnt || 0)),
    },
    recent_requests: recentRequests.map(attachCompletionProof),
    feedback_summary: {
      total: feedbackSummary.pagination.total,
      avg_rating: feedbackSummary.avg_rating,
      breakdown: feedbackSummary.breakdown,
      recent: feedbackSummary.feedback,
    },
  };
}

async function listActiveCollectors() {
  const [rows] = await pool.query(
    `SELECT u.user_id,
            u.first_name,
            u.last_name,
            u.email,
            u.phone,
            u.status,
            u.last_login,
            COALESCE(SUM(CASE WHEN LOWER(pr.status) IN ('assigned', 'accepted', 'scheduled', 'in_transit') THEN 1 ELSE 0 END), 0) AS active_pickups,
            COALESCE(SUM(CASE WHEN LOWER(pr.status) = 'completed' THEN 1 ELSE 0 END), 0) AS completed_pickups
     FROM users u
     LEFT JOIN pickup_requests pr ON pr.assigned_collector_id = u.user_id
     WHERE u.user_type = 'collector'
       AND u.status = 'active'
       AND u.is_verified = 1
     GROUP BY u.user_id, u.first_name, u.last_name, u.email, u.phone, u.status, u.last_login
     ORDER BY u.first_name ASC, u.last_name ASC, u.user_id ASC`
  );

  return rows.map((row) => ({
    user_id: Number(row.user_id),
    first_name: row.first_name,
    last_name: row.last_name,
    full_name: `${row.first_name || ''} ${row.last_name || ''}`.trim(),
    email: row.email,
    phone: row.phone,
    status: row.status,
    last_login: row.last_login || null,
    active_pickups: Number(row.active_pickups || 0),
    completed_pickups: Number(row.completed_pickups || 0),
  }));
}

async function listManagerRequests({
  page = 1,
  perPage = 20,
  status = 'all',
  search = '',
  dateFrom = '',
  dateTo = '',
  sort = 'date_desc',
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.max(5, Math.min(100, Number(perPage) || 20));
  const offset = (safePage - 1) * safePerPage;

  const conditions = [];
  const params = [];

  const normalizedStatus = String(status || 'all').trim().toLowerCase();
  if (normalizedStatus && normalizedStatus !== 'all') {
    conditions.push('LOWER(pr.status) = ?');
    params.push(normalizedStatus);
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    conditions.push(
      '(pr.name LIKE ? OR pr.waste_type LIKE ? OR pr.address LIKE ? OR CAST(pr.request_id AS CHAR) LIKE ?)'
    );
    const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  if (dateFrom) {
    conditions.push('DATE(pr.created_at) >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('DATE(pr.created_at) <= ?');
    params.push(dateTo);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderClause = SORT_MAP[sort] || SORT_MAP.date_desc;

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM pickup_requests pr ${whereClause}`,
    params
  );
  const total = Number(countRow.total || 0);

  const [requests] = await pool.query(
    `SELECT pr.request_id, pr.user_id, pr.name, pr.email, pr.phone, pr.waste_type, pr.quantity, pr.address, pr.status,
            pr.scheduled_date, pr.completed_date, pr.assigned_to, pr.assigned_collector_id,
            pr.driver_name, pr.vehicle_number, pr.admin_notes, pr.created_at, pr.updated_at,
            ${COMPLETION_PROOF_SELECT_COLUMNS}
     FROM pickup_requests pr
     LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
     ${whereClause}
     ORDER BY ${orderClause}
     LIMIT ? OFFSET ?`,
    [...params, safePerPage, offset]
  );

  return {
    requests: requests.map(attachCompletionProof),
    pagination: {
      total,
      page: safePage,
      per_page: safePerPage,
      total_pages: safePerPage > 0 ? Math.ceil(total / safePerPage) : 0,
    },
  };
}

async function updateManagerRequest(managerUser, requestId, updates, ipAddress, deps = {}) {
  const { activityLogger = logActivity, emailSender = sendPickupScheduleEmail } = deps;

  const connection = await pool.getConnection();
  let existing;
  let updatedRow;
  let nextStatus;

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT * FROM pickup_requests WHERE request_id = ? FOR UPDATE`,
      [requestId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { ok: false, statusCode: 404, message: 'Pickup request not found.' };
    }

    existing = rows[0];
    const currentStatus = String(existing.status || 'pending').trim().toLowerCase();

    nextStatus =
      updates.status !== undefined
        ? String(updates.status).trim().toLowerCase()
        : currentStatus;

    if (!ALLOWED_STATUSES.includes(nextStatus)) {
      await connection.rollback();
      return { ok: false, statusCode: 400, message: 'Invalid pickup status.' };
    }

    if (TERMINAL_STATUSES.has(currentStatus)) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: `Cannot modify a pickup request in terminal state '${currentStatus}'.`,
      };
    }

    if (currentStatus === 'pending' && nextStatus === 'completed') {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: "Cannot mark a 'pending' request as 'completed' without scheduling/assignment.",
      };
    }

    if (
      currentStatus === 'in_transit' &&
      ['pending', 'accepted', 'scheduled', 'assigned'].includes(nextStatus)
    ) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: `Cannot revert an 'in_transit' pickup back to '${nextStatus}'.`,
      };
    }

    let nextCollectorId = existing.assigned_collector_id;
    let nextAssignedTo = existing.assigned_to;

    if (Object.prototype.hasOwnProperty.call(updates, 'assigned_collector_id')) {
      const incomingId = updates.assigned_collector_id;
      if (incomingId === null || incomingId === '') {
        nextCollectorId = null;
        nextAssignedTo = null;
      } else {
        const collectorIdNum = parseStrictNumber(incomingId);
        if (!Number.isInteger(collectorIdNum) || collectorIdNum <= 0) {
          await connection.rollback();
          return { ok: false, statusCode: 400, message: 'Invalid collector ID.' };
        }

        const [colRows] = await connection.query(
          `SELECT user_id, first_name, last_name, email, user_type, status, is_verified
           FROM users
           WHERE user_id = ?
           LIMIT 1`,
          [collectorIdNum]
        );

        if (colRows.length === 0) {
          await connection.rollback();
          return { ok: false, statusCode: 400, message: 'Selected collector not found.' };
        }

        const collector = colRows[0];
        if (
          collector.user_type !== 'collector' ||
          collector.status !== 'active' ||
          Number(collector.is_verified) !== 1
        ) {
          await connection.rollback();
          return {
            ok: false,
            statusCode: 400,
            message: 'Selected user is not an active, verified collector.',
          };
        }

        nextCollectorId = collector.user_id;
        nextAssignedTo =
          `${collector.first_name || ''} ${collector.last_name || ''}`.trim() ||
          collector.email;
      }
    }

    if (nextStatus === 'assigned' && nextCollectorId === null) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: "Collector must be selected when setting status to 'assigned'.",
      };
    }

    if (
      (currentStatus === 'in_transit' || nextStatus === 'in_transit') &&
      nextCollectorId === null
    ) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: "Cannot unassign collector while pickup is 'in_transit'.",
      };
    }

    const nextScheduledDate = Object.prototype.hasOwnProperty.call(updates, 'scheduled_date')
      ? updates.scheduled_date
      : existing.scheduled_date;

    const nextDriverName = Object.prototype.hasOwnProperty.call(updates, 'driver_name')
      ? updates.driver_name
      : existing.driver_name;

    const nextVehicleNumber = Object.prototype.hasOwnProperty.call(updates, 'vehicle_number')
      ? updates.vehicle_number
      : existing.vehicle_number;

    const nextAdminNotes = Object.prototype.hasOwnProperty.call(updates, 'admin_notes')
      ? updates.admin_notes
      : existing.admin_notes;

    const hasChanges =
      nextStatus !== currentStatus ||
      (nextCollectorId ?? null) !== (existing.assigned_collector_id ?? null) ||
      (nextDriverName ?? null) !== (existing.driver_name ?? null) ||
      (nextVehicleNumber ?? null) !== (existing.vehicle_number ?? null) ||
      (nextAdminNotes ?? null) !== (existing.admin_notes ?? null) ||
      normalizeComparableDateTime(nextScheduledDate) !==
        normalizeComparableDateTime(existing.scheduled_date);

    if (!hasChanges) {
      const [[unchangedRow]] = await connection.query(
        `SELECT pr.request_id, pr.user_id, pr.name, pr.email, pr.phone, pr.waste_type, pr.quantity, pr.address, pr.status,
                pr.scheduled_date, pr.completed_date, pr.assigned_to, pr.assigned_collector_id,
                pr.driver_name, pr.vehicle_number, pr.admin_notes, pr.created_at, pr.updated_at,
                ${COMPLETION_PROOF_SELECT_COLUMNS}
         FROM pickup_requests pr
         LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
         WHERE pr.request_id = ?
         LIMIT 1`,
        [requestId]
      );
      await connection.commit();
      return {
        ok: true,
        request: attachCompletionProof(unchangedRow),
        emailSent: false,
      };
    }

    const completedExpr =
      nextStatus === 'completed' && currentStatus !== 'completed' ? 'NOW()' : 'completed_date';

    await connection.query(
      `UPDATE pickup_requests
       SET status = ?,
           scheduled_date = ?,
           completed_date = ${completedExpr},
           assigned_collector_id = ?,
           assigned_to = ?,
           driver_name = ?,
           vehicle_number = ?,
           admin_notes = ?,
           updated_at = NOW()
       WHERE request_id = ?`,
      [
        nextStatus,
        nextScheduledDate,
        nextCollectorId,
        nextAssignedTo,
        nextDriverName,
        nextVehicleNumber,
        nextAdminNotes,
        requestId,
      ]
    );

    if (existing.user_id) {
      const formattedRequestId = formatRequestId(requestId);
      const formattedStatus = formatNotificationStatus(nextStatus);
      const title = `Pickup request ${formattedRequestId} updated: ${formattedStatus}`;
      const parts = [
        `Your pickup request for ${existing.waste_type || 'e-waste'} (${existing.quantity ?? 0} kg) is now ${formattedStatus}.`,
      ];
      if (nextScheduledDate) {
        parts.push(`Scheduled: ${formatNotificationDate(nextScheduledDate)}.`);
      }
      if (nextDriverName) parts.push(`Driver: ${nextDriverName}.`);
      if (nextVehicleNumber) parts.push(`Vehicle: ${nextVehicleNumber}.`);

      await connection.query(
        `INSERT INTO notifications (
           recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
         ) VALUES (?, ?, ?, 'pickup_request', 0, 0, 'pickup_request', ?, NOW())`,
        [existing.user_id, title, parts.join(' '), requestId]
      );
    }

    if (
      nextCollectorId &&
      Number(nextCollectorId) !== Number(existing.assigned_collector_id || 0)
    ) {
      const formattedRequestId = formatRequestId(requestId);
      await connection.query(
        `INSERT INTO notifications (
           recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
         ) VALUES (?, ?, ?, 'pickup_request', 0, 0, 'pickup_request', ?, NOW())`,
        [
          nextCollectorId,
          `New pickup assigned: ${formattedRequestId}`,
          `You have been assigned pickup ${formattedRequestId} (${existing.waste_type || 'e-waste'}, ${existing.quantity ?? 0} kg) at ${existing.address || 'scheduled address'}.`,
          requestId,
        ]
      );
    }

    await activityLogger(
      managerUser,
      'manager_update',
      `Updated pickup request #${requestId} status to ${nextStatus}`,
      ipAddress,
      connection
    );

    const [[freshRow]] = await connection.query(
      `SELECT pr.request_id, pr.user_id, pr.name, pr.email, pr.phone, pr.waste_type, pr.quantity, pr.address, pr.status,
              pr.scheduled_date, pr.completed_date, pr.assigned_to, pr.assigned_collector_id,
              pr.driver_name, pr.vehicle_number, pr.admin_notes, pr.created_at, pr.updated_at,
              ${COMPLETION_PROOF_SELECT_COLUMNS}
       FROM pickup_requests pr
       LEFT JOIN pickup_completion_proofs pcp ON pcp.request_id = pr.request_id
       WHERE pr.request_id = ?
       LIMIT 1`,
      [requestId]
    );
    updatedRow = attachCompletionProof(freshRow);

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  let emailSent = false;
  if (updatedRow?.email) {
    const mailRes = await emailSender({
      to: updatedRow.email,
      request: updatedRow,
    });
    emailSent = Boolean(mailRes?.sent);
  }

  return {
    ok: true,
    request: updatedRow,
    emailSent,
  };
}

async function resendManagerScheduleEmail(
  managerUser,
  requestId,
  overrides = {},
  ipAddress,
  deps = {}
) {
  const { activityLogger = logActivity, emailSender = sendPickupScheduleEmail } = deps;

  const [rows] = await pool.query(
    `SELECT request_id, user_id, name, email, phone, waste_type, quantity, address, status,
            scheduled_date, assigned_to, assigned_collector_id, driver_name, vehicle_number, admin_notes
     FROM pickup_requests
     WHERE request_id = ?
     LIMIT 1`,
    [requestId]
  );

  if (rows.length === 0) {
    return { ok: false, statusCode: 404, message: 'Pickup request not found.' };
  }

  const request = rows[0];
  const currentStatus = String(request.status || '').trim().toLowerCase();
  if (TERMINAL_STATUSES.has(currentStatus)) {
    return {
      ok: false,
      statusCode: 400,
      message: `Cannot send schedule email for ${currentStatus} requests.`,
    };
  }
  if (!request.email || !String(request.email).includes('@')) {
    return { ok: false, statusCode: 400, message: 'Request has no valid customer email.' };
  }

  const mailRes = await emailSender({
    to: request.email,
    request,
    overrides,
  });

  if (!mailRes?.sent) {
    return {
      ok: false,
      statusCode: 502,
      message: 'Failed to send schedule email. Please try again later.',
    };
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (request.user_id) {
      await connection.query(
        `INSERT INTO notifications (
           recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
         ) VALUES (?, ?, ?, 'pickup_request', 0, 0, 'pickup_request', ?, NOW())`,
        [
          request.user_id,
          `Pickup request ${formatRequestId(requestId)} schedule notice`,
          `Schedule details for your ${request.waste_type || 'e-waste'} (${request.quantity ?? 0} kg) pickup were sent to your email.`,
          requestId,
        ]
      );
    }

    await activityLogger(
      managerUser,
      'manager_resend_email',
      `Resent pickup schedule email for request #${requestId}`,
      ipAddress,
      connection
    );

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  return { ok: true, request_id: requestId };
}

async function listManagerInquiries(
  { page = 1, perPage = 20, status = 'all', search = '', inquiryId = null } = {},
  deps = {}
) {
  const queryFn = typeof deps.queryFn === 'function' ? deps.queryFn : pool.query.bind(pool);
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.max(5, Math.min(100, Number(perPage) || 20));
  const offset = (safePage - 1) * safePerPage;

  const whereClauses = [];
  const params = [];

  if (inquiryId) {
    whereClauses.push('pi.inquiry_id = ?');
    params.push(Number(inquiryId));
  }

  if (status && status !== 'all') {
    whereClauses.push('pi.status = ?');
    params.push(status);
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const like = `%${escapeLikePattern(trimmedSearch)}%`;
    whereClauses.push(
      '(pi.full_name LIKE ? OR pi.phone LIKE ? OR COALESCE(pi.email, \'\') LIKE ? OR pi.waste_type LIKE ? OR pi.message LIKE ?)'
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [[summaryRow]] = await queryFn(
    `SELECT
       COUNT(*) AS total_count,
       SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count,
       SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted_count,
       SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed_count
     FROM public_inquiries`
  );

  const [[countRow]] = await queryFn(
    `SELECT COUNT(*) AS total
     FROM public_inquiries pi
     ${whereSql}`,
    params
  );

  const total = Number(countRow?.total || 0);

  const [inquiries] = await queryFn(
    `SELECT
       pi.inquiry_id,
       pi.full_name,
       pi.phone,
       pi.email,
       pi.address,
       pi.waste_type,
       pi.message,
       pi.status,
       pi.updated_by,
       pi.updated_at,
       pi.created_at,
       NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), '') AS updated_by_name,
       u.user_type AS updated_by_role
     FROM public_inquiries pi
     LEFT JOIN users u ON u.user_id = pi.updated_by
     ${whereSql}
     ORDER BY pi.created_at DESC, pi.inquiry_id DESC
     LIMIT ? OFFSET ?`,
    [...params, safePerPage, offset]
  );

  return {
    inquiries,
    summary: {
      all: Number(summaryRow?.total_count || 0),
      new: Number(summaryRow?.new_count || 0),
      contacted: Number(summaryRow?.contacted_count || 0),
      closed: Number(summaryRow?.closed_count || 0),
    },
    pagination: {
      total,
      page: safePage,
      per_page: safePerPage,
      total_pages: total > 0 ? Math.ceil(total / safePerPage) : 0,
    },
  };
}

async function updateManagerInquiryStatus(inquiryId, nextStatus, managerUser, ipAddress, deps = {}) {
  const activityLogger =
    typeof deps.activityLogger === 'function' ? deps.activityLogger : logActivity;

  if (typeof deps.queryFn === 'function') {
    const queryFn = deps.queryFn;
    const [[existing]] = await queryFn(
      'SELECT inquiry_id, status FROM public_inquiries WHERE inquiry_id = ? LIMIT 1',
      [inquiryId]
    );
    if (!existing) {
      return { ok: false, statusCode: 404, message: 'Public inquiry not found.' };
    }
    if (String(existing.status || '').toLowerCase() === 'closed' && nextStatus !== 'closed') {
      return { ok: false, statusCode: 400, message: 'Closed inquiries cannot be reopened.' };
    }

    await queryFn(
      `UPDATE public_inquiries
       SET status = ?, updated_by = ?, updated_at = NOW()
       WHERE inquiry_id = ?`,
      [nextStatus, managerUser.user_id, inquiryId]
    );

    await activityLogger(
      managerUser,
      'manager_update_inquiry',
      `Updated public inquiry ${formatInquiryId(inquiryId)} status from '${existing.status}' to '${nextStatus}'`,
      ipAddress,
      null
    );

    const [[updated]] = await queryFn(
      `SELECT
         pi.inquiry_id,
         pi.full_name,
         pi.phone,
         pi.email,
         pi.address,
         pi.waste_type,
         pi.message,
         pi.status,
         pi.updated_by,
         pi.updated_at,
         pi.created_at,
         NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), '') AS updated_by_name,
         u.user_type AS updated_by_role
       FROM public_inquiries pi
       LEFT JOIN users u ON u.user_id = pi.updated_by
       WHERE pi.inquiry_id = ?
       LIMIT 1`,
      [inquiryId]
    );

    return { ok: true, inquiry: updated };
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [[existing]] = await connection.query(
      'SELECT inquiry_id, status FROM public_inquiries WHERE inquiry_id = ? LIMIT 1 FOR UPDATE',
      [inquiryId]
    );
    if (!existing) {
      await connection.rollback();
      return { ok: false, statusCode: 404, message: 'Public inquiry not found.' };
    }
    if (String(existing.status || '').toLowerCase() === 'closed' && nextStatus !== 'closed') {
      await connection.rollback();
      return { ok: false, statusCode: 400, message: 'Closed inquiries cannot be reopened.' };
    }

    await connection.query(
      `UPDATE public_inquiries
       SET status = ?, updated_by = ?, updated_at = NOW()
       WHERE inquiry_id = ?`,
      [nextStatus, managerUser.user_id, inquiryId]
    );

    await activityLogger(
      managerUser,
      'manager_update_inquiry',
      `Updated public inquiry ${formatInquiryId(inquiryId)} status from '${existing.status}' to '${nextStatus}'`,
      ipAddress,
      connection
    );

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  const [[updated]] = await pool.query(
    `SELECT
       pi.inquiry_id,
       pi.full_name,
       pi.phone,
       pi.email,
       pi.address,
       pi.waste_type,
       pi.message,
       pi.status,
       pi.updated_by,
       pi.updated_at,
       pi.created_at,
       NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), '') AS updated_by_name,
       u.user_type AS updated_by_role
     FROM public_inquiries pi
     LEFT JOIN users u ON u.user_id = pi.updated_by
     WHERE pi.inquiry_id = ?
     LIMIT 1`,
    [inquiryId]
  );

  return { ok: true, inquiry: updated };
}

module.exports = {
  ALLOWED_STATUSES,
  ALLOWED_INQUIRY_STATUSES,
  SORT_MAP,
  getManagerDashboard,
  listActiveCollectors,
  listManagerRequests,
  updateManagerRequest,
  resendManagerScheduleEmail,
  getFeedbackSummary,
  listManagerInquiries,
  updateManagerInquiryStatus,
};
