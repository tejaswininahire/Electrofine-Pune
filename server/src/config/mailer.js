const nodemailer = require('nodemailer');
const { env, REQUIRED_SMTP_VARS, getMissingEnvVars } = require('./env');

function validateSmtpConfig(smtpConfig = env.smtp) {
  const missingVars = REQUIRED_SMTP_VARS.filter((key) => {
    const map = {
      SMTP_HOST: smtpConfig.host,
      SMTP_PORT: smtpConfig.port,
      SMTP_USER: smtpConfig.user,
      SMTP_PASS: smtpConfig.pass,
      SMTP_FROM: smtpConfig.from,
    };
    const val = map[key];
    return val === undefined || val === null || String(val).trim() === '';
  });

  if (missingVars.length > 0) {
    return {
      valid: false,
      missingVars,
      errorCode: 'MISSING_SMTP_CONFIG',
    };
  }

  const port = Number(smtpConfig.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      valid: false,
      missingVars: [],
      errorCode: 'INVALID_SMTP_PORT',
    };
  }

  return { valid: true, missingVars: [] };
}

function createTransporter(smtpConfig = env.smtp) {
  const validation = validateSmtpConfig(smtpConfig);
  if (!validation.valid) {
    const err = new Error('SMTP configuration is incomplete or invalid.');
    err.code = validation.errorCode;
    err.missingVars = validation.missingVars;
    throw err;
  }

  const port = Number(smtpConfig.port);
  return nodemailer.createTransport({
    host: smtpConfig.host,
    port,
    secure: Boolean(smtpConfig.secure),
    requireTLS: !smtpConfig.secure && port === 587,
    connectionTimeout: Number(smtpConfig.connectionTimeout) || 10000,
    greetingTimeout: Number(smtpConfig.greetingTimeout) || 10000,
    socketTimeout: Number(smtpConfig.socketTimeout) || 15000,
    tls: { minVersion: 'TLSv1.2' },
    auth: {
      user: smtpConfig.user,
      pass: smtpConfig.pass,
    },
  });
}

async function verifySmtpConnection(transporterOverride = null) {
  try {
    const transporter = transporterOverride || createTransporter();
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorCode: err.code || 'SMTP_VERIFY_FAILED',
      missingVars: err.missingVars || getMissingEnvVars(REQUIRED_SMTP_VARS),
    };
  }
}

module.exports = {
  validateSmtpConfig,
  createTransporter,
  verifySmtpConnection,
};
