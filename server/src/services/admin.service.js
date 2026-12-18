const { pool } = require('../config/db');
const { hashPassword } = require('../utils/password');
const { generateRandomToken, sha256Hex } = require('../utils/crypto');
const { logActivity } = require('./activityLog.service');
const { sendStaffSetupEmail } = require('./email.service');
const { escapeLikePattern } = require('../utils/validators');

const ASSIGNABLE_STAFF_ROLES = Object.freeze(['collector', 'manager']);
const ALLOWED_LOG_ROLES = Object.freeze([
  'individual',
  'business',
  'collector',
  'manager',
  'admin',
  'superadmin',
  'guest',
]);

async function listActivityLogs({
  page = 1,
  perPage = 20,
  activityType = '',
  userRole = '',
  search = '',
  dateFrom = '',
  dateTo = '',
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.max(5, Math.min(100, Number(perPage) || 20));
  const offset = (safePage - 1) * safePerPage;

  const conditions = [];
  const params = [];

  if (activityType) {
    conditions.push('activity_type = ?');
    params.push(activityType);
  }

  if (userRole) {
    conditions.push('LOWER(user_role) = ?');
    params.push(userRole.toLowerCase());
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    conditions.push('(username LIKE ? OR description LIKE ? OR activity_type LIKE ?)');
    const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
    params.push(pattern, pattern, pattern);
  }

  if (dateFrom) {
    conditions.push('DATE(created_at) >= ?');
    params.push(dateFrom);
  }

  if (dateTo) {
    conditions.push('DATE(created_at) <= ?');
    params.push(dateTo);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM activity_logs ${whereClause}`,
    params
  );
  const total = Number(countRow.total || 0);

  const [logs] = await pool.query(
    `SELECT log_id, user_id, username, user_role, activity_type, description, ip_address, created_at
     FROM activity_logs
     ${whereClause}
     ORDER BY created_at DESC, log_id DESC
     LIMIT ? OFFSET ?`,
    [...params, safePerPage, offset]
  );

  return {
    logs,
    pagination: {
      total,
      page: safePage,
      per_page: safePerPage,
      total_pages: safePerPage > 0 ? Math.ceil(total / safePerPage) : 0,
    },
  };
}

async function listStaffAccounts() {
  const [rows] = await pool.query(
    `SELECT user_id, first_name, last_name, email, phone, user_type, status, is_verified, created_at
     FROM users
     WHERE user_type IN ('collector', 'manager')
     ORDER BY created_at DESC, user_id DESC`
  );

  return rows.map((row) => ({
    user_id: Number(row.user_id),
    first_name: row.first_name,
    last_name: row.last_name,
    email: row.email,
    phone: row.phone,
    user_type: row.user_type,
    status: row.status,
    is_verified: Boolean(row.is_verified),
    created_at: row.created_at,
  }));
}

async function createStaffAccount(
  adminUser,
  { first_name, last_name, email, phone, role },
  ipAddress,
  deps = {}
) {
  const { activityLogger = logActivity, emailSender = sendStaffSetupEmail } = deps;

  const normalizedEmail = String(email || '').trim().toLowerCase();
  const unguessablePassword = generateRandomToken(32);
  const hashedPassword = await hashPassword(unguessablePassword);

  const rawSetupToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawSetupToken);

  const connection = await pool.getConnection();
  let createdStaff;

  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.query(
      'SELECT user_id FROM users WHERE email = ? LIMIT 1 FOR UPDATE',
      [normalizedEmail]
    );
    if (existingRows.length > 0) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 409,
        message: 'An account with this email address already exists.',
      };
    }

    const [insertRes] = await connection.query(
      `INSERT INTO users (
         first_name, last_name, email, phone, password, user_type, status, auth_version, is_verified, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'active', 1, 1, NOW())`,
      [first_name, last_name, normalizedEmail, phone, hashedPassword, role]
    );
    const newUserId = insertRes.insertId;

    await connection.query('DELETE FROM password_resets WHERE email = ?', [normalizedEmail]);
    await connection.query(
      `INSERT INTO password_resets (email, token, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [normalizedEmail, tokenHash]
    );

    await activityLogger(
      adminUser,
      'create_staff',
      `Created new ${role} account (#${newUserId}) for ${normalizedEmail}`,
      ipAddress,
      connection
    );

    const [[freshUser]] = await connection.query(
      `SELECT user_id, first_name, last_name, email, phone, user_type, status, is_verified, created_at
       FROM users
       WHERE user_id = ?
       LIMIT 1`,
      [newUserId]
    );
    createdStaff = {
      user_id: Number(freshUser.user_id),
      first_name: freshUser.first_name,
      last_name: freshUser.last_name,
      email: freshUser.email,
      phone: freshUser.phone,
      user_type: freshUser.user_type,
      status: freshUser.status,
      is_verified: Boolean(freshUser.is_verified),
      created_at: freshUser.created_at,
    };

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  const mailRes = await emailSender({
    to: normalizedEmail,
    firstName: first_name,
    role,
    token: rawSetupToken,
  });

  const emailSent = Boolean(mailRes?.sent);
  return {
    ok: true,
    statusCode: 201,
    emailSent,
    message: emailSent
      ? `Staff account created and password-setup invitation sent to ${normalizedEmail}.`
      : 'Staff account created, but the password-setup email could not be sent. You may resend the invitation.',
    staff: createdStaff,
  };
}

async function resendStaffSetupInvite(adminUser, staffUserId, ipAddress, deps = {}) {
  const { activityLogger = logActivity, emailSender = sendStaffSetupEmail } = deps;

  const rawSetupToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawSetupToken);

  const connection = await pool.getConnection();
  let staffUser;

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT user_id, first_name, last_name, email, user_type, status
       FROM users
       WHERE user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [staffUserId]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { ok: false, statusCode: 404, message: 'Staff account not found.' };
    }

    staffUser = rows[0];
    if (!ASSIGNABLE_STAFF_ROLES.includes(String(staffUser.user_type || '').toLowerCase())) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Only collector and manager accounts are eligible for staff setup invitations.',
      };
    }

    if (staffUser.status !== 'active') {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Cannot send setup invitation for an inactive or suspended account.',
      };
    }

    await connection.query('DELETE FROM password_resets WHERE email = ?', [staffUser.email]);
    await connection.query(
      `INSERT INTO password_resets (email, token, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [staffUser.email, tokenHash]
    );

    await activityLogger(
      adminUser,
      'resend_staff_setup',
      `Resent password-setup invitation for ${staffUser.user_type} #${staffUser.user_id}`,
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

  const mailRes = await emailSender({
    to: staffUser.email,
    firstName: staffUser.first_name,
    role: staffUser.user_type,
    token: rawSetupToken,
  });

  if (!mailRes?.sent) {
    return {
      ok: false,
      statusCode: 502,
      message: 'Failed to send password-setup email. Please try again later.',
    };
  }

  return {
    ok: true,
    statusCode: 200,
    message: `Password-setup invitation sent to ${staffUser.email}.`,
  };
}

module.exports = {
  ASSIGNABLE_STAFF_ROLES,
  ALLOWED_LOG_ROLES,
  listActivityLogs,
  listStaffAccounts,
  createStaffAccount,
  resendStaffSetupInvite,
};
