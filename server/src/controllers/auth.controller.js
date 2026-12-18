const { regenerateSession, destroySession } = require('../config/session');
const { ensureCsrfToken, rotateCsrfToken } = require('../middleware/csrf.middleware');
const {
  PUBLIC_REGISTER_ROLES,
  authenticateUser,
  recordLogout,
  registerUser,
  verifyEmailToken,
  resendVerificationEmail,
  requestPasswordReset,
  resetPasswordWithToken,
  changeUserPassword,
} = require('../services/auth.service');
const {
  getMobileVerificationSession,
  requestMobileOtpSlot,
  recordMobileOtpFailure,
  confirmMobileOtpVerification,
  changeMobileNumberForChallenge,
} = require('../services/phoneVerification.service');
const { normalizePhoneToE164 } = require('../utils/validators');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const CHALLENGE_TOKEN_REGEX = /^[a-f0-9]{64}$/i;
const MAX_PASSWORD_BYTES = 72;
const PASSWORD_POLICY_MSG =
  'Password must be 8–72 characters (max 72 bytes) and include uppercase, lowercase, number, and special character';

function isStrongPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    Buffer.byteLength(password, 'utf8') <= MAX_PASSWORD_BYTES &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

function isTermsAccepted(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

function getCsrf(req, res, next) {
  try {
    const csrfToken = ensureCsrfToken(req);
    req.session.save((err) => {
      if (err) return next(err);
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({
        status: 'success',
        csrfToken,
      });
    });
  } catch (err) {
    return next(err);
  }
}

async function register(req, res, next) {
  try {
    const body = req.body || {};
    const first_name = typeof body.first_name === 'string' ? body.first_name.trim() : '';
    const last_name = typeof body.last_name === 'string' ? body.last_name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirm_password =
      typeof body.confirm_password === 'string' ? body.confirm_password : '';
    const rawUserType = typeof body.user_type === 'string' ? body.user_type.trim().toLowerCase() : '';
    const user_type = rawUserType === '' ? 'individual' : rawUserType;

    const errors = [];
    if (!first_name || first_name.length > 100) errors.push('First name is required');
    if (!last_name || last_name.length > 100) errors.push('Last name is required');
    if (!email || !EMAIL_REGEX.test(email) || email.length > 255) {
      errors.push('Valid email is required');
    }
    if (!phone || !PHONE_REGEX.test(phone)) errors.push('Valid phone number is required (7-20 characters)');
    if (!isStrongPassword(password)) errors.push(PASSWORD_POLICY_MSG);
    if (password !== confirm_password) errors.push('Passwords do not match');
    if (!isTermsAccepted(body.terms)) errors.push('You must agree to Terms of Service');
    if (!PUBLIC_REGISTER_ROLES.includes(user_type)) {
      errors.push('Invalid account type selected');
    } else if (user_type === 'individual' && !normalizePhoneToE164(phone)) {
      errors.push(
        'Please enter a valid mobile number (e.g. 9876543210 or +919876543210)'
      );
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const result = await registerUser(
      { first_name, last_name, email, phone, password, user_type },
      req.ip,
      req.app.locals.registerDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    if (result.statusCode === 202 || result.emailDispatched === false) {
      return res.status(202).json({
        status: 'warning',
        email_dispatched: false,
        message: result.message,
        ...(result.mobileVerification ? { mobile_verification: result.mobileVerification } : {}),
      });
    }

    return res.status(result.statusCode).json({
      status: 'success',
      email_dispatched: true,
      message: result.message,
      ...(result.mobileVerification ? { mobile_verification: result.mobileVerification } : {}),
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyEmail(req, res, next) {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken || !/^[a-f0-9]{64}$/i.test(rawToken)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid or missing verification token.',
      });
    }

    const result = await verifyEmailToken(
      rawToken,
      req.ip,
      req.app.locals.verifyDeps || {}
    );

    return res.status(result.statusCode).json({
      status: result.ok ? 'success' : 'error',
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

async function resendVerification(req, res, next) {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !EMAIL_REGEX.test(email) || email.length > 255) {
      return res.status(400).json({
        status: 'error',
        message: 'Valid email address is required.',
      });
    }

    const result = await resendVerificationEmail(
      email,
      req.app.locals.resendDeps || req.app.locals.registerDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(result.statusCode).json({
      status: 'success',
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !EMAIL_REGEX.test(email) || email.length > 255) {
      return res.status(400).json({
        status: 'error',
        message: 'Valid email address is required.',
      });
    }

    const result = await requestPasswordReset(
      email,
      req.app.locals.forgotPasswordDeps || {}
    );

    return res.status(result.statusCode).json({
      status: 'success',
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const body = req.body || {};
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string'
        ? body.confirmPassword
        : typeof body.confirm_password === 'string'
          ? body.confirm_password
          : '';

    const errors = [];
    if (!rawToken || !/^[a-f0-9]{64}$/i.test(rawToken)) {
      errors.push('Invalid or missing password reset token');
    }
    if (!isStrongPassword(password)) {
      errors.push(PASSWORD_POLICY_MSG);
    }
    if (password !== confirmPassword) {
      errors.push('Passwords do not match');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const result = await resetPasswordWithToken(
      rawToken,
      password,
      req.ip,
      req.app.locals.resetPasswordDeps || {}
    );

    return res.status(result.statusCode).json({
      status: result.ok ? 'success' : 'error',
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;

    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    const password = typeof rawPassword === 'string' ? rawPassword : '';

    if (!email || !EMAIL_REGEX.test(email) || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Valid email and password are required.',
      });
    }

    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password.',
      });
    }

    const result = await authenticateUser(email, password, req.ip);
    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
        ...(result.code ? { code: result.code } : {}),
        ...(result.verificationOptions ? { verification_options: result.verificationOptions } : {}),
        ...(result.mobileVerification ? { mobile_verification: result.mobileVerification } : {}),
      });
    }

    await regenerateSession(req);
    req.session.userId = result.user.user_id;
    req.session.userType = result.user.user_type;
    req.session.authVersion = result.authVersion;
    const csrfToken = rotateCsrfToken(req);

    await new Promise((resolve, reject) => {
      req.session.save((err) => (err ? reject(err) : resolve()));
    });

    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      status: 'success',
      message: 'Login successful.',
      csrfToken,
      user: result.user,
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    await recordLogout(req.user, req.ip);
    await destroySession(req, res);
    return res.status(200).json({
      status: 'success',
      message: 'Logged out successfully.',
    });
  } catch (err) {
    return next(err);
  }
}

function getMe(req, res, next) {
  try {
    const csrfToken = ensureCsrfToken(req);
    req.session.save((err) => {
      if (err) return next(err);
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({
        status: 'success',
        user: req.user,
        csrfToken,
      });
    });
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const body = req.body || {};
    const currentPassword =
      typeof body.currentPassword === 'string'
        ? body.currentPassword
        : typeof body.current_password === 'string'
          ? body.current_password
          : '';
    const newPassword =
      typeof body.newPassword === 'string'
        ? body.newPassword
        : typeof body.new_password === 'string'
          ? body.new_password
          : '';
    const confirmNewPassword =
      typeof body.confirmNewPassword === 'string'
        ? body.confirmNewPassword
        : typeof body.confirm_new_password === 'string'
          ? body.confirm_new_password
          : typeof body.confirm_password === 'string'
            ? body.confirm_password
            : '';

    const errors = [];
    if (!currentPassword) errors.push('Current password is required');
    if (!isStrongPassword(newPassword)) errors.push(PASSWORD_POLICY_MSG);
    if (newPassword !== confirmNewPassword) errors.push('New passwords do not match');
    if (currentPassword && newPassword && currentPassword === newPassword) {
      errors.push('New password must be different from current password');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const result = await changeUserPassword(
      req.user.user_id,
      currentPassword,
      newPassword,
      req.ip,
      req.app.locals.changePasswordDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    await destroySession(req, res);

    return res.status(200).json({
      status: 'success',
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

function readValidChallengeToken(body) {
  const token = typeof body?.challenge_token === 'string' ? body.challenge_token.trim() : '';
  return CHALLENGE_TOKEN_REGEX.test(token) ? token : null;
}

async function getMobileSession(req, res, next) {
  try {
    const token = readValidChallengeToken(req.body);
    if (!token) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid or missing mobile verification session token.',
      });
    }
    const result = await getMobileVerificationSession(token);
    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }
    return res.status(200).json({
      status: 'success',
      session: result.session,
    });
  } catch (err) {
    return next(err);
  }
}

async function requestMobileOtp(req, res, next) {
  try {
    const token = readValidChallengeToken(req.body);
    if (!token) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid or missing mobile verification session token.',
      });
    }
    const result = await requestMobileOtpSlot(token);
    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
        ...(result.retryAfterSeconds ? { retry_after_seconds: result.retryAfterSeconds } : {}),
      });
    }
    return res.status(200).json({
      status: 'success',
      session: result.session,
    });
  } catch (err) {
    return next(err);
  }
}

async function reportMobileOtpFailure(req, res, next) {
  try {
    const token = readValidChallengeToken(req.body);
    if (!token) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid or missing mobile verification session token.',
      });
    }
    const result = await recordMobileOtpFailure(
      token,
      req.ip,
      req.app.locals.mobileVerifyDeps || {}
    );
    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
        ...(result.attemptsRemaining !== undefined
          ? { attempts_remaining: result.attemptsRemaining }
          : {}),
      });
    }
    return res.status(200).json({
      status: 'success',
      attempts_remaining: result.attemptsRemaining,
    });
  } catch (err) {
    return next(err);
  }
}

async function confirmMobileOtp(req, res, next) {
  try {
    const token = readValidChallengeToken(req.body);
    const firebaseIdToken =
      typeof req.body?.firebase_id_token === 'string' ? req.body.firebase_id_token.trim() : '';

    if (!token) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid or missing mobile verification session token.',
      });
    }
    if (!firebaseIdToken) {
      return res.status(400).json({
        status: 'error',
        message: 'Firebase verification ID token is required.',
      });
    }

    const result = await confirmMobileOtpVerification(
      token,
      firebaseIdToken,
      req.ip,
      req.app.locals.mobileVerifyDeps || {}
    );
    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
        ...(result.attemptsRemaining !== undefined
          ? { attempts_remaining: result.attemptsRemaining }
          : {}),
      });
    }
    return res.status(200).json({
      status: 'success',
      phone_verified: result.phone_verified,
      email_verified: result.email_verified,
      can_login: result.can_login,
      masked_phone: result.masked_phone,
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

async function changeMobilePhone(req, res, next) {
  try {
    const token = readValidChallengeToken(req.body);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const newPhone = typeof req.body?.new_phone === 'string' ? req.body.new_phone.trim() : '';

    if (!token) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid or missing mobile verification session token.',
      });
    }
    if (!password) {
      return res.status(400).json({
        status: 'error',
        message: 'Your account password is required to change the mobile number.',
      });
    }
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
      return res.status(401).json({
        status: 'error',
        message: 'Account password verification failed.',
      });
    }
    if (!newPhone || !normalizePhoneToE164(newPhone)) {
      return res.status(400).json({
        status: 'error',
        message: 'Please enter a valid mobile number (e.g. 9876543210 or +919876543210).',
      });
    }

    const result = await changeMobileNumberForChallenge(
      token,
      password,
      newPhone,
      req.ip,
      req.app.locals.mobileVerifyDeps || {}
    );
    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }
    return res.status(200).json({
      status: 'success',
      session: result.session,
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCsrf,
  register,
  verifyEmail,
  resendVerification,
  getMobileSession,
  requestMobileOtp,
  reportMobileOtpFailure,
  confirmMobileOtp,
  changeMobilePhone,
  forgotPassword,
  resetPassword,
  changePassword,
  login,
  logout,
  getMe,
};
