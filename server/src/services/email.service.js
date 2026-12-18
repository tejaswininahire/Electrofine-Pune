const { env } = require('../config/env');
const { createTransporter } = require('../config/mailer');
const {
  buildVerificationLink,
  renderVerificationEmail,
} = require('../templates/emails/verifyEmail');
const {
  buildPasswordResetLink,
  renderPasswordResetEmail,
} = require('../templates/emails/resetPassword');
const { renderPickupScheduleEmail } = require('../templates/emails/pickupSchedule');
const {
  buildStaffSetupLink,
  renderStaffSetupEmail,
} = require('../templates/emails/staffSetup');

function formatFromAddress(smtpConfig = env.smtp) {
  const fromName = String(smtpConfig.fromName || 'Electrofine').replace(/["\r\n]/g, '');
  const fromEmail = String(smtpConfig.from || '').trim();
  return fromName ? `"${fromName}" <${fromEmail}>` : fromEmail;
}

async function sendMailSafely(mailOptions, { transporter = null, smtpConfig = env.smtp } = {}) {
  try {
    const activeTransporter = transporter || createTransporter(smtpConfig);
    const info = await activeTransporter.sendMail({
      from: formatFromAddress(smtpConfig),
      ...mailOptions,
    });
    const accepted = Array.isArray(info?.accepted) ? info.accepted : [];
    const rejected = Array.isArray(info?.rejected) ? info.rejected : [];
    if (rejected.length > 0 && accepted.length === 0) {
      console.error(
        `[Email] Recipient delivery rejected (rejected=${rejected.length}).`
      );
      return {
        sent: false,
        errorCode: 'EMAIL_SEND_FAILED',
      };
    }
    return {
      sent: true,
      messageId: info?.messageId || null,
    };
  } catch (err) {
    // Log only non-sensitive error metadata; never expose SMTP credentials or internal error details to callers
    console.error(
      '[Email] Send failed:',
      err.code || err.responseCode || 'EMAIL_ERROR',
      err.command ? `(command=${err.command})` : ''
    );
    return {
      sent: false,
      errorCode: 'EMAIL_SEND_FAILED',
    };
  }
}

async function sendVerificationEmail({ to, firstName, token }, options = {}) {
  const origin = options.clientOrigin || env.clientOrigin;
  const verificationUrl = buildVerificationLink(origin, token);
  const { subject, html, text } = renderVerificationEmail({
    firstName,
    verificationUrl,
    expiryHours: 24,
  });

  return sendMailSafely({ to, subject, html, text }, options);
}

async function sendPasswordResetEmail({ to, firstName, token }, options = {}) {
  const origin = options.clientOrigin || env.clientOrigin;
  const resetUrl = buildPasswordResetLink(origin, token);
  const { subject, html, text } = renderPasswordResetEmail({
    firstName,
    resetUrl,
    expiryHours: 1,
  });

  return sendMailSafely({ to, subject, html, text }, options);
}

async function sendPickupScheduleEmail({ to, request, overrides = {} }, options = {}) {
  const { subject, html, text } = renderPickupScheduleEmail({ request, overrides });
  return sendMailSafely({ to, subject, html, text }, options);
}

async function sendStaffSetupEmail({ to, firstName, role, token }, options = {}) {
  const origin = options.clientOrigin || env.clientOrigin;
  const setupUrl = buildStaffSetupLink(origin, token);
  const { subject, html, text } = renderStaffSetupEmail({
    firstName,
    role,
    setupUrl,
    expiryHours: 1,
  });

  return sendMailSafely({ to, subject, html, text }, options);
}

module.exports = {
  formatFromAddress,
  sendMailSafely,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendPickupScheduleEmail,
  sendStaffSetupEmail,
};
