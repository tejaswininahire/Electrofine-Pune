const { pool } = require('../config/db');
const { toSafeUser, hasLoginVerification } = require('../middleware/auth.middleware');
const { verifyPassword, needsHashUpgrade, hashPassword } = require('../utils/password');
const { generateRandomToken, sha256Hex } = require('../utils/crypto');
const { normalizePhoneToE164 } = require('../utils/validators');
const { sendVerificationEmail, sendPasswordResetEmail } = require('./email.service');
const {
  createMobileVerificationChallenge,
  issueLoginMobileChallenge,
} = require('./phoneVerification.service');

const PUBLIC_REGISTER_ROLES = ['individual', 'business'];
const DUMMY_BCRYPT_HASH = '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  '10minutemail.com',
  'temp-mail.org',
  'guerrillamail.com',
  'yopmail.com',
  'throwawaymail.com',
]);

const GENERIC_REGISTER_MESSAGE =
  'If this email is eligible, a verification link has been sent. Please check your inbox.';
const GENERIC_RESEND_MESSAGE =
  'If an unverified account exists for this email, a new verification link has been sent.';
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account exists for this email, password reset instructions have been sent.';

async function logAuthActivity(user, activityType, description, ipAddress, executor = pool) {
  const fullName =
    `${user.first_name || ''} ${user.last_name || ''}`.trim().slice(0, 100) || 'User';
  await executor.query(
    `INSERT INTO activity_logs (user_id, username, user_role, activity_type, description, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`,
    [user.user_id, fullName, user.user_type, activityType, description, ipAddress || null]
  );
}

async function authenticateUser(email, password, ipAddress) {
  const [rows] = await pool.query(
    `SELECT user_id, first_name, last_name, email, phone, phone_e164, phone_verified,
            phone_verification_required, password, user_type, status, auth_version,
            is_verified, last_login, created_at
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email]
  );

  if (rows.length === 0) {
    await verifyPassword(password, DUMMY_BCRYPT_HASH);
    return {
      ok: false,
      statusCode: 401,
      message: 'Invalid email or password.',
    };
  }

  const user = rows[0];
  const isValidPassword = await verifyPassword(password, user.password);

  if (!isValidPassword) {
    return {
      ok: false,
      statusCode: 401,
      message: 'Invalid email or password.',
    };
  }

  if (user.status !== 'active') {
    return {
      ok: false,
      statusCode: 403,
      message: 'Your account is inactive. Please contact support.',
    };
  }

  if (!hasLoginVerification(user)) {
    if (user.user_type === 'individual') {
      const mobileVerification = await issueLoginMobileChallenge(user);
      return {
        ok: false,
        statusCode: 403,
        code: 'VERIFICATION_REQUIRED',
        verificationOptions: {
          email: true,
          mobile: Boolean(mobileVerification?.challenge_token),
        },
        message:
          'Your account is not verified yet. Please verify either your email address or your mobile number to continue.',
        mobileVerification,
      };
    }

    return {
      ok: false,
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Your email is not verified.',
    };
  }

  if (needsHashUpgrade(user.password)) {
    const newHash = await hashPassword(password);
    await pool.query(
      'UPDATE users SET password = ? WHERE user_id = ? AND password = ?',
      [newHash, user.user_id, user.password]
    );
  }

  await pool.query('UPDATE users SET last_login = NOW() WHERE user_id = ?', [user.user_id]);
  await logAuthActivity(user, 'login', 'User logged in successfully', ipAddress);

  return {
    ok: true,
    user: toSafeUser(user),
    authVersion: user.auth_version,
  };
}

async function recordLogout(user, ipAddress) {
  await logAuthActivity(user, 'logout', 'User logged out successfully', ipAddress);
}

async function registerUser(input, ipAddress, deps = {}) {
  const {
    emailSender = sendVerificationEmail,
    activityLogger = logAuthActivity,
    mailOptions = {},
  } = deps;

  const emailDomain = input.email.split('@')[1] || '';
  if (DISPOSABLE_DOMAINS.has(emailDomain.toLowerCase())) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Please use a valid non-disposable email address.',
    };
  }

  const isIndividual = input.user_type === 'individual';
  const normalizedPhone = normalizePhoneToE164(input.phone);
  if (isIndividual && !normalizedPhone) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Please enter a valid mobile number (e.g. 9876543210 or +919876543210).',
    };
  }

  const hashedPassword = await hashPassword(input.password);
  const rawToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawToken);
  let mobileVerification = null;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existing] = await connection.query(
      'SELECT user_id FROM users WHERE email = ? LIMIT 1 FOR UPDATE',
      [input.email]
    );

    if (existing.length > 0) {
      await connection.rollback();
      return {
        ok: true,
        statusCode: 200,
        message: GENERIC_REGISTER_MESSAGE,
      };
    }

    if (isIndividual) {
      const [dupVerifiedPhones] = await connection.query(
        'SELECT user_id FROM users WHERE phone_e164 = ? AND phone_verified = 1 LIMIT 1 FOR UPDATE',
        [normalizedPhone]
      );
      if (dupVerifiedPhones.length > 0) {
        await connection.rollback();
        return {
          ok: false,
          statusCode: 409,
          message:
            'This mobile number is already associated with a verified account. Please sign in or use a different mobile number.',
        };
      }
    }

    const storedPhone = isIndividual ? normalizedPhone : input.phone;
    const [insertRes] = await connection.query(
      `INSERT INTO users (
        first_name, last_name, email, phone, phone_verified, phone_e164,
        phone_verification_required, password, user_type,
        status, is_verified, verification_token, verification_token_expires, created_at
      ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 'active', 0, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR), NOW())`,
      [
        input.first_name,
        input.last_name,
        input.email,
        storedPhone,
        normalizedPhone,
        isIndividual ? 1 : 0,
        hashedPassword,
        input.user_type,
        tokenHash,
      ]
    );

    if (isIndividual) {
      mobileVerification = await createMobileVerificationChallenge(
        connection,
        insertRes.insertId,
        normalizedPhone
      );
    }

    await activityLogger(
      {
        user_id: insertRes.insertId,
        first_name: input.first_name,
        last_name: input.last_name,
        user_type: input.user_type,
      },
      'registration',
      'New user registered',
      ipAddress,
      connection
    );

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    if (err?.code === 'ER_DUP_ENTRY') {
      return {
        ok: true,
        statusCode: 200,
        message: GENERIC_REGISTER_MESSAGE,
      };
    }
    throw err;
  } finally {
    connection.release();
  }

  const emailResult = await emailSender(
    {
      to: input.email,
      firstName: input.first_name,
      token: rawToken,
    },
    mailOptions
  );

  if (!emailResult.sent) {
    console.warn(
      `[Register] Verification email delivery failed (${emailResult.errorCode || 'EMAIL_SEND_FAILED'}). Account remains unverified.`
    );
    return {
      ok: true,
      statusCode: 202,
      emailDispatched: false,
      mobileVerification,
      message:
        'Your registration was saved, but we could not send the verification email right now due to a temporary email service issue. Please do not register again—use Resend Verification below once email service recovers.',
    };
  }

  return {
    ok: true,
    statusCode: 200,
    emailDispatched: true,
    mobileVerification,
    message: GENERIC_REGISTER_MESSAGE,
  };
}

async function verifyEmailToken(rawToken, ipAddress, deps = {}) {
  const { activityLogger = logAuthActivity } = deps;
  const tokenHash = sha256Hex(rawToken);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT user_id, first_name, last_name, user_type, status
       FROM users
       WHERE verification_token = ?
         AND is_verified = 0
         AND status = 'active'
         AND verification_token_expires > NOW()
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Invalid or expired verification token.',
      };
    }

    const user = rows[0];

    await connection.query(
      `UPDATE users
       SET is_verified = 1,
           verification_token = NULL,
           verification_token_expires = NULL
       WHERE user_id = ? AND is_verified = 0`,
      [user.user_id]
    );

    await activityLogger(
      user,
      'email_verification',
      'User successfully verified their email',
      ipAddress,
      connection
    );

    await connection.commit();

    return {
      ok: true,
      statusCode: 200,
      message: 'Email verified successfully. You can now log in.',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function resendVerificationEmail(email, deps = {}) {
  const { emailSender = sendVerificationEmail, mailOptions = {} } = deps;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT user_id, first_name, status, is_verified
       FROM users
       WHERE email = ?
       LIMIT 1
       FOR UPDATE`,
      [email]
    );

    if (rows.length !== 1) {
      await connection.rollback();
      return {
        ok: true,
        statusCode: 200,
        message: GENERIC_RESEND_MESSAGE,
      };
    }

    const user = rows[0];
    if (user.status !== 'active' || Number(user.is_verified) !== 0) {
      await connection.rollback();
      return {
        ok: true,
        statusCode: 200,
        message: GENERIC_RESEND_MESSAGE,
      };
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = sha256Hex(rawToken);

    await connection.query(
      `UPDATE users
       SET verification_token = ?,
           verification_token_expires = DATE_ADD(NOW(), INTERVAL 24 HOUR)
       WHERE user_id = ? AND is_verified = 0`,
      [tokenHash, user.user_id]
    );

    const emailResult = await emailSender(
      {
        to: email,
        firstName: user.first_name,
        token: rawToken,
      },
      mailOptions
    );

    if (!emailResult.sent) {
      await connection.rollback();
      console.warn(
        `[ResendVerification] Verification email delivery failed (${emailResult.errorCode || 'EMAIL_SEND_FAILED'}). Previous token preserved.`
      );
      return {
        ok: false,
        statusCode: 503,
        message:
          'We are unable to send the verification email right now due to a temporary email service issue. Please try again in a few moments.',
      };
    }

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  return {
    ok: true,
    statusCode: 200,
    message: GENERIC_RESEND_MESSAGE,
  };
}

async function requestPasswordReset(email, deps = {}) {
  const { emailSender = sendPasswordResetEmail, mailOptions = {} } = deps;

  const [rows] = await pool.query(
    `SELECT user_id, first_name, email, status
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email]
  );

  if (rows.length === 1 && rows[0].status === 'active') {
    const user = rows[0];
    const rawToken = generateRandomToken(32);
    const tokenHash = sha256Hex(rawToken);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query('DELETE FROM password_resets WHERE email = ?', [email]);
      await connection.query(
        `INSERT INTO password_resets (email, token, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
        [email, tokenHash]
      );
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    const emailResult = await emailSender(
      {
        to: email,
        firstName: user.first_name,
        token: rawToken,
      },
      mailOptions
    );

    if (!emailResult.sent) {
      console.warn('[ForgotPassword] Password reset email delivery failed.');
    }
  }

  return {
    ok: true,
    statusCode: 200,
    message: GENERIC_FORGOT_PASSWORD_MESSAGE,
  };
}

async function resetPasswordWithToken(rawToken, newPassword, ipAddress, deps = {}) {
  const { activityLogger = logAuthActivity } = deps;
  const tokenHash = sha256Hex(rawToken);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT pr.id, pr.email, u.user_id, u.first_name, u.last_name, u.user_type, u.status
       FROM password_resets pr
       INNER JOIN users u ON u.email = pr.email
       WHERE pr.token = ?
         AND pr.expires_at > NOW()
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    if (rows.length === 0 || rows[0].status !== 'active') {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Invalid or expired password reset token.',
      };
    }

    const record = rows[0];
    const hashedPassword = await hashPassword(newPassword);

    await connection.query(
      `UPDATE users
       SET password = ?,
           auth_version = auth_version + 1,
           remember_token = NULL,
           remember_token_expiry = NULL,
           updated_at = NOW()
       WHERE user_id = ?`,
      [hashedPassword, record.user_id]
    );

    // Delete all outstanding reset tokens for this email
    await connection.query('DELETE FROM password_resets WHERE email = ?', [record.email]);

    await activityLogger(
      record,
      'password_reset',
      'Password was reset',
      ipAddress,
      connection
    );

    await connection.commit();

    return {
      ok: true,
      statusCode: 200,
      message: 'Password has been reset successfully. You can now log in.',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function changeUserPassword(userId, currentPassword, newPassword, ipAddress, deps = {}) {
  const { activityLogger = logAuthActivity } = deps;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT user_id, first_name, last_name, user_type, password, status
       FROM users
       WHERE user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [userId]
    );

    if (rows.length === 0 || rows[0].status !== 'active') {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 401,
        message: 'Authentication required. Please login.',
      };
    }

    const user = rows[0];
    const isCurrentValid = await verifyPassword(currentPassword, user.password);
    if (!isCurrentValid) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Current password is incorrect.',
      };
    }

    const newHash = await hashPassword(newPassword);

    await connection.query(
      `UPDATE users
       SET password = ?,
           auth_version = auth_version + 1,
           remember_token = NULL,
           remember_token_expiry = NULL,
           updated_at = NOW()
       WHERE user_id = ?`,
      [newHash, user.user_id]
    );

    await activityLogger(
      user,
      'password_change',
      'User changed their password',
      ipAddress,
      connection
    );

    await connection.commit();

    return {
      ok: true,
      statusCode: 200,
      message: 'Password updated successfully. Please log in again with your new password.',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  PUBLIC_REGISTER_ROLES,
  DISPOSABLE_DOMAINS,
  GENERIC_REGISTER_MESSAGE,
  GENERIC_RESEND_MESSAGE,
  GENERIC_FORGOT_PASSWORD_MESSAGE,
  authenticateUser,
  recordLogout,
  registerUser,
  verifyEmailToken,
  resendVerificationEmail,
  requestPasswordReset,
  resetPasswordWithToken,
  changeUserPassword,
};
