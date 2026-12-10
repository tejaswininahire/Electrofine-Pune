const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { SESSION_COOKIE_NAME, closeSessionStore } = require('../src/config/session');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const { changeUserPassword } = require('../src/services/auth.service');

describe('Phase 3 Stage 5 Authenticated Change Password Tests', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const emailMain = `cp_main_${runId}@example.com`;
  const emailLegacy = `cp_legacy_${runId}@example.com`;
  const initialPassword = 'ChangePwInit@1';
  const updatedPassword = 'ChangePwUpdated@2';
  const legacyNewPassword = 'ChangePwLegacy@3';
  const createdIds = [];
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
    const hashMain = await hashPassword(initialPassword);
    const [r1] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified, remember_token)
       VALUES ('Main', 'User', ?, '9993334441', ?, 'individual', 'active', 1, 'legacy_rem_tok')`,
      [emailMain, hashMain]
    );
    createdIds.push(r1.insertId);

    const raw10 = await bcrypt.hash(initialPassword, 10);
    const phpHash10 = '$2y$' + raw10.slice(4);
    const [r2] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Legacy', 'User', ?, '9993334442', ?, 'individual', 'active', 1)`,
      [emailLegacy, phpHash10]
    );
    createdIds.push(r2.insertId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    if (createdIds.length > 0) {
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [createdIds]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [createdIds]);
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
    const body = await loginRes.json();
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    return { status: loginRes.status, cookie, csrfToken: body.csrfToken, body };
  }

  it('rejects unauthenticated requests (401) and missing/invalid CSRF tokens (403)', async () => {
    const csrfRes = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const { csrfToken } = await csrfRes.json();
    const anonCookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    // Missing CSRF -> 403
    const noCsrf = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: anonCookie },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: updatedPassword,
        confirmNewPassword: updatedPassword,
      }),
    });
    assert.equal(noCsrf.status, 403);

    // Valid CSRF but unauthenticated -> 401
    const unauth = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: anonCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: updatedPassword,
        confirmNewPassword: updatedPassword,
      }),
    });
    assert.equal(unauth.status, 401);
  });

  it('supports legacy $2y$10$ bcrypt hash verification and rolls back on transaction failure', async () => {
    const legacyId = createdIds[1];

    // Failed transaction rolls back password, auth_version, and activity log
    await assert.rejects(async () => {
      await changeUserPassword(legacyId, initialPassword, legacyNewPassword, '127.0.0.1', {
        activityLogger: async () => {
          throw new Error('Simulated password_change log failure');
        },
      });
    }, /Simulated password_change log failure/);

    const [[afterFail]] = await pool.query(
      'SELECT password, auth_version FROM users WHERE user_id = ?',
      [legacyId]
    );
    assert.ok(afterFail.password.startsWith('$2y$10$'));
    assert.equal(afterFail.auth_version, 1);

    // Successful change on legacy $2y$10$ hash
    const okRes = await changeUserPassword(legacyId, initialPassword, legacyNewPassword, '127.0.0.1');
    assert.equal(okRes.ok, true);

    const [[afterOk]] = await pool.query(
      'SELECT password, auth_version FROM users WHERE user_id = ?',
      [legacyId]
    );
    assert.ok(afterOk.password.startsWith('$2b$12$'));
    assert.equal(afterOk.auth_version, 2);
    assert.equal(await verifyPassword(legacyNewPassword, afterOk.password), true);
  });

  it('validates weak password, mismatch, identical password, and incorrect current password, then triggers rate limit', async () => {
    const sessionA = await loginAs(emailMain, initialPassword);
    assert.equal(sessionA.status, 200);

    // Weak password -> 400
    const weakRes = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: 'weak',
        confirmNewPassword: 'weak',
      }),
    });
    assert.equal(weakRes.status, 400);

    // Mismatch -> 400
    const mismatchRes = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: updatedPassword,
        confirmNewPassword: 'DifferentStrongPassword@9',
      }),
    });
    assert.equal(mismatchRes.status, 400);

    // Identical to current -> 400
    const sameRes = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: initialPassword,
        confirmNewPassword: initialPassword,
      }),
    });
    assert.equal(sameRes.status, 400);

    // Incorrect current password -> 400
    const wrongCurrentRes = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: 'WrongCurrentPassword@1',
        newPassword: updatedPassword,
        confirmNewPassword: updatedPassword,
      }),
    });
    assert.equal(wrongCurrentRes.status, 400);

    // Concurrent session B
    const sessionB = await loginAs(emailMain, initialPassword);
    assert.equal(sessionB.status, 200);

    // 5th attempt on change-password -> succeeds (200)
    const okRes = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: updatedPassword,
        confirmNewPassword: updatedPassword,
      }),
    });
    assert.equal(okRes.status, 200);
    const clearHeader = okRes.headers.get('set-cookie') || '';
    assert.ok(clearHeader.includes(`${SESSION_COOKIE_NAME}=;`));

    // DB checks: hash updated, auth_version incremented once, remember_token cleared, activity logged
    const [[dbUser]] = await pool.query(
      'SELECT password, auth_version, remember_token FROM users WHERE user_id = ?',
      [createdIds[0]]
    );
    assert.ok(dbUser.password.startsWith('$2b$12$'));
    assert.equal(await verifyPassword(updatedPassword, dbUser.password), true);
    assert.equal(dbUser.auth_version, 2);
    assert.equal(dbUser.remember_token, null);

    const [[logRow]] = await pool.query(
      "SELECT activity_type FROM activity_logs WHERE user_id = ? AND activity_type = 'password_change'",
      [createdIds[0]]
    );
    assert.equal(logRow.activity_type, 'password_change');

    // Both sessionA and concurrent sessionB are now invalid (401)
    for (const oldSess of [sessionA, sessionB]) {
      const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: oldSess.cookie },
      });
      assert.equal(meRes.status, 401);
    }

    // Old password fails; new password succeeds
    const oldLogin = await loginAs(emailMain, initialPassword);
    assert.equal(oldLogin.status, 401);

    const newLogin = await loginAs(emailMain, updatedPassword);
    assert.equal(newLogin.status, 200);

    // 6th call to change-password hits rate limit (429)
    const rateRes = await trackedFetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: newLogin.cookie,
        'X-CSRF-Token': newLogin.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: updatedPassword,
        newPassword: 'AnotherPassword@4',
        confirmNewPassword: 'AnotherPassword@4',
      }),
    });
    assert.equal(rateRes.status, 429);
  });
});
