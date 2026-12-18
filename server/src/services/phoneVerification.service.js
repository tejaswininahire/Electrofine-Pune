const { pool } = require('../config/db');
const { verifyPassword } = require('../utils/password');
const { generateRandomToken, sha256Hex } = require('../utils/crypto');
const { verifyFirebasePhoneIdToken } = require('../config/firebaseAdmin');
const { normalizePhoneToE164, maskPhoneNumber } = require('../utils/validators');
const { logActivity } = require('./activityLog.service');

const CHALLENGE_TTL_MINUTES = 30;
const OTP_EXPIRY_SECONDS = 300; // 5 minutes
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_RESENDS_PER_CHALLENGE = 5;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

function toEpochMs(val) {
  if (!val) return 0;
  const d = val instanceof Date ? val : new Date(val);
  const t = d.getTime();
  return Number.isNaN(t) ? 0 : t;
}

function computeResendCooldownRemaining(otpSentAt, nowMs = Date.now()) {
  const sentMs = toEpochMs(otpSentAt);
  if (!sentMs) return 0;
  const elapsedSec = Math.floor((nowMs - sentMs) / 1000);
  const rem = RESEND_COOLDOWN_SECONDS - elapsedSec;
  return rem > 0 ? rem : 0;
}

function buildPublicChallengeState(row) {
  const nowMs = Date.now();
  const lockedUntilMs = toEpochMs(row.locked_until);
  const isLocked = lockedUntilMs > nowMs;
  const otpExpiresMs = toEpochMs(row.otp_expires_at);
  const otpActive = Boolean(otpExpiresMs && otpExpiresMs > nowMs);

  return {
    challenge_active: !row.used_at && toEpochMs(row.expires_at) > nowMs,
    phone_verified: Number(row.phone_verified) === 1,
    email_verified: Number(row.is_verified) === 1,
    masked_phone: maskPhoneNumber(row.challenge_phone_e164 || row.user_phone),
    phone_e164: row.challenge_phone_e164 || normalizePhoneToE164(row.user_phone),
    otp_sent: Boolean(row.otp_sent_at),
    otp_active: otpActive,
    otp_expires_at: row.otp_expires_at || null,
    resend_cooldown_seconds: computeResendCooldownRemaining(row.otp_sent_at, nowMs),
    resends_remaining: Math.max(0, MAX_RESENDS_PER_CHALLENGE - Number(row.resend_count || 0)),
    attempts_remaining: Math.max(0, MAX_FAILED_ATTEMPTS - Number(row.failed_attempts || 0)),
    is_locked: isLocked,
    locked_until: isLocked ? row.locked_until : null,
  };
}

async function createMobileVerificationChallenge(connection, userId, phoneE164) {
  const rawToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawToken);

  await connection.query(
    `UPDATE phone_verification_challenges
     SET used_at = COALESCE(used_at, NOW())
     WHERE user_id = ? AND used_at IS NULL`,
    [userId]
  );

  await connection.query(
    `INSERT INTO phone_verification_challenges (
       user_id, token_hash, phone_e164, expires_at
     ) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
    [userId, tokenHash, phoneE164, CHALLENGE_TTL_MINUTES]
  );

  return {
    required: true,
    challenge_token: rawToken,
    masked_phone: maskPhoneNumber(phoneE164),
    phone_e164: phoneE164,
    resend_cooldown_seconds: RESEND_COOLDOWN_SECONDS,
    otp_expiry_seconds: OTP_EXPIRY_SECONDS,
  };
}

async function issueLoginMobileChallenge(user) {
  const phoneE164 =
    user.phone_e164 || normalizePhoneToE164(user.phone || '');
  if (!phoneE164) {
    return {
      required: true,
      challenge_token: null,
      masked_phone: maskPhoneNumber(user.phone || ''),
      phone_e164: null,
      resend_cooldown_seconds: RESEND_COOLDOWN_SECONDS,
      otp_expiry_seconds: OTP_EXPIRY_SECONDS,
    };
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const challenge = await createMobileVerificationChallenge(connection, user.user_id, phoneE164);
    await connection.commit();
    return {
      ...challenge,
      email_verified: Number(user.is_verified) === 1,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function getMobileVerificationSession(rawToken) {
  const tokenHash = sha256Hex(rawToken);
  const [rows] = await pool.query(
    `SELECT c.challenge_id, c.user_id, c.phone_e164 AS challenge_phone_e164,
            c.otp_sent_at, c.otp_expires_at, c.resend_count, c.failed_attempts,
            c.locked_until, c.used_at, c.expires_at,
            u.phone AS user_phone, u.phone_verified, u.is_verified, u.status, u.user_type
     FROM phone_verification_challenges c
     INNER JOIN users u ON u.user_id = c.user_id
     WHERE c.token_hash = ?
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0) {
    return { ok: false, statusCode: 400, message: 'Invalid or expired mobile verification session.' };
  }

  const row = rows[0];
  if (row.used_at || toEpochMs(row.expires_at) <= Date.now()) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Mobile verification session has expired. Please sign in again to continue.',
    };
  }

  if (row.status !== 'active' || row.user_type !== 'individual') {
    return { ok: false, statusCode: 403, message: 'Account is not eligible for mobile OTP verification.' };
  }

  return {
    ok: true,
    statusCode: 200,
    session: buildPublicChallengeState(row),
  };
}

async function requestMobileOtpSlot(rawToken) {
  const tokenHash = sha256Hex(rawToken);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT c.challenge_id, c.user_id, c.phone_e164 AS challenge_phone_e164,
              c.otp_sent_at, c.otp_expires_at, c.resend_count, c.failed_attempts,
              c.locked_until, c.used_at, c.expires_at,
              u.phone AS user_phone, u.phone_verified, u.is_verified, u.status, u.user_type
       FROM phone_verification_challenges c
       INNER JOIN users u ON u.user_id = c.user_id
       WHERE c.token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    if (rows.length === 0 || rows[0].used_at || toEpochMs(rows[0].expires_at) <= Date.now()) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Mobile verification session has expired. Please sign in again to restart.',
      };
    }

    const row = rows[0];
    if (row.status !== 'active' || row.user_type !== 'individual') {
      await connection.rollback();
      return { ok: false, statusCode: 403, message: 'Account is not eligible for mobile OTP verification.' };
    }

    if (Number(row.phone_verified) === 1) {
      await connection.rollback();
      return { ok: false, statusCode: 400, message: 'Mobile number is already verified.' };
    }

    const nowMs = Date.now();
    if (toEpochMs(row.locked_until) > nowMs) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 429,
        message: 'Too many failed verification attempts. Please wait 15 minutes before retrying.',
      };
    }

    if (Number(row.resend_count || 0) >= MAX_RESENDS_PER_CHALLENGE) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 429,
        message: 'Maximum OTP resend limit reached for this session. Please sign in again later.',
      };
    }

    const cooldownLeft = computeResendCooldownRemaining(row.otp_sent_at, nowMs);
    if (cooldownLeft > 0) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 429,
        retryAfterSeconds: cooldownLeft,
        message: `Please wait ${cooldownLeft} seconds before requesting a new OTP.`,
      };
    }

    await connection.query(
      `UPDATE phone_verification_challenges
       SET otp_sent_at = NOW(),
           otp_expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND),
           resend_count = resend_count + 1,
           failed_attempts = 0,
           locked_until = NULL
       WHERE challenge_id = ?`,
      [OTP_EXPIRY_SECONDS, row.challenge_id]
    );

    const [[updated]] = await connection.query(
      `SELECT c.challenge_id, c.user_id, c.phone_e164 AS challenge_phone_e164,
              c.otp_sent_at, c.otp_expires_at, c.resend_count, c.failed_attempts,
              c.locked_until, c.used_at, c.expires_at,
              u.phone AS user_phone, u.phone_verified, u.is_verified, u.status, u.user_type
       FROM phone_verification_challenges c
       INNER JOIN users u ON u.user_id = c.user_id
       WHERE c.challenge_id = ?
       LIMIT 1`,
      [row.challenge_id]
    );

    await connection.commit();
    return {
      ok: true,
      statusCode: 200,
      session: buildPublicChallengeState(updated),
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function incrementFailedAttemptStandalone(challengeId, userRow, ipAddress, activityLogger = logActivity) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE phone_verification_challenges
       SET failed_attempts = failed_attempts + 1,
           locked_until = CASE
             WHEN failed_attempts + 1 >= ? THEN DATE_ADD(NOW(), INTERVAL ? MINUTE)
             ELSE locked_until
           END
       WHERE challenge_id = ?`,
      [MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES, challengeId]
    );
    const [[after]] = await conn.query(
      'SELECT failed_attempts, locked_until FROM phone_verification_challenges WHERE challenge_id = ? LIMIT 1',
      [challengeId]
    );
    if (Number(after?.failed_attempts || 0) >= MAX_FAILED_ATTEMPTS && userRow) {
      await activityLogger(
        userRow,
        'mobile_verification_locked',
        'Mobile OTP verification temporarily locked due to repeated failed attempts',
        ipAddress,
        conn
      );
    }
    await conn.commit();
    return {
      failedAttempts: Number(after?.failed_attempts || 0),
      attemptsRemaining: Math.max(0, MAX_FAILED_ATTEMPTS - Number(after?.failed_attempts || 0)),
      lockedUntil: after?.locked_until || null,
      isLocked: Number(after?.failed_attempts || 0) >= MAX_FAILED_ATTEMPTS,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function recordMobileOtpFailure(rawToken, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;
  const tokenHash = sha256Hex(rawToken);
  const [rows] = await pool.query(
    `SELECT c.challenge_id, c.used_at, c.expires_at, c.locked_until,
            u.user_id, u.first_name, u.last_name, u.user_type
     FROM phone_verification_challenges c
     INNER JOIN users u ON u.user_id = c.user_id
     WHERE c.token_hash = ?
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0 || rows[0].used_at || toEpochMs(rows[0].expires_at) <= Date.now()) {
    return { ok: false, statusCode: 400, message: 'Invalid or expired mobile verification session.' };
  }

  const row = rows[0];
  if (toEpochMs(row.locked_until) > Date.now()) {
    return {
      ok: false,
      statusCode: 429,
      attemptsRemaining: 0,
      message: 'Too many failed verification attempts. Please wait 15 minutes before retrying.',
    };
  }

  const res = await incrementFailedAttemptStandalone(row.challenge_id, row, ipAddress, activityLogger);
  if (res.isLocked) {
    return {
      ok: false,
      statusCode: 429,
      attemptsRemaining: 0,
      lockedUntil: res.lockedUntil,
      message: 'Too many incorrect OTP attempts. Verification is locked for 15 minutes.',
    };
  }

  return {
    ok: true,
    statusCode: 200,
    attemptsRemaining: res.attemptsRemaining,
  };
}

async function confirmMobileOtpVerification(rawToken, firebaseIdToken, ipAddress, deps = {}) {
  const {
    firebaseVerifier = verifyFirebasePhoneIdToken,
    activityLogger = logActivity,
  } = deps;

  const tokenHash = sha256Hex(rawToken);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT c.challenge_id, c.user_id, c.phone_e164 AS challenge_phone_e164,
              c.otp_sent_at, c.otp_expires_at, c.failed_attempts, c.locked_until,
              c.used_at, c.expires_at,
              u.first_name, u.last_name, u.email, u.phone, u.phone_verified, u.is_verified,
              u.user_type, u.status
       FROM phone_verification_challenges c
       INNER JOIN users u ON u.user_id = c.user_id
       WHERE c.token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    if (rows.length === 0 || rows[0].used_at || toEpochMs(rows[0].expires_at) <= Date.now()) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Invalid or expired mobile verification session.',
      };
    }

    const row = rows[0];
    if (row.status !== 'active' || row.user_type !== 'individual') {
      await connection.rollback();
      return { ok: false, statusCode: 403, message: 'Account is not eligible for mobile OTP verification.' };
    }

    if (Number(row.phone_verified) === 1) {
      await connection.rollback();
      return { ok: false, statusCode: 400, message: 'Mobile number is already verified.' };
    }

    const nowMs = Date.now();
    if (toEpochMs(row.locked_until) > nowMs || Number(row.failed_attempts || 0) >= MAX_FAILED_ATTEMPTS) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 429,
        message: 'Too many failed verification attempts. Please wait 15 minutes before retrying.',
      };
    }

    if (row.otp_expires_at && toEpochMs(row.otp_expires_at) <= nowMs) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'OTP has expired. Please request a new OTP.',
      };
    }

    let verifiedPayload;
    try {
      verifiedPayload = await firebaseVerifier(firebaseIdToken);
    } catch (err) {
      await connection.rollback();
      if (err?.code === 'FIREBASE_NOT_CONFIGURED') {
        return {
          ok: false,
          statusCode: 503,
          message:
            'Mobile SMS verification provider is not configured on the server yet. Please contact support.',
        };
      }
      const failState = await incrementFailedAttemptStandalone(
        row.challenge_id,
        row,
        ipAddress,
        activityLogger
      );
      if (failState.isLocked) {
        return {
          ok: false,
          statusCode: 429,
          message: 'Too many failed verification attempts. Verification is locked for 15 minutes.',
        };
      }
      return {
        ok: false,
        statusCode: 400,
        attemptsRemaining: failState.attemptsRemaining,
        message: 'Invalid or expired Firebase verification token. Please verify OTP again.',
      };
    }

    const firebasePhoneE164 = normalizePhoneToE164(verifiedPayload?.phoneNumber || '');
    const expectedPhoneE164 = normalizePhoneToE164(row.challenge_phone_e164 || row.phone || '');
    if (!firebasePhoneE164 || !expectedPhoneE164 || firebasePhoneE164 !== expectedPhoneE164) {
      await connection.rollback();
      const failState = await incrementFailedAttemptStandalone(
        row.challenge_id,
        row,
        ipAddress,
        activityLogger
      );
      await activityLogger(
        row,
        'mobile_verification_mismatch',
        'Mobile verification failed: verified phone did not match registered account phone',
        ipAddress
      ).catch(() => {});
      return {
        ok: false,
        statusCode: failState.isLocked ? 429 : 403,
        attemptsRemaining: failState.attemptsRemaining,
        message: failState.isLocked
          ? 'Too many failed verification attempts. Verification is locked for 15 minutes.'
          : 'Verified phone number does not match the mobile number registered for this account.',
      };
    }

    const [dupVerified] = await connection.query(
      `SELECT user_id
       FROM users
       WHERE phone_e164 = ? AND phone_verified = 1 AND user_id <> ?
       LIMIT 1
       FOR UPDATE`,
      [expectedPhoneE164, row.user_id]
    );
    if (dupVerified.length > 0) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 409,
        message: 'This mobile number is already verified with another account.',
      };
    }

    await connection.query(
      `UPDATE users
       SET phone = ?,
           phone_e164 = ?,
           phone_verified = 1,
           phone_verified_at = NOW()
       WHERE user_id = ?`,
      [expectedPhoneE164, expectedPhoneE164, row.user_id]
    );

    await connection.query(
      `UPDATE phone_verification_challenges
       SET used_at = NOW()
       WHERE challenge_id = ?`,
      [row.challenge_id]
    );

    await activityLogger(
      row,
      'mobile_verification',
      'Individual user verified mobile number via OTP',
      ipAddress,
      connection
    );

    await connection.commit();

    const emailVerified = Number(row.is_verified) === 1;
    return {
      ok: true,
      statusCode: 200,
      phone_verified: true,
      email_verified: emailVerified,
      can_login: true,
      masked_phone: maskPhoneNumber(expectedPhoneE164),
      message: emailVerified
        ? 'Mobile number verified successfully! Your account is active and you can sign in now.'
        : 'Mobile number verified successfully! You can sign in now using your email and password (email verification remains optional).',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function changeMobileNumberForChallenge(rawToken, currentPassword, newRawPhone, ipAddress, deps = {}) {
  const { activityLogger = logActivity } = deps;
  const newPhoneE164 = normalizePhoneToE164(newRawPhone);
  if (!newPhoneE164) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Please enter a valid mobile number (e.g. 9876543210 or +919876543210).',
    };
  }

  const tokenHash = sha256Hex(rawToken);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT c.challenge_id, c.user_id, c.phone_e164 AS challenge_phone_e164,
              c.used_at, c.expires_at,
              u.first_name, u.last_name, u.password, u.phone_verified, u.is_verified,
              u.user_type, u.status
       FROM phone_verification_challenges c
       INNER JOIN users u ON u.user_id = c.user_id
       WHERE c.token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    if (rows.length === 0 || rows[0].used_at || toEpochMs(rows[0].expires_at) <= Date.now()) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: 'Mobile verification session has expired. Please sign in again.',
      };
    }

    const row = rows[0];
    if (row.status !== 'active' || row.user_type !== 'individual') {
      await connection.rollback();
      return { ok: false, statusCode: 403, message: 'Account cannot update mobile number here.' };
    }
    if (Number(row.phone_verified) === 1) {
      await connection.rollback();
      return { ok: false, statusCode: 400, message: 'Mobile number is already verified.' };
    }

    const passwordValid = await verifyPassword(currentPassword, row.password);
    if (!passwordValid) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 401,
        message: 'Account password verification failed. Mobile number was not changed.',
      };
    }

    const [dupVerified] = await connection.query(
      `SELECT user_id
       FROM users
       WHERE phone_e164 = ? AND phone_verified = 1 AND user_id <> ?
       LIMIT 1
       FOR UPDATE`,
      [newPhoneE164, row.user_id]
    );
    if (dupVerified.length > 0) {
      await connection.rollback();
      return {
        ok: false,
        statusCode: 409,
        message: 'This mobile number is already verified with another account.',
      };
    }

    await connection.query(
      `UPDATE users
       SET phone = ?,
           phone_e164 = ?,
           phone_verified = 0,
           phone_verified_at = NULL
       WHERE user_id = ?`,
      [newPhoneE164, newPhoneE164, row.user_id]
    );

    await connection.query(
      `UPDATE phone_verification_challenges
       SET phone_e164 = ?,
           otp_sent_at = NULL,
           otp_expires_at = NULL,
           failed_attempts = 0,
           locked_until = NULL
       WHERE challenge_id = ?`,
      [newPhoneE164, row.challenge_id]
    );

    await activityLogger(
      row,
      'mobile_number_changed',
      'Unverified individual user updated mobile number before OTP completion',
      ipAddress,
      connection
    );

    const [[updated]] = await connection.query(
      `SELECT c.challenge_id, c.user_id, c.phone_e164 AS challenge_phone_e164,
              c.otp_sent_at, c.otp_expires_at, c.resend_count, c.failed_attempts,
              c.locked_until, c.used_at, c.expires_at,
              u.phone AS user_phone, u.phone_verified, u.is_verified, u.status, u.user_type
       FROM phone_verification_challenges c
       INNER JOIN users u ON u.user_id = c.user_id
       WHERE c.challenge_id = ?
       LIMIT 1`,
      [row.challenge_id]
    );

    await connection.commit();

    return {
      ok: true,
      statusCode: 200,
      session: buildPublicChallengeState(updated),
      message: 'Mobile number updated. Please request and verify an OTP for the new number.',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  CHALLENGE_TTL_MINUTES,
  OTP_EXPIRY_SECONDS,
  RESEND_COOLDOWN_SECONDS,
  MAX_RESENDS_PER_CHALLENGE,
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MINUTES,
  createMobileVerificationChallenge,
  issueLoginMobileChallenge,
  getMobileVerificationSession,
  requestMobileOtpSlot,
  recordMobileOtpFailure,
  confirmMobileOtpVerification,
  changeMobileNumberForChallenge,
};
