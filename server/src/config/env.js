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

module.exports = {
  env,
  REQUIRED_DB_VARS,
  REQUIRED_APP_VARS,
  REQUIRED_SMTP_VARS,
  getMissingEnvVars,
};
