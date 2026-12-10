const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const REQUIRED_DB_VARS = ['DB_HOST', 'DB_USER', 'DB_NAME'];
const REQUIRED_APP_VARS = ['DB_HOST', 'DB_USER', 'DB_NAME', 'SESSION_SECRET'];
const REQUIRED_SMTP_VARS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];

function getMissingEnvVars(vars = REQUIRED_DB_VARS) {
  return vars.filter((key) => {
    const val = process.env[key];
    return val === undefined || String(val).trim() === '';
  });
}

function parseSmtpSecure(rawValue, port) {
  const normalized = String(rawValue || '').trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'ssl') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'tls') {
    return false;
  }
  return Number(port) === 465;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const smtpPort = Number(process.env.SMTP_PORT) || 587;

const env = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/+$/, ''),
  trustProxy: nodeEnv === 'production' ? 1 : 0,
  db: {
    host: process.env.DB_HOST || '',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || '',
  },
  sessionSecret: process.env.SESSION_SECRET || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: smtpPort,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    secure: parseSmtpSecure(process.env.SMTP_SECURE, smtpPort),
    from: process.env.SMTP_FROM || '',
    fromName: process.env.SMTP_FROM_NAME || 'Electrofine',
  },
};

function isValidPort(rawValue) {
  if (rawValue === undefined || String(rawValue).trim() === '') {
    return true;
  }
  const num = Number(rawValue);
  return Number.isInteger(num) && num >= 1 && num <= 65535;
}

function isValidOrigin(origin) {
  if (!origin || origin === '*') {
    return false;
  }
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateStartupEnv() {
  const errors = [];
  const warnings = [];
  const missingVars = getMissingEnvVars(REQUIRED_APP_VARS);

  if (missingVars.length > 0) {
    errors.push(
      `Missing required environment variable(s): ${missingVars.join(', ')}. Copy server/.env.example to server/.env and configure them.`
    );
  }

  if (process.env.SESSION_SECRET && String(process.env.SESSION_SECRET).trim().length < 16) {
    errors.push('SESSION_SECRET must be at least 16 characters long.');
  }

  if (process.env.SESSION_SECRET === 'change_me_to_a_long_random_string') {
    if (nodeEnv === 'production') {
      errors.push('SESSION_SECRET must not use the example placeholder in production.');
    } else {
      warnings.push('SESSION_SECRET is using the placeholder value from .env.example.');
    }
  }

  if (!isValidPort(process.env.PORT)) {
    errors.push(`Invalid PORT value "${process.env.PORT}". Must be an integer between 1 and 65535.`);
  }

  if (!isValidPort(process.env.DB_PORT)) {
    errors.push(
      `Invalid DB_PORT value "${process.env.DB_PORT}". Must be an integer between 1 and 65535.`
    );
  }

  if (!isValidOrigin(env.clientOrigin)) {
    errors.push(
      `Invalid CLIENT_ORIGIN "${env.clientOrigin}". Must be an explicit http:// or https:// origin (wildcards are not allowed with credentials).`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

module.exports = {
  env,
  REQUIRED_DB_VARS,
  REQUIRED_APP_VARS,
  REQUIRED_SMTP_VARS,
  getMissingEnvVars,
  validateStartupEnv,
};
