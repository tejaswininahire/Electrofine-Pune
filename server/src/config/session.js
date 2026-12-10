const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const { env } = require('./env');
const { pool } = require('./db');

const MySQLStore = MySQLStoreFactory(session);

const SESSION_COOKIE_NAME = 'electrofine.sid';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const activeSessionStores = new Set();

function createSessionMiddleware() {
  if (!env.sessionSecret || env.sessionSecret.trim().length < 16) {
    throw new Error(
      'SESSION_SECRET environment variable must be configured (at least 16 characters).'
    );
  }

  const sessionStore = new MySQLStore(
    {
      createDatabaseTable: false,
      clearExpired: true,
      checkExpirationInterval: 15 * 60 * 1000,
      expiration: SESSION_TTL_MS,
    },
    pool
  );
  if (typeof sessionStore.on === 'function') {
    sessionStore.on('error', (err) => {
      console.error('[SessionStore] MySQL session store error:', err.code || err.message);
    });
  }
  activeSessionStores.add(sessionStore);

  return session({
    name: SESSION_COOKIE_NAME,
    secret: env.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    proxy: env.nodeEnv === 'production',
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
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
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (res) {
        res.clearCookie(SESSION_COOKIE_NAME, {
          httpOnly: true,
          sameSite: 'lax',
          secure: env.nodeEnv === 'production',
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
