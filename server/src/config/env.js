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

function parseBooleanFlag(rawValue, fallback = false) {
  const normalized = String(rawValue ?? '').trim().toLowerCase();
  if (!normalized) return fallback;
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

function parseTrustProxy(rawValue, runtimeEnv) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) return runtimeEnv === 'production' ? 1 : 0;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return parseBooleanFlag(trimmed, runtimeEnv === 'production' ? 1 : 0) ? 1 : 0;
}

function parseCookieSameSite(rawValue) {
  const normalized = String(rawValue ?? '').trim().toLowerCase();
  if (!normalized) return 'lax';
  if (normalized === 'lax' || normalized === 'strict' || normalized === 'none') {
    return normalized;
  }
  return null;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const smtpPort = Number(process.env.SMTP_PORT) || 587;
const resolvedClientOrigin = (
  process.env.CLIENT_ORIGIN ||
  process.env.FRONTEND_URL ||
  'http://localhost:5173'
).replace(/\/+$/, '');

const env = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  clientOrigin: resolvedClientOrigin,
  frontendUrl: resolvedClientOrigin,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY, nodeEnv),
  cookie: {
    sameSite: parseCookieSameSite(process.env.COOKIE_SAME_SITE) || 'lax',
    domain: String(process.env.COOKIE_DOMAIN || '').trim() || undefined,
  },
  db: {
    host: process.env.DB_HOST || '',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || '',
    ssl: parseBooleanFlag(process.env.DB_SSL, false),
    sslRejectUnauthorized: parseBooleanFlag(process.env.DB_SSL_REJECT_UNAUTHORIZED, true),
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
  firebase: {
    projectId: String(process.env.FIREBASE_PROJECT_ID || '').trim(),
    clientEmail: String(process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
    privateKey: String(process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim(),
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

function isLocalhostHostname(hostname) {
  const lower = String(hostname || '').trim().toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '0.0.0.0';
}

function validateStartupEnv() {
  const runtimeNodeEnv = process.env.NODE_ENV || nodeEnv;
  const errors = [];
  const warnings = [];
  const missingVars = getMissingEnvVars(REQUIRED_APP_VARS);
  const missingSmtpVars = getMissingEnvVars(REQUIRED_SMTP_VARS);

  if (missingSmtpVars.length > 0) {
    warnings.push(
      `Incomplete SMTP configuration (${missingSmtpVars.join(', ')}). Verification and password-reset emails will fail until configured.`
    );
  }

  const missingFirebaseVars = getMissingEnvVars([
    'FIREBASE_PROJECT_ID',
    'FIREBASE_CLIENT_EMAIL',
    'FIREBASE_PRIVATE_KEY',
  ]);
  if (missingFirebaseVars.length > 0) {
    warnings.push(
      `Incomplete Firebase Admin configuration (${missingFirebaseVars.join(', ')}). Live mobile OTP verification will require Firebase service-account credentials.`
    );
  }

  if (missingVars.length > 0) {
    errors.push(
      `Missing required environment variable(s): ${missingVars.join(', ')}. Copy server/.env.example to server/.env and configure them.`
    );
  }

  if (process.env.SESSION_SECRET && String(process.env.SESSION_SECRET).trim().length < 16) {
    errors.push('SESSION_SECRET must be at least 16 characters long.');
  }

  if (process.env.SESSION_SECRET === 'change_me_to_a_long_random_string') {
    if (runtimeNodeEnv === 'production') {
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

  const explicitOrigin = String(
    process.env.CLIENT_ORIGIN || process.env.FRONTEND_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const originToValidate = explicitOrigin || env.clientOrigin;

  if (runtimeNodeEnv === 'production' && !explicitOrigin) {
    errors.push('CLIENT_ORIGIN (or FRONTEND_URL) must be explicitly configured in production.');
  } else if (!isValidOrigin(originToValidate)) {
    errors.push(
      `Invalid CLIENT_ORIGIN "${originToValidate}". Must be an explicit http:// or https:// origin (wildcards are not allowed with credentials).`
    );
  } else if (runtimeNodeEnv === 'production') {
    const parsedOrigin = new URL(originToValidate);
    if (isLocalhostHostname(parsedOrigin.hostname)) {
      errors.push(
        `CLIENT_ORIGIN "${originToValidate}" must not point to localhost or loopback in production.`
      );
    }
  }

  if (process.env.COOKIE_SAME_SITE && !parseCookieSameSite(process.env.COOKIE_SAME_SITE)) {
    errors.push(
      `Invalid COOKIE_SAME_SITE "${process.env.COOKIE_SAME_SITE}". Must be 'lax', 'strict', or 'none'.`
    );
  } else if (
    parseCookieSameSite(process.env.COOKIE_SAME_SITE) === 'none' &&
    runtimeNodeEnv === 'production' &&
    originToValidate.startsWith('http://')
  ) {
    warnings.push(
      'COOKIE_SAME_SITE=none requires HTTPS in production browsers; ensure CLIENT_ORIGIN and backend TLS use https://.'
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
  parseCookieSameSite,
};
