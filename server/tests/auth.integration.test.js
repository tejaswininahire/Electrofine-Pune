const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { SESSION_COOKIE_NAME, closeSessionStore } = require('../src/config/session');
const { verifyPassword, normalizeBcryptHash } = require('../src/utils/password');
const { ROLES, ROLE_GROUPS, requireRole } = require('../src/middleware/rbac.middleware');

describe('Stage 4 Authentication APIs Integration Tests', () => {
  let server;
  let baseUrl;
  const testRunId = Date.now();
  const testEmail10 = `stage4_test10_${testRunId}@example.com`;
  const testEmail12 = `stage4_test12_${testRunId}@example.com`;
  const testInactiveEmail = `stage4_inactive_${testRunId}@example.com`;
  const testPlainPassword = 'TestPassword@123';
  const createdUserIds = [];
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
    // Generate real $2y$10$ and $2y$12$ hashes matching PHP password_hash() output format
    const raw10 = await bcrypt.hash(testPlainPassword, 10);
    const phpHash10 = '$2y$' + raw10.slice(4);

    const raw12 = await bcrypt.hash(testPlainPassword, 12);
    const phpHash12 = '$2y$' + raw12.slice(4);

    const [r1] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Stage4', 'Test10', ?, '9999999991', ?, 'individual', 'active', 1)`,
      [testEmail10, phpHash10]
    );
    createdUserIds.push(r1.insertId);

    const [r2] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Stage4', 'Test12', ?, '9999999992', ?, 'collector', 'active', 1)`,
      [testEmail12, phpHash12]
    );
    createdUserIds.push(r2.insertId);

    const [r3] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Stage4', 'Inactive', ?, '9999999993', ?, 'individual', 'inactive', 1)`,
      [testInactiveEmail, phpHash10]
    );
    createdUserIds.push(r3.insertId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [createdUserIds]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [createdUserIds]);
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

  async function getCsrf() {
    const res = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken };
  }

  it('normalizeBcryptHash and verifyPassword support PHP $2y$10$ and $2y$12$ hashes', async () => {
    const hash10 = '$2y$' + (await bcrypt.hash('SamplePass1!', 10)).slice(4);
    const hash12 = '$2y$' + (await bcrypt.hash('SamplePass1!', 12)).slice(4);
    assert.ok(normalizeBcryptHash(hash10).startsWith('$2b$10$'));
    assert.ok(normalizeBcryptHash(hash12).startsWith('$2b$12$'));
    assert.equal(await verifyPassword('SamplePass1!', hash10), true);
    assert.equal(await verifyPassword('SamplePass1!', hash12), true);
    assert.equal(await verifyPassword('WrongPass', hash10), false);
  });

  it('GET /api/auth/me returns 401 when unauthenticated', async () => {
    const res = await trackedFetch(`${baseUrl}/api/auth/me`);
    assert.equal(res.status, 401);
  });

  it('POST /api/auth/login rejects invalid credentials with generic 401 error', async () => {
    const { cookie, csrfToken } = await getCsrf();

    const wrongPassRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: testEmail10, password: 'WrongPassword!' }),
    });
    assert.equal(wrongPassRes.status, 401);
    const wrongPassBody = await wrongPassRes.json();

    const unknownEmailRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: 'does_not_exist@example.com', password: 'WrongPassword!' }),
    });
    assert.equal(unknownEmailRes.status, 401);
    const unknownEmailBody = await unknownEmailRes.json();

    // Exact same generic error message
    assert.equal(wrongPassBody.message, unknownEmailBody.message);
  });

  it('POST /api/auth/login succeeds with $2y$10$ hash, upgrades to $2b$12$, regenerates session, rotates CSRF, and /me + logout work', async () => {
    const { cookie: preCookie, csrfToken: preCsrf } = await getCsrf();

    const loginRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: preCookie, 'X-CSRF-Token': preCsrf },
      body: JSON.stringify({ email: testEmail10, password: testPlainPassword }),
    });
    assert.equal(loginRes.status, 200);

    const loginBody = await loginRes.json();
    const postCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    const postCsrf = loginBody.csrfToken;

    // Session ID and CSRF token rotated
    assert.ok(postCookie.includes(`${SESSION_COOKIE_NAME}=`));
    assert.notEqual(postCookie, preCookie);
    assert.ok(postCsrf);
    assert.notEqual(postCsrf, preCsrf);

    // Safe user fields only (no password or sensitive tokens)
    assert.equal(loginBody.user.email, testEmail10);
    assert.equal(loginBody.user.user_type, 'individual');
    assert.equal('password' in loginBody.user, false);
    assert.equal('verification_token' in loginBody.user, false);
    assert.equal('remember_token' in loginBody.user, false);

    // Verify hash was transparently upgraded to $2b$12$
    const [[dbUser]] = await pool.query('SELECT password FROM users WHERE email = ?', [testEmail10]);
    assert.ok(dbUser.password.startsWith('$2b$12$'));

    // GET /api/auth/me works with authenticated session
    const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: postCookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.email, testEmail10);
    assert.equal('password' in meBody.user, false);

    // Logout with old/invalid CSRF token fails with 403
    const badLogout = await trackedFetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: postCookie, 'X-CSRF-Token': preCsrf },
    });
    assert.equal(badLogout.status, 403);

    // Logout with valid rotated CSRF token succeeds and clears cookie
    const okLogout = await trackedFetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: postCookie, 'X-CSRF-Token': postCsrf },
    });
    assert.equal(okLogout.status, 200);
    const clearHeader = okLogout.headers.get('set-cookie') || '';
    assert.ok(clearHeader.includes(`${SESSION_COOKIE_NAME}=;`));

    // Old session cannot be reused after logout
    const meAfterLogout = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: postCookie },
    });
    assert.equal(meAfterLogout.status, 401);
  });

  it('POST /api/auth/login succeeds with $2y$12$ hash and upgrades prefix to $2b$12$', async () => {
    const { cookie, csrfToken } = await getCsrf();
    const loginRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: testEmail12, password: testPlainPassword }),
    });
    assert.equal(loginRes.status, 200);
    const body = await loginRes.json();
    assert.equal(body.user.user_type, 'collector');

    const [[dbUser]] = await pool.query('SELECT password FROM users WHERE email = ?', [testEmail12]);
    assert.ok(dbUser.password.startsWith('$2b$12$'));
  });

  it('requireRole enforces agreed 6-role permissions', () => {
    const check = (allowed, role) => {
      let status = 200;
      let calledNext = false;
      const req = { user: { user_type: role } };
      const res = { status: (s) => { status = s; return { json: () => {} }; } };
      requireRole(allowed)(req, res, () => { calledNext = true; });
      return { status, calledNext };
    };

    assert.equal(check(ROLE_GROUPS.STAFF, ROLES.COLLECTOR).calledNext, true);
    assert.equal(check(ROLE_GROUPS.MANAGEMENT, ROLES.COLLECTOR).status, 403);
    assert.equal(check(ROLE_GROUPS.MANAGEMENT, ROLES.MANAGER).calledNext, true);
    assert.equal(check(ROLE_GROUPS.ADMIN, ROLES.MANAGER).status, 403);
    assert.equal(check(ROLE_GROUPS.ADMIN, ROLES.ADMIN).calledNext, true);
    assert.equal(check(ROLE_GROUPS.SUPERADMIN, ROLES.ADMIN).status, 403);
    assert.equal(check(ROLE_GROUPS.SUPERADMIN, ROLES.SUPERADMIN).calledNext, true);
  });

  it('POST /api/auth/login enforces rate limiting (429 after max attempts)', async () => {
    const { cookie, csrfToken } = await getCsrf();
    // Previous tests already used 4 login calls from localhost; send attempts until 429 is triggered
    let got429 = false;
    for (let i = 0; i < 6; i++) {
      const res = await trackedFetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ email: testEmail10, password: 'WrongPassword!' }),
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);
  });
});
