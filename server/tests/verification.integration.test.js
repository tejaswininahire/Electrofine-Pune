const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const nodemailer = require('nodemailer');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { generateRandomToken, sha256Hex } = require('../src/utils/crypto');
const { hashPassword } = require('../src/utils/password');
const {
  verifyEmailToken,
  resendVerificationEmail,
} = require('../src/services/auth.service');

describe('Phase 3 Stage 3 Email Verification & Resend Tests', () => {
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

  let unverifiedEmail;
  let unverifiedRawToken;
  let verifiedEmail;
  let expiredEmail;
  let expiredRawToken;
  let unrelatedEmail;
  let unrelatedTokenHash;

  before(async () => {
    const jsonTransporter = nodemailer.createTransport({ jsonTransport: true });
    app.locals.resendDeps = {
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

    const pwHash = await hashPassword('VerifyTest@123');

    unverifiedEmail = `v_unverified_${runId}@example.com`;
    unverifiedRawToken = generateRandomToken(32);
    createdEmails.push(unverifiedEmail);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified, verification_token, verification_token_expires)
       VALUES ('Unver', 'User', ?, '9990001111', ?, 'individual', 'active', 0, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [unverifiedEmail, pwHash, sha256Hex(unverifiedRawToken)]
    );

    verifiedEmail = `v_verified_${runId}@example.com`;
    createdEmails.push(verifiedEmail);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Ver', 'User', ?, '9990002222', ?, 'individual', 'active', 1)`,
      [verifiedEmail, pwHash]
    );

    expiredEmail = `v_expired_${runId}@example.com`;
    expiredRawToken = generateRandomToken(32);
    createdEmails.push(expiredEmail);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified, verification_token, verification_token_expires)
       VALUES ('Exp', 'User', ?, '9990003333', ?, 'individual', 'active', 0, ?, DATE_SUB(NOW(), INTERVAL 1 HOUR))`,
      [expiredEmail, pwHash, sha256Hex(expiredRawToken)]
    );

    unrelatedEmail = `v_unrelated_${runId}@example.com`;
    unrelatedTokenHash = sha256Hex(generateRandomToken(32));
    createdEmails.push(unrelatedEmail);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified, verification_token, verification_token_expires)
       VALUES ('Other', 'User', ?, '9990004444', ?, 'individual', 'active', 0, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [unrelatedEmail, pwHash, unrelatedTokenHash]
    );

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    delete app.locals.resendDeps;
    if (createdEmails.length > 0) {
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

  it('rejects verify-email and resend-verification without CSRF token (403)', async () => {
    const { cookie } = await getCsrf();

    const vRes = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ token: unverifiedRawToken }),
    });
    assert.equal(vRes.status, 403);

    const rRes = await trackedFetch(`${baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ email: unverifiedEmail }),
    });
    assert.equal(rRes.status, 403);
  });

  it('GET /api/auth/verify-email never consumes a verification token', async () => {
    const res = await trackedFetch(
      `${baseUrl}/api/auth/verify-email?token=${encodeURIComponent(unverifiedRawToken)}`
    );
    assert.equal(res.status, 404);

    const [[dbUser]] = await pool.query(
      'SELECT is_verified, verification_token FROM users WHERE email = ?',
      [unverifiedEmail]
    );
    assert.equal(dbUser.is_verified, 0);
    assert.equal(dbUser.verification_token, sha256Hex(unverifiedRawToken));
  });

  it('rejects invalid and expired verification tokens safely', async () => {
    const { cookie, csrfToken } = await getCsrf();

    const invalidRes = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ token: 'f'.repeat(64) }),
    });
    assert.equal(invalidRes.status, 400);
    const invalidBody = await invalidRes.json();

    const expiredRes = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ token: expiredRawToken }),
    });
    assert.equal(expiredRes.status, 400);
    const expiredBody = await expiredRes.json();

    assert.equal(invalidBody.message, expiredBody.message);
  });

  it('rolls back verification if activity logging fails inside transaction', async () => {
    await assert.rejects(async () => {
      await verifyEmailToken(unverifiedRawToken, '127.0.0.1', {
        activityLogger: async () => {
          throw new Error('Simulated verify log failure');
        },
      });
    }, /Simulated verify log failure/);

    const [[dbUser]] = await pool.query(
      'SELECT is_verified, verification_token FROM users WHERE email = ?',
      [unverifiedEmail]
    );
    assert.equal(dbUser.is_verified, 0);
    assert.equal(dbUser.verification_token, sha256Hex(unverifiedRawToken));
  });

  it('verifies email once, clears token & expiry, logs activity, and rejects token reuse', async () => {
    const { cookie, csrfToken } = await getCsrf();

    const res = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ token: unverifiedRawToken }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'success');

    const [[dbUser]] = await pool.query(
      'SELECT user_id, is_verified, verification_token, verification_token_expires FROM users WHERE email = ?',
      [unverifiedEmail]
    );
    assert.equal(dbUser.is_verified, 1);
    assert.equal(dbUser.verification_token, null);
    assert.equal(dbUser.verification_token_expires, null);

    const [[logRow]] = await pool.query(
      "SELECT activity_type FROM activity_logs WHERE user_id = ? AND activity_type = 'email_verification'",
      [dbUser.user_id]
    );
    assert.equal(logRow.activity_type, 'email_verification');

    // Reusing consumed token must fail
    const reuseRes = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ token: unverifiedRawToken }),
    });
    assert.equal(reuseRes.status, 400);
  });

  it('resend-verification returns identical responses for unverified, already-verified, and unknown emails and leaves unrelated accounts intact', async () => {
    const { cookie, csrfToken } = await getCsrf();
    const mailCountBefore = sentEmails.length;

    // 1. Existing unverified (expiredEmail) -> issues new hashed token & sends mock email
    const r1 = await trackedFetch(`${baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: expiredEmail }),
    });
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(sentEmails.length, mailCountBefore + 1);

    const [[updatedExp]] = await pool.query(
      `SELECT verification_token, TIMESTAMPDIFF(HOUR, NOW(), verification_token_expires) AS hrs
       FROM users WHERE email = ?`,
      [expiredEmail]
    );
    assert.notEqual(updatedExp.verification_token, sha256Hex(expiredRawToken));
    assert.ok(updatedExp.hrs >= 23 && updatedExp.hrs <= 24);

    // 2. Already verified -> identical response, no email sent
    const r2 = await trackedFetch(`${baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: verifiedEmail }),
    });
    assert.equal(r2.status, 200);
    const b2 = await r2.json();
    assert.deepEqual(b2, b1);
    assert.equal(sentEmails.length, mailCountBefore + 1);

    // 3. Unknown email -> identical response, no email sent
    const r3 = await trackedFetch(`${baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: `unknown_${runId}@example.com` }),
    });
    assert.equal(r3.status, 200);
    const b3 = await r3.json();
    assert.deepEqual(b3, b1);
    assert.equal(sentEmails.length, mailCountBefore + 1);

    // Unrelated account token untouched
    const [[unrelated]] = await pool.query(
      'SELECT verification_token FROM users WHERE email = ?',
      [unrelatedEmail]
    );
    assert.equal(unrelated.verification_token, unrelatedTokenHash);
  });

  it('resend-verification handles email delivery failure cleanly without leaking SMTP details or overwriting previous valid token', async () => {
    const [[beforeFail]] = await pool.query(
      'SELECT verification_token FROM users WHERE email = ?',
      [expiredEmail]
    );

    const res = await resendVerificationEmail(expiredEmail, {
      mailOptions: {
        transporter: {
          sendMail: async () => {
            const err = new Error('SMTP password secret_leak_test rejected');
            err.code = 'EAUTH';
            throw err;
          },
        },
        smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine' },
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.statusCode, 503);
    assert.doesNotMatch(res.message, /new verification link has been sent/i);
    assert.equal(JSON.stringify(res).includes('secret_leak_test'), false);

    const [[afterFail]] = await pool.query(
      'SELECT verification_token FROM users WHERE email = ?',
      [expiredEmail]
    );
    assert.equal(afterFail.verification_token, beforeFail.verification_token);
  });

  it('blocks login before verification (403) and allows login once verified (200)', async () => {
    const gateEmail = `v_logingate_${runId}@example.com`;
    const gateToken = generateRandomToken(32);
    const gatePass = 'VerifyGate@123';
    createdEmails.push(gateEmail);

    const pwHash = await hashPassword(gatePass);
    await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified, verification_token, verification_token_expires)
       VALUES ('Gate', 'User', ?, '9990005555', ?, 'individual', 'active', 0, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [gateEmail, pwHash, sha256Hex(gateToken)]
    );

    const { cookie, csrfToken } = await getCsrf();

    const preLoginRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: gateEmail, password: gatePass }),
    });
    assert.equal(preLoginRes.status, 403);
    const preBody = await preLoginRes.json();
    assert.match(preBody.message, /not verified/i);

    const verifyRes = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ token: gateToken }),
    });
    assert.equal(verifyRes.status, 200);

    const postLoginRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: gateEmail, password: gatePass }),
    });
    assert.equal(postLoginRes.status, 200);
    const postBody = await postLoginRes.json();
    assert.equal(postBody.status, 'success');
    assert.equal(postBody.user.email, gateEmail);
  });

  it('enforces resend-verification rate limiting', async () => {
    const { cookie, csrfToken } = await getCsrf();
    // Already sent 3 requests from localhost above; send until 429 is triggered
    let got429 = false;
    for (let i = 0; i < 4; i++) {
      const res = await trackedFetch(`${baseUrl}/api/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ email: expiredEmail }),
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);
  });
});
