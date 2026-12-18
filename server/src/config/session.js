const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const { env } = require('./env');
const { pool } = require('./db');

const MySQLStore = MySQLStoreFactory(session);

const SESSION_COOKIE_NAME = 'electrofine.sid';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

const activeSessionStores = new Set();
const expirationTimers = new Map();

function createSessionMiddleware() {
  if (!env.sessionSecret || env.sessionSecret.trim().length < 16) {
    throw new Error(
      'SESSION_SECRET environment variable must be configured (at least 16 characters).'
    );
  }

  // Disable express-mysql-session's internal timer because its setInterval leaves
  // clearExpiredSessions() promise rejections unhandled; manage cleanup safely below.
  const sessionStore = new MySQLStore(
    {
      createDatabaseTable: false,
      clearExpired: false,
      checkExpirationInterval: SESSION_CLEANUP_INTERVAL_MS,
      expiration: SESSION_TTL_MS,
    },
    pool
  );
  if (typeof sessionStore.on === 'function') {
    sessionStore.on('error', (err) => {
      console.error('[SessionStore] MySQL session store error:', err.code || err.message);
    });
  }
  if (typeof sessionStore.clearExpiredSessions === 'function') {
    const cleanupTimer = setInterval(() => {
      sessionStore.clearExpiredSessions().catch((err) => {
        console.error(
          '[SessionStore] Expired session cleanup error:',
          err?.code || err?.message || err
        );
      });
    }, SESSION_CLEANUP_INTERVAL_MS);
    if (typeof cleanupTimer.unref === 'function') {
      cleanupTimer.unref();
    }
    expirationTimers.set(sessionStore, cleanupTimer);
  }
  activeSessionStores.add(sessionStore);

  const cookieSameSite = env.cookie?.sameSite || 'lax';
  const cookieSecure = env.nodeEnv === 'production' || cookieSameSite === 'none';

  return session({
    name: SESSION_COOKIE_NAME,
    secret: env.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    proxy: Boolean(env.trustProxy) || env.nodeEnv === 'production',
    cookie: {
      httpOnly: true,
      sameSite: cookieSameSite,
      secure: cookieSecure,
      ...(env.cookie?.domain ? { domain: env.cookie.domain } : {}),
      maxAge: SESSION_TTL_MS,
    },
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function destroySession(req, res) {
  const cookieSameSite = env.cookie?.sameSite || 'lax';
  const cookieSecure = env.nodeEnv === 'production' || cookieSameSite === 'none';
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (res) {
        res.clearCookie(SESSION_COOKIE_NAME, {
          httpOnly: true,
          sameSite: cookieSameSite,
          secure: cookieSecure,
          ...(env.cookie?.domain ? { domain: env.cookie.domain } : {}),
          path: '/',
        });
      }
      if (err) return reject(err);
      resolve();
    });
  });
}

async function closeSessionStore() {
  for (const store of activeSessionStores) {
    const timer = expirationTimers.get(store);
    if (timer) {
      clearInterval(timer);
      expirationTimers.delete(store);
    }
    if (store && typeof store.close === 'function') {
      await store.close();
    }
  }
  activeSessionStores.clear();
}

module.exports = {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  createSessionMiddleware,
  regenerateSession,
  destroySession,
  closeSessionStore,
};
