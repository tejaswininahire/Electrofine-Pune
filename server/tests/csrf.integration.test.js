const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const {
  SESSION_COOKIE_NAME,
  createSessionMiddleware,
  regenerateSession,
  closeSessionStore,
} = require('../src/config/session');
const { csrfProtection, rotateCsrfToken } = require('../src/middleware/csrf.middleware');
const authRoutes = require('../src/routes/auth.routes');

describe('Stage 3 CSRF Protection Integration Tests', () => {
  let appServer;
  let appBaseUrl;

  let rotationServer;
  let rotationBaseUrl;
  const createdSessionIds = new Set();

  function trackSessionFromResponse(res) {
    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : [res.headers.get('set-cookie')].filter(Boolean);
    for (const header of setCookies) {
      const cookiePair = header.split(';')[0];
      const eqIdx = cookiePair.indexOf('=');
      if (eqIdx === -1) continue;
      const rawVal = decodeURIComponent(cookiePair.slice(eqIdx + 1));
      if (rawVal.startsWith('s:')) {
        const dotIdx = rawVal.indexOf('.', 2);
        const sid = dotIdx !== -1 ? rawVal.slice(2, dotIdx) : rawVal.slice(2);
        if (sid) createdSessionIds.add(sid);
      }
    }
    return res;
  }

  async function trackedFetch(url, options) {
    const res = await globalThis.fetch(url, options);
    return trackSessionFromResponse(res);
  }

  before(async () => {
    appServer = http.createServer(app);
    await new Promise((resolve) => appServer.listen(0, resolve));
    appBaseUrl = `http://localhost:${appServer.address().port}`;

    // Secondary server using the exact same session & CSRF middleware stack
    // to verify 200 OK handler execution and full session-regeneration rotation.
    const rotationApp = express();
    rotationApp.use(express.json());
    rotationApp.use(createSessionMiddleware());
    rotationApp.use('/api', csrfProtection);
    rotationApp.use('/api/auth', authRoutes);
    rotationApp.post('/api/probe', (req, res) => {
      res.status(200).json({ status: 'success', ok: true });
    });
    rotationApp.post('/api/simulate-login', async (req, res, next) => {
      try {
        await regenerateSession(req);
        const newToken = rotateCsrfToken(req);
        await new Promise((resolve, reject) =>
          req.session.save((err) => (err ? reject(err) : resolve()))
        );
        res.status(200).json({ status: 'success', csrfToken: newToken });
      } catch (err) {
        next(err);
      }
    });

    rotationServer = http.createServer(rotationApp);
    await new Promise((resolve) => rotationServer.listen(0, resolve));
    rotationBaseUrl = `http://localhost:${rotationServer.address().port}`;
  });

  after(async () => {
    if (createdSessionIds.size > 0) {
      await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [
        Array.from(createdSessionIds),
      ]);
    }
    appServer.closeAllConnections();
    rotationServer.closeAllConnections();
    await new Promise((resolve) => appServer.close(resolve));
    await new Promise((resolve) => rotationServer.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  it('GET /api/auth/csrf returns a 64-hex token and sets HttpOnly SameSite=Lax session cookie', async () => {
    const res = await trackedFetch(`${appBaseUrl}/api/auth/csrf`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');

    const body = await res.json();
    assert.equal(body.status, 'success');
    assert.match(body.csrfToken, /^[a-f0-9]{64}$/);

    const setCookie = res.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes(`${SESSION_COOKIE_NAME}=`));
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
  });

  it('Actual app rejects state-changing POST without X-CSRF-Token with 403', async () => {
    const csrfRes = await trackedFetch(`${appBaseUrl}/api/auth/csrf`);
    const cookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    const res = await trackedFetch(`${appBaseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(res.status, 403);
  });

  it('Actual app rejects state-changing POST with invalid X-CSRF-Token with 403', async () => {
    const csrfRes = await trackedFetch(`${appBaseUrl}/api/auth/csrf`);
    const cookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    const res = await trackedFetch(`${appBaseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'X-CSRF-Token': '0'.repeat(64),
      },
    });
    assert.equal(res.status, 403);
  });

  it('Actual app rejects token from another session with 403', async () => {
    const resA = await trackedFetch(`${appBaseUrl}/api/auth/csrf`);
    const cookieA = (resA.headers.get('set-cookie') || '').split(';')[0];

    const resB = await trackedFetch(`${appBaseUrl}/api/auth/csrf`);
    const { csrfToken: tokenB } = await resB.json();

    const res = await trackedFetch(`${appBaseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieA,
        'X-CSRF-Token': tokenB,
      },
    });
    assert.equal(res.status, 403);
  });

  it('Actual app allows POST with matching cookie and X-CSRF-Token past CSRF middleware (reaches router -> 404)', async () => {
    const csrfRes = await trackedFetch(`${appBaseUrl}/api/auth/csrf`);
    const cookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];
    const { csrfToken } = await csrfRes.json();

    const res = await trackedFetch(`${appBaseUrl}/api/nonexistent-csrf-probe`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
    });
    // Route does not exist, so passing CSRF middleware reaches 404 Not Found (not 403)
    assert.equal(res.status, 404);
  });

  it('Valid token passes middleware (200) and rotation invalidates old token (403) while accepting new token (200)', async () => {
    const csrfRes = await trackedFetch(`${rotationBaseUrl}/api/auth/csrf`);
    const cookie1 = (csrfRes.headers.get('set-cookie') || '').split(';')[0];
    const { csrfToken: oldToken } = await csrfRes.json();

    // Valid token accepted
    const okRes = await trackedFetch(`${rotationBaseUrl}/api/probe`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'X-CSRF-Token': oldToken },
    });
    assert.equal(okRes.status, 200);

    // Simulate login: regenerateSession + rotateCsrfToken
    const loginRes = await trackedFetch(`${rotationBaseUrl}/api/simulate-login`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'X-CSRF-Token': oldToken },
    });
    assert.equal(loginRes.status, 200);
    const cookie2 = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    const { csrfToken: newToken } = await loginRes.json();

    assert.notEqual(newToken, oldToken);
    assert.notEqual(cookie2, cookie1);

    // Old token rejected after rotation
    const oldRejected = await trackedFetch(`${rotationBaseUrl}/api/probe`, {
      method: 'POST',
      headers: { Cookie: cookie2, 'X-CSRF-Token': oldToken },
    });
    assert.equal(oldRejected.status, 403);

    // New token accepted after rotation
    const newAccepted = await trackedFetch(`${rotationBaseUrl}/api/probe`, {
      method: 'POST',
      headers: { Cookie: cookie2, 'X-CSRF-Token': newToken },
    });
    assert.equal(newAccepted.status, 200);
  });
});
