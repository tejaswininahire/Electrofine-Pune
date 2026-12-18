const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const nodemailer = require('nodemailer');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { sha256Hex } = require('../src/utils/crypto');
const { registerUser } = require('../src/services/auth.service');
const { register } = require('../src/controllers/auth.controller');

describe('Phase 3 Stage 2 Registration API Tests', () => {
  let server;
  let baseUrl;
  let validationServer;
  let validationBaseUrl;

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

  before(async () => {
    const jsonTransporter = nodemailer.createTransport({ jsonTransport: true });
    const mockDeps = {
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

    app.locals.registerDeps = mockDeps;
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;

    // Secondary app without rate limiter purely to test all 400 validation branches over HTTP
    const valApp = express();
    valApp.use(express.json());
    valApp.locals.registerDeps = mockDeps;
    valApp.post('/register', register);
    validationServer = http.createServer(valApp);
    await new Promise((resolve) => validationServer.listen(0, resolve));
    validationBaseUrl = `http://localhost:${validationServer.address().port}`;
  });

  after(async () => {
    delete app.locals.registerDeps;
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
    validationServer.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => validationServer.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  async function getCsrf() {
    const res = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken };
  }

  function validPayload(overrides = {}) {
    return {
      first_name: 'Test',
      last_name: 'User',
      email: `reg_${runId}_${Math.random().toString(36).slice(2, 7)}@example.com`,
      phone: '9876543210',
      password: 'StrongPassword@1',
      confirm_password: 'StrongPassword@1',
      terms: true,
      ...overrides,
    };
  }

  it('rejects POST /api/auth/register without valid CSRF token (403)', async () => {
    const { cookie } = await getCsrf();
    const res = await trackedFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(validPayload()),
    });
    assert.equal(res.status, 403);
  });

  it('validates missing/invalid fields, password policy, mismatch, disallowed roles, and disposable emails', async () => {
    const cases = [
      validPayload({ first_name: '' }),
      validPayload({ email: 'not-an-email' }),
      validPayload({ phone: '' }),
      validPayload({ password: 'weak', confirm_password: 'weak' }),
      validPayload({ password: 'alllowercase1!', confirm_password: 'alllowercase1!' }),
      validPayload({ password: 'ALLUPPERCASE1!', confirm_password: 'ALLUPPERCASE1!' }),
      validPayload({ password: 'NoDigitsHere!', confirm_password: 'NoDigitsHere!' }),
      validPayload({ password: 'NoSpecialChar1', confirm_password: 'NoSpecialChar1' }),
      validPayload({ confirm_password: 'DifferentPassword@1' }),
      validPayload({ terms: false }),
      validPayload({ user_type: 'admin' }),
      validPayload({ user_type: 'superadmin' }),
      validPayload({ user_type: 'collector' }),
      validPayload({ user_type: 'manager' }),
      validPayload({ user_type: 'invalid_role' }),
      validPayload({ email: `disp_${runId}@mailinator.com` }),
      validPayload({ email: `disp2_${runId}@10minutemail.com` }),
    ];

    for (const payload of cases) {
      const res = await trackedFetch(`${validationBaseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.status, 'error');
    }
  });

  it('registers an individual user, hashes token with SHA-256, sets 24h expiry, logs activity, and does not auto-login', async () => {
    const { cookie, csrfToken } = await getCsrf();
    const email = `reg_ind_${runId}@example.com`;
    createdEmails.push(email);

    const res = await trackedFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(validPayload({ email })),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'success');
    assert.equal('user' in body, false);
    assert.equal('password' in body, false);

    // Must not auto-login
    const meRes = await trackedFetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(meRes.status, 401);

    // Check DB record
    const [[dbUser]] = await pool.query(
      `SELECT user_id, user_type, status, is_verified, password, verification_token,
              TIMESTAMPDIFF(HOUR, NOW(), verification_token_expires) AS hours_until_expiry
       FROM users WHERE email = ?`,
      [email]
    );
    assert.equal(dbUser.user_type, 'individual');
    assert.equal(dbUser.status, 'active');
    assert.equal(dbUser.is_verified, 0);
    assert.ok(dbUser.password.startsWith('$2b$12$'));
    assert.match(dbUser.verification_token, /^[a-f0-9]{64}$/);
    assert.ok(dbUser.hours_until_expiry >= 23 && dbUser.hours_until_expiry <= 24);

    // Verify mock email received raw token whose SHA-256 equals stored DB hash
    const lastMail = sentEmails[sentEmails.length - 1];
    assert.equal(lastMail.to, email);
    const match = lastMail.text.match(/token=([a-f0-9]{64})/);
    assert.ok(match);
    assert.notEqual(match[1], dbUser.verification_token);
    assert.equal(sha256Hex(match[1]), dbUser.verification_token);

    // Check activity log
    const [[logRow]] = await pool.query(
      `SELECT activity_type, user_role FROM activity_logs WHERE user_id = ?`,
      [dbUser.user_id]
    );
    assert.equal(logRow.activity_type, 'registration');
    assert.equal(logRow.user_role, 'individual');
  });

  it('registers a business user and returns identical privacy-preserving response for duplicate email', async () => {
    const { cookie, csrfToken } = await getCsrf();
    const bizEmail = `reg_biz_${runId}@example.com`;
    createdEmails.push(bizEmail);

    const bizRes = await trackedFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(validPayload({ email: bizEmail, user_type: 'business' })),
    });
    assert.equal(bizRes.status, 200);
    const bizBody = await bizRes.json();

    const [[dbBiz]] = await pool.query('SELECT user_type FROM users WHERE email = ?', [bizEmail]);
    assert.equal(dbBiz.user_type, 'business');

    // Duplicate email attempt (3rd request on rate-limited endpoint)
    const dupRes = await trackedFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(validPayload({ email: bizEmail })),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.deepEqual(dupBody, bizBody);
  });

  it('enforces registration rate limit (429 after 3 attempts in 30 minutes)', async () => {
    const { cookie, csrfToken } = await getCsrf();
    // Already made 3 requests to /api/auth/register from localhost in previous tests
    const res = await trackedFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(validPayload({ email: `reg_ratelimit_${runId}@example.com` })),
    });
    assert.equal(res.status, 429);
  });

  it('rolls back user creation if activity logging fails inside transaction', async () => {
    const rollbackEmail = `reg_rollback_${runId}@example.com`;
    await assert.rejects(async () => {
      await registerUser(
        validPayload({ email: rollbackEmail, user_type: 'individual' }),
        '127.0.0.1',
        {
          activityLogger: async () => {
            throw new Error('Simulated activity_logs failure');
          },
          emailSender: async () => ({ sent: true }),
        }
      );
    }, /Simulated activity_logs failure/);

    const [rows] = await pool.query('SELECT user_id FROM users WHERE email = ?', [rollbackEmail]);
    assert.equal(rows.length, 0);
  });

  it('handles email delivery failure safely without marking account verified', async () => {
    const failMailEmail = `reg_mailfail_${runId}@example.com`;
    createdEmails.push(failMailEmail);

    const res = await registerUser(
      validPayload({ email: failMailEmail, user_type: 'individual' }),
      '127.0.0.1',
      {
        mailOptions: {
          transporter: {
            sendMail: async () => {
              const err = new Error('SMTP auth failed with secret_cred');
              err.code = 'EAUTH';
              throw err;
            },
          },
          smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine' },
        },
      }
    );

    assert.equal(res.ok, true);
    assert.equal(res.statusCode, 202);
    assert.equal(res.emailDispatched, false);
    assert.doesNotMatch(res.message, /a verification link has been sent/i);
    assert.match(res.message, /Resend Verification/i);
    assert.equal(JSON.stringify(res).includes('secret_cred'), false);

    const [[dbUser]] = await pool.query('SELECT is_verified, verification_token FROM users WHERE email = ?', [
      failMailEmail,
    ]);
    assert.equal(dbUser.is_verified, 0);
    assert.match(dbUser.verification_token, /^[a-f0-9]{64}$/);
  });
});
