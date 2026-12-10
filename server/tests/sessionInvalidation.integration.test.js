const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { SESSION_COOKIE_NAME, closeSessionStore } = require('../src/config/session');
const { generateRandomToken, sha256Hex } = require('../src/utils/crypto');
const { hashPassword } = require('../src/utils/password');
const { resetPasswordWithToken } = require('../src/services/auth.service');

describe('Phase 3 Stage 4B Session Invalidation (auth_version) Tests', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const testEmail = `stage4b_${runId}@example.com`;
  const initialPassword = 'Stage4BPassword@1';
  const resetPassword = 'Stage4BNewPassword@2';
  let testUserId;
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
    const pwHash = await hashPassword(initialPassword);
    const [res] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Stage4B', 'User', ?, '9992223333', ?, 'individual', 'active', 1)`,
      [testEmail, pwHash]
    );
    testUserId = res.insertId;

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    await pool.query('DELETE FROM password_resets WHERE email = ?', [testEmail]);
    if (testUserId) {
      await pool.query('DELETE FROM activity_logs WHERE user_id = ?', [testUserId]);
      await pool.query('DELETE FROM users WHERE user_id = ?', [testUserId]);
    }
    if (createdSessionIds.size > 0) {
      await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [
        Array.from(createdSessionIds),
      ]);
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  async function loginAs(email, password) {
    const csrfRes = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const csrfBody = await csrfRes.json();
    const preCookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    const loginRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: preCookie,
        'X-CSRF-Token': csrfBody.csrfToken,
      },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    const body = await loginRes.json();
    return { cookie, csrfToken: body.csrfToken };
  }

  let sharedSessionCookie;

  it('rejects session missing authVersion with 401, destroys it, and clears cookie', async () => {
    const { cookie } = await loginAs(testEmail, initialPassword);

    // Strip authVersion from the session row to simulate legacy/corrupted session
    const [sessions] = await pool.query('SELECT session_id, data FROM sessions');
    const target = sessions.find((s) => {
      const d = JSON.parse(s.data);
      return d.userId === testUserId && d.authVersion === 1;
    });
    assert.ok(target);
    const modifiedData = JSON.parse(target.data);
    delete modifiedData.authVersion;
    await pool.query('UPDATE sessions SET data = ? WHERE session_id = ?', [
      JSON.stringify(modifiedData),
      target.session_id,
    ]);

    const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 401);
    const setCookie = meRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes(`${SESSION_COOKIE_NAME}=;`));

    const [afterRows] = await pool.query('SELECT session_id FROM sessions WHERE session_id = ?', [
      target.session_id,
    ]);
    assert.equal(afterRows.length, 0);
  });

  it('stores authVersion in newly authenticated session and stays valid while version matches', async () => {
    const { cookie } = await loginAs(testEmail, initialPassword);
    sharedSessionCookie = cookie;

    const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal('auth_version' in meBody.user, false);

    // Verify stored session JSON includes authVersion: 1
    const [sessions] = await pool.query('SELECT data FROM sessions ORDER BY expires DESC LIMIT 1');
    const parsed = JSON.parse(sessions[0].data);
    assert.equal(parsed.authVersion, 1);
  });

  it('failed password reset transaction rolls back and does not increment auth_version or invalidate active session', async () => {
    const rawToken = generateRandomToken(32);
    await pool.query(
      `INSERT INTO password_resets (email, token, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [testEmail, sha256Hex(rawToken)]
    );

    await assert.rejects(async () => {
      await resetPasswordWithToken(rawToken, resetPassword, '127.0.0.1', {
        activityLogger: async () => {
          throw new Error('Simulated rollback failure');
        },
      });
    }, /Simulated rollback failure/);

    const [[uRow]] = await pool.query('SELECT auth_version FROM users WHERE user_id = ?', [
      testUserId,
    ]);
    assert.equal(uRow.auth_version, 1);

    // Active session still valid
    const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: sharedSessionCookie } });
    assert.equal(meRes.status, 200);
  });

  it('successful password reset increments auth_version once, invalidates all old sessions, and allows fresh login', async () => {
    // Create two concurrent active sessions for testUserId
    const session1 = await loginAs(testEmail, initialPassword);
    const session2 = await loginAs(testEmail, initialPassword);

    const rawToken = generateRandomToken(32);
    await pool.query('DELETE FROM password_resets WHERE email = ?', [testEmail]);
    await pool.query(
      `INSERT INTO password_resets (email, token, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [testEmail, sha256Hex(rawToken)]
    );

    // Perform reset via HTTP
    const csrfRes = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const csrfBody = await csrfRes.json();
    const resetCookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    const resetRes = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: resetCookie,
        'X-CSRF-Token': csrfBody.csrfToken,
      },
      body: JSON.stringify({
        token: rawToken,
        password: resetPassword,
        confirmPassword: resetPassword,
      }),
    });
    assert.equal(resetRes.status, 200);

    // auth_version incremented exactly once (1 -> 2)
    const [[uRow]] = await pool.query('SELECT auth_version FROM users WHERE user_id = ?', [
      testUserId,
    ]);
    assert.equal(uRow.auth_version, 2);

    // Both previously active sessions now receive 401 and clear cookie
    for (const oldSession of [session1, session2]) {
      const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: oldSession.cookie },
      });
      assert.equal(meRes.status, 401);
      const clearHeader = meRes.headers.get('set-cookie') || '';
      assert.ok(clearHeader.includes(`${SESSION_COOKIE_NAME}=;`));
    }

    // Fresh login with new password succeeds with authVersion = 2
    const freshSession = await loginAs(testEmail, resetPassword);
    const freshMe = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: freshSession.cookie },
    });
    assert.equal(freshMe.status, 200);

    const [sessions] = await pool.query('SELECT data FROM sessions');
    const hasV2 = sessions.some((s) => {
      const d = JSON.parse(s.data);
      return d.userId === testUserId && d.authVersion === 2;
    });
    assert.equal(hasV2, true);
  });
});
