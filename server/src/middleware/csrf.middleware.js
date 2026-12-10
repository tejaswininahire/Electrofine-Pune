const crypto = require('crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

function ensureCsrfToken(req) {
  if (!req.session) {
    throw new Error('Session middleware must be initialized before CSRF token generation.');
  }
  if (!req.session.csrfToken) {
    req.session.csrfToken = generateCsrfToken();
  }
  return req.session.csrfToken;
}

function rotateCsrfToken(req) {
  if (!req.session) {
    throw new Error('Session middleware must be initialized before CSRF token rotation.');
  }
  req.session.csrfToken = generateCsrfToken();
  return req.session.csrfToken;
}

function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const headerToken = req.get('X-CSRF-Token');
  const sessionToken = req.session?.csrfToken;

  if (!headerToken || !sessionToken || !timingSafeEqualStrings(headerToken, sessionToken)) {
    return res.status(403).json({
      status: 'error',
      message: 'CSRF validation failed. Invalid or missing CSRF token.',
    });
  }

  return next();
}

module.exports = {
  generateCsrfToken,
  ensureCsrfToken,
  rotateCsrfToken,
  csrfProtection,
};
