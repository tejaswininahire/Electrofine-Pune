const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const nodemailer = require('nodemailer');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { generateRandomToken, sha256Hex } = require('../src/utils/crypto');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const {
  requestPasswordReset,
  resetPasswordWithToken,
} = require('../src/services/auth.service');

describe('Phase 3 Stage 4 Forgot & Reset Password Tests', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const createdEmails = [];
  const sentEmails = [];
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

  let activeEmail;
  let inactiveEmail;
  const initialPassword = 'InitialPassword@1';
  const newPassword = 'UpdatedStrongPass@2';

  before(async () => {
    const jsonTransporter = nodemailer.createTransport({ jsonTransport: true });
    app.locals.forgotPasswordDeps = {
      mailOptions: {
        transporter: {
          sendMail: async (mail) => {
            sentEmails.push(mail);
            return jsonTransporter.sendMail(mail);
          },
        },
        smtpConfig: {
          from: 'no-reply@example.com',
          fromName: 'Electrofine Test',
        },
        clientOrigin: 'http://localhost:5173',
      },
    };

    const pwHash = await hashPassword(initialPassword);

    activeEmail = `pr_active_${runId}@example.com`;
    createdEmails.push(activeEmail);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Active', 'User', ?, '9991112222', ?, 'individual', 'active', 1)`,
      [activeEmail, pwHash]
    );

    inactiveEmail = `pr_inactive_${runId}@example.com`;
    createdEmails.push(inactiveEmail);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Inactive', 'User', ?, '9991113333', ?, 'individual', 'inactive', 1)`,
      [inactiveEmail, pwHash]
    );

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    delete app.locals.forgotPasswordDeps;
    if (createdEmails.length > 0) {
      await pool.query('DELETE FROM password_resets WHERE email IN (?)', [createdEmails]);
      const [users] = await pool.query('SELECT user_id FROM users WHERE email IN (?)', [
        createdEmails,
      ]);
      const ids = users.map((u) => u.user_id);
      if (ids.length > 0) {
        await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [ids]);
        await pool.query('DELETE FROM users WHERE user_id IN (?)', [ids]);
      }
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

  it('rejects forgot-password and reset-password without CSRF token (403)', async () => {
    const { cookie } = await getCsrf();

    const fRes = await trackedFetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ email: activeEmail }),
    });
    assert.equal(fRes.status, 403);

    const rRes = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        token: 'a'.repeat(64),
        password: newPassword,
        confirmPassword: newPassword,
      }),
    });
    assert.equal(rRes.status, 403);
  });

  it('forgot-password returns identical responses for active, inactive, and unknown emails, hashes token, and sets 1h expiry', async () => {
    const { cookie, csrfToken } = await getCsrf();
    const mailCountBefore = sentEmails.length;

    // 1. Active account
    const rActive = await trackedFetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: activeEmail }),
    });
    assert.equal(rActive.status, 200);
    const bActive = await rActive.json();
    assert.equal(sentEmails.length, mailCountBefore + 1);

    // Verify stored token is SHA-256 hash of emailed raw token & ~1h expiry
    const [[prRow]] = await pool.query(
      `SELECT token, TIMESTAMPDIFF(MINUTE, NOW(), expires_at) AS mins
       FROM password_resets WHERE email = ?`,
      [activeEmail]
    );
    const lastMail = sentEmails[sentEmails.length - 1];
    const match = lastMail.text.match(/token=([a-f0-9]{64})/);
    assert.ok(match);
    assert.notEqual(match[1], prRow.token);
    assert.equal(sha256Hex(match[1]), prRow.token);
    assert.ok(prRow.mins >= 58 && prRow.mins <= 60);

    // 2. Inactive account -> identical response, no email sent
    const rInactive = await trackedFetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: inactiveEmail }),
    });
    assert.equal(rInactive.status, 200);
    const bInactive = await rInactive.json();
    assert.deepEqual(bInactive, bActive);
    assert.equal(sentEmails.length, mailCountBefore + 1);

    // 3. Unknown account -> identical response, no email sent
    const rUnknown = await trackedFetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: `unknown_${runId}@example.com` }),
    });
    assert.equal(rUnknown.status, 200);
    const bUnknown = await rUnknown.json();
    assert.deepEqual(bUnknown, bActive);
    assert.equal(sentEmails.length, mailCountBefore + 1);
  });

  it('forgot-password handles email delivery failure without account enumeration or leaking SMTP details', async () => {
    const res = await requestPasswordReset(activeEmail, {
      mailOptions: {
        transporter: {
          sendMail: async () => {
            const err = new Error('SMTP password secret_smtp_pw rejected');
            err.code = 'EAUTH';
            throw err;
          },
        },
        smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine' },
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.stringify(res).includes('secret_smtp_pw'), false);
  });

  it('reset-password validates password policy, confirmation mismatch, invalid and expired tokens', async () => {
    const { cookie, csrfToken } = await getCsrf();

    const invalidCases = [
      { token: 'short', password: newPassword, confirmPassword: newPassword },
      { token: 'b'.repeat(64), password: 'weak', confirmPassword: 'weak' },
      { token: 'b'.repeat(64), password: newPassword, confirmPassword: 'Mismatch@1' },
      { token: 'c'.repeat(64), password: newPassword, confirmPassword: newPassword },
    ];

    for (const payload of invalidCases) {
      const res = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
    }

    // Expired token
    const expiredRaw = generateRandomToken(32);
    await pool.query(
      `INSERT INTO password_resets (email, token, expires_at)
       VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 10 MINUTE))`,
      [activeEmail, sha256Hex(expiredRaw)]
    );

    const expRes = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        token: expiredRaw,
        password: newPassword,
        confirmPassword: newPassword,
      }),
    });
    assert.equal(expRes.status, 400);
  });

  it('rolls back password reset if activity logging fails inside transaction', async () => {
    const rollbackRaw = generateRandomToken(32);
    await pool.query(
      `INSERT INTO password_resets (email, token, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [activeEmail, sha256Hex(rollbackRaw)]
    );

    await assert.rejects(async () => {
      await resetPasswordWithToken(rollbackRaw, newPassword, '127.0.0.1', {
        activityLogger: async () => {
          throw new Error('Simulated password_reset log failure');
        },
      });
    }, /Simulated password_reset log failure/);

    const [[dbUser]] = await pool.query('SELECT password FROM users WHERE email = ?', [
      activeEmail,
    ]);
    assert.equal(await verifyPassword(initialPassword, dbUser.password), true);
  });

  it('resets password once, invalidates all outstanding reset tokens, logs activity, does not auto-login, and rejects reuse', async () => {
    const { cookie, csrfToken } = await getCsrf();

    // Seed two valid reset tokens for activeEmail to verify all outstanding tokens are deleted
    const token1 = generateRandomToken(32);
    const token2 = generateRandomToken(32);
    await pool.query('DELETE FROM password_resets WHERE email = ?', [activeEmail]);
    await pool.query(
      `INSERT INTO password_resets (email, token, expires_at) VALUES
       (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR)),
       (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [activeEmail, sha256Hex(token1), activeEmail, sha256Hex(token2)]
    );

    const res = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        token: token1,
        password: newPassword,
        confirmPassword: newPassword,
      }),
    });
    assert.equal(res.status, 200);

    // Must not auto-login
    const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(meRes.status, 401);

    // Password updated in DB
    const [[dbUser]] = await pool.query('SELECT user_id, password FROM users WHERE email = ?', [
      activeEmail,
    ]);
    assert.ok(dbUser.password.startsWith('$2b$12$'));
    assert.equal(await verifyPassword(newPassword, dbUser.password), true);

    // All outstanding reset tokens for this user deleted
    const [remainingTokens] = await pool.query(
      'SELECT id FROM password_resets WHERE email = ?',
      [activeEmail]
    );
    assert.equal(remainingTokens.length, 0);

    // Activity log recorded
    const [[logRow]] = await pool.query(
      "SELECT activity_type FROM activity_logs WHERE user_id = ? AND activity_type = 'password_reset'",
      [dbUser.user_id]
    );
    assert.equal(logRow.activity_type, 'password_reset');

    // Reusing token1 or using invalidated token2 fails
    for (const usedToken of [token1, token2]) {
      const reuseRes = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({
          token: usedToken,
          password: 'AnotherStrongPass@3',
          confirmPassword: 'AnotherStrongPass@3',
        }),
      });
      assert.equal(reuseRes.status, 400);
    }
  });

  it('enforces forgot-password rate limiting (429)', async () => {
    const { cookie, csrfToken } = await getCsrf();
    let got429 = false;
    for (let i = 0; i < 6; i++) {
      const res = await trackedFetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ email: activeEmail }),
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);
  });
});
