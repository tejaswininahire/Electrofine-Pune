const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const nodemailer = require('nodemailer');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { generateRandomToken, sha256Hex } = require('../src/utils/crypto');
const { normalizePhoneToE164, maskPhoneNumber } = require('../src/utils/validators');
const { verifyFirebasePhoneIdToken } = require('../src/config/firebaseAdmin');
const { ROLES } = require('../src/middleware/rbac.middleware');
const { register } = require('../src/controllers/auth.controller');
const {
  confirmMobileOtpVerification,
  requestMobileOtpSlot,
  recordMobileOtpFailure,
  changeMobileNumberForChallenge,
} = require('../src/services/phoneVerification.service');

describe('Individual Mobile Number OTP Verification (Firebase Phone Auth + Dual Gate)', () => {
  let server;
  let baseUrl;
  let unthrottledServer;
  let unthrottledBaseUrl;

  const runId = Date.now();
  const suffix = String(runId).slice(-6);
  const password = 'MobileOtp@123';

  const phoneA = `+91981${suffix}0`;
  const phoneB = `+91982${suffix}1`;
  const phoneC = `+1650555${suffix.slice(-4)}`; // Firebase fictional international test number format

  const emails = {
    indNew: `mob_ind_${runId}@example.com`,
    indDupPhone: `mob_dup_${runId}@example.com`,
    indLegacy: `mob_legacy_${runId}@example.com`,
    bizNew: `mob_biz_${runId}@example.com`,
    admin: `mob_adm_${runId}@example.com`,
    manager: `mob_mgr_${runId}@example.com`,
    collector: `mob_col_${runId}@example.com`,
  };

  const sentEmailVerificationTokens = new Map();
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

  async function getCsrf() {
    const res = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken };
  }

  before(async () => {
    const jsonTransporter = nodemailer.createTransport({ jsonTransport: true });
    app.locals.registerDeps = {
      mailOptions: {
        transporter: {
          sendMail: async (mail) => {
            const match = String(mail.text || '').match(/token=([a-f0-9]{64})/);
            if (match) sentEmailVerificationTokens.set(mail.to, match[1]);
            return jsonTransporter.sendMail(mail);
          },
        },
        smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine Test' },
        clientOrigin: 'http://localhost:5173',
      },
    };

    const pwHash = await hashPassword(password);

    // Seed pre-existing verified Individual user (phone_verification_required = 0) + existing staff roles
    const seedSpecs = [
      [emails.indLegacy, '9876543210', ROLES.INDIVIDUAL, 1, 0],
      [emails.admin, '9876543210', ROLES.ADMIN, 1, 0],
      [emails.manager, '9876543210', ROLES.MANAGER, 1, 0],
      [emails.collector, '9876543210', ROLES.COLLECTOR, 1, 0],
    ];
    for (const [email, phone, role, verified, phoneReq] of seedSpecs) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified, phone_verified, phone_verification_required)
         VALUES ('Seed', ?, ?, ?, ?, ?, 'active', ?, 0, ?)`,
        [role, email, phone, pwHash, role, verified, phoneReq]
      );
      createdUserIds.push(res.insertId);
    }

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;

    // Unthrottled local router wrapper purely for multi-attempt/cooldown HTTP boundary checks
    const tApp = express();
    tApp.use(express.json());
    tApp.locals.registerDeps = app.locals.registerDeps;
    tApp.post('/register', register);
    unthrottledServer = http.createServer(tApp);
    await new Promise((resolve) => unthrottledServer.listen(0, resolve));
    unthrottledBaseUrl = `http://localhost:${unthrottledServer.address().port}`;
  });

  afterEach(() => {
    delete app.locals.mobileVerifyDeps;
  });

  after(async () => {
    delete app.locals.registerDeps;
    delete app.locals.mobileVerifyDeps;

    const allEmails = [
      ...Object.values(emails),
      `ctrl_otp_b_${runId}@example.com`,
      `ctrl_otp_c_${runId}@example.com`,
    ];
    const [uRows] = await pool.query('SELECT user_id FROM users WHERE email IN (?)', [allEmails]);
    const allIds = Array.from(new Set([...createdUserIds, ...uRows.map((r) => r.user_id)]));
    if (allIds.length > 0) {
      await pool.query('DELETE FROM phone_verification_challenges WHERE user_id IN (?)', [allIds]);
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [allIds]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [allIds]);
    }
    if (createdSessionIds.size > 0) {
      await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [
        Array.from(createdSessionIds),
      ]);
    }
    server.closeAllConnections();
    unthrottledServer.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => unthrottledServer.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  it('validates and normalizes mobile numbers and masks phones cleanly', () => {
    assert.equal(normalizePhoneToE164('9876543210'), '+919876543210');
    assert.equal(normalizePhoneToE164('+91 98765-43210'), '+919876543210');
    assert.equal(normalizePhoneToE164('09876543210'), '+919876543210');
    assert.equal(normalizePhoneToE164('+16505553434'), '+16505553434');
    assert.equal(normalizePhoneToE164('12345'), null);
    assert.equal(normalizePhoneToE164('0000000000'), null);
    assert.equal(normalizePhoneToE164('not-a-phone'), null);
    assert.equal(maskPhoneNumber('+919876543210'), '+91 ******3210');
  });

  it('validates Firebase ID tokens strictly in Firebase Admin helper without accepting fake or non-phone tokens', async () => {
    await assert.rejects(
      () => verifyFirebasePhoneIdToken('not-a-jwt'),
      (err) => err.code === 'FIREBASE_INVALID_TOKEN'
    );

    const nonPhoneAuth = {
      verifyIdToken: async () => ({
        uid: 'fb_uid_1',
        firebase: { sign_in_provider: 'password' },
        phone_number: '+919876543210',
        auth_time: Math.floor(Date.now() / 1000),
      }),
    };
    await assert.rejects(
      () => verifyFirebasePhoneIdToken('a.b.c', { authInstance: nonPhoneAuth }),
      (err) => err.code === 'FIREBASE_INVALID_PROVIDER'
    );

    const staleAuth = {
      verifyIdToken: async () => ({
        uid: 'fb_uid_2',
        firebase: { sign_in_provider: 'phone' },
        phone_number: '+919876543210',
        auth_time: Math.floor(Date.now() / 1000) - 3600,
      }),
    };
    await assert.rejects(
      () => verifyFirebasePhoneIdToken('a.b.c', { authInstance: staleAuth }),
      (err) => err.code === 'FIREBASE_TOKEN_STALE'
    );

    const validAuth = {
      verifyIdToken: async () => ({
        uid: 'fb_uid_ok',
        firebase: { sign_in_provider: 'phone' },
        phone_number: '+16505553434',
        auth_time: Math.floor(Date.now() / 1000),
      }),
    };
    const verified = await verifyFirebasePhoneIdToken('a.b.c', { authInstance: validAuth });
    assert.equal(verified.phoneNumber, '+16505553434');
    assert.equal(verified.uid, 'fb_uid_ok');
  });

  it('rejects invalid mobile numbers on Individual registration and prevents Business/privileged interference', async () => {
    for (const badPhone of ['12345', '0000000000', 'abc-def-ghij']) {
      const res = await trackedFetch(`${unthrottledBaseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: 'Bad',
          last_name: 'Phone',
          email: `bad_${runId}_${Math.random()}@example.com`,
          phone: badPhone,
          password,
          confirm_password: password,
          terms: true,
          user_type: 'individual',
        }),
      });
      assert.equal(res.status, 400);
    }

    // Business registration does NOT require mobile OTP verification
    const bizRes = await trackedFetch(`${unthrottledBaseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Biz',
        last_name: 'Account',
        email: emails.bizNew,
        phone: '9876543210',
        password,
        confirm_password: password,
        terms: true,
        user_type: 'business',
      }),
    });
    assert.equal(bizRes.status, 200);
    const bizBody = await bizRes.json();
    assert.equal(bizBody.mobile_verification, undefined);
  });

  it('runs complete Individual registration -> OTP challenge -> Firebase ID verification -> Email verification -> Login lifecycle', async () => {
    const { cookie, csrfToken } = await getCsrf();

    // 1. Register new Individual user
    const regRes = await trackedFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        first_name: 'New',
        last_name: 'Individual',
        email: emails.indNew,
        phone: phoneA.replace('+91', ''),
        password,
        confirm_password: password,
        terms: true,
        user_type: 'individual',
      }),
    });
    assert.equal(regRes.status, 200);
    const regBody = await regRes.json();
    assert.equal(regBody.status, 'success');
    assert.equal(regBody.mobile_verification.required, true);
    assert.equal(regBody.mobile_verification.phone_e164, phoneA);
    assert.match(regBody.mobile_verification.challenge_token, /^[a-f0-9]{64}$/);
    const challengeToken = regBody.mobile_verification.challenge_token;

    const [[dbUser]] = await pool.query(
      'SELECT user_id, phone, phone_e164, phone_verified, phone_verification_required, is_verified FROM users WHERE email = ?',
      [emails.indNew]
    );
    assert.equal(dbUser.phone_e164, phoneA);
    assert.equal(dbUser.phone_verified, 0);
    assert.equal(dbUser.phone_verification_required, 1);
    assert.equal(dbUser.is_verified, 0);

    // 2. Session endpoint shows masked phone & state
    const sessRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken }),
    });
    assert.equal(sessRes.status, 200);
    const sessBody = await sessRes.json();
    assert.equal(sessBody.session.phone_e164, phoneA);
    assert.equal(sessBody.session.phone_verified, false);

    // 3. Request OTP slot & enforce 60s resend cooldown
    const otp1Res = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken }),
    });
    assert.equal(otp1Res.status, 200);
    const otp1Body = await otp1Res.json();
    assert.equal(otp1Body.session.otp_sent, true);
    assert.equal(otp1Body.session.resends_remaining, 4);

    const otp2TooSoon = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken }),
    });
    assert.equal(otp2TooSoon.status, 429);

    // 4. Reject verifying another user's mobile number (Firebase phone != registered phone)
    app.locals.mobileVerifyDeps = {
      firebaseVerifier: async () => ({ uid: 'other_fb_uid', phoneNumber: phoneB }),
    };
    const mismatchRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken, firebase_id_token: 'fake.jwt.tok' }),
    });
    assert.equal(mismatchRes.status, 403);

    // 5. Reject Firebase failure safely (provider unconfigured -> 503 without secret leak)
    app.locals.mobileVerifyDeps = {
      firebaseVerifier: async () => {
        const err = new Error('FIREBASE_PRIVATE_KEY missing');
        err.code = 'FIREBASE_NOT_CONFIGURED';
        throw err;
      },
    };
    const unconfRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken, firebase_id_token: 'fake.jwt.tok' }),
    });
    assert.equal(unconfRes.status, 503);
    const unconfBody = await unconfRes.json();
    assert.equal(JSON.stringify(unconfBody).includes('FIREBASE_PRIVATE_KEY'), false);

    // 6. Unauthorized phone change with wrong password rejected (401); valid password updates phone
    const badChgRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/phone`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        challenge_token: challengeToken,
        password: 'WrongPassword!1',
        new_phone: phoneC,
      }),
    });
    assert.equal(badChgRes.status, 401);

    const goodChgRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/phone`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        challenge_token: challengeToken,
        password,
        new_phone: phoneC,
      }),
    });
    assert.equal(goodChgRes.status, 200);
    const goodChgBody = await goodChgRes.json();
    assert.equal(goodChgBody.session.phone_e164, phoneC);

    // Request fresh OTP for updated phoneC (cooldown reset cleanly on number change)
    const otpAfterChangeRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken }),
    });
    assert.equal(otpAfterChangeRes.status, 200);

    // 7. Confirm valid Firebase phone ID token matching phoneC -> verifies mobile ONLY, NOT email
    app.locals.mobileVerifyDeps = {
      firebaseVerifier: async () => ({ uid: 'verified_uid_c', phoneNumber: phoneC }),
    };
    const confirmRes = await trackedFetch(`${baseUrl}/api/auth/verify-mobile/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ challenge_token: challengeToken, firebase_id_token: 'valid.jwt.tok' }),
    });
    assert.equal(confirmRes.status, 200);
    const confirmBody = await confirmRes.json();
    assert.equal(confirmBody.phone_verified, true);
    assert.equal(confirmBody.email_verified, false);
    assert.equal(confirmBody.can_login, true);

    // Check DB: phone_verified = 1, phone_verified_at populated, is_verified STILL 0!
    const [[afterMob]] = await pool.query(
      'SELECT phone_verified, phone_verified_at, is_verified FROM users WHERE email = ?',
      [emails.indNew]
    );
    assert.equal(afterMob.phone_verified, 1);
    assert.ok(afterMob.phone_verified_at);
    assert.equal(afterMob.is_verified, 0);

    // 8. OR-rule: Mobile-verified Individual user CAN log in cleanly even when email is NOT yet verified, and /me succeeds
    const mobileOnlyLogin = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: emails.indNew, password }),
    });
    assert.equal(mobileOnlyLogin.status, 200);
    const mobLoginBody = await mobileOnlyLogin.json();
    assert.equal(mobLoginBody.user.email, emails.indNew);
    assert.equal(mobLoginBody.user.phone_verified, true);
    assert.equal(mobLoginBody.user.is_verified, false);

    const mobCookie = (mobileOnlyLogin.headers.get('set-cookie') || '').split(';')[0];
    const meMobileRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: mobCookie },
    });
    assert.equal(meMobileRes.status, 200);
    const meMobBody = await meMobileRes.json();
    assert.equal(meMobBody.user.phone_verified, true);
    assert.equal(meMobBody.user.is_verified, false);

    await trackedFetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: mobCookie, 'X-CSRF-Token': mobLoginBody.csrfToken },
    });

    // 9. Duplicate verified mobile number rejected (409) when new user tries phoneC
    const dupPhoneRes = await trackedFetch(`${unthrottledBaseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Dup',
        last_name: 'Phone',
        email: emails.indDupPhone,
        phone: phoneC,
        password,
        confirm_password: password,
        terms: true,
        user_type: 'individual',
      }),
    });
    assert.equal(dupPhoneRes.status, 409);

    // Refresh CSRF after mobileOnlyLogin logout & test email verification completes independently
    const freshAfterMob = await getCsrf();
    const rawEmailToken = sentEmailVerificationTokens.get(emails.indNew);
    assert.ok(rawEmailToken);
    const emailVerRes = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: freshAfterMob.cookie,
        'X-CSRF-Token': freshAfterMob.csrfToken,
      },
      body: JSON.stringify({ token: rawEmailToken }),
    });
    assert.equal(emailVerRes.status, 200);

    const postBothLogin = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: freshAfterMob.cookie,
        'X-CSRF-Token': freshAfterMob.csrfToken,
      },
      body: JSON.stringify({ email: emails.indNew, password }),
    });
    assert.equal(postBothLogin.status, 200);
    const loginBody = await postBothLogin.json();
    assert.equal(loginBody.user.email, emails.indNew);
    assert.equal(loginBody.user.user_type, 'individual');
    assert.equal(loginBody.user.is_verified, true);
    assert.equal(loginBody.user.phone_verified, true);
  });

  it('allows login when email verified without mobile, blocks when neither verified with both options, and enforces OTP expiry & 5-attempt lockout', async () => {
    const emailB = `ctrl_otp_b_${runId}@example.com`;
    const regB = await trackedFetch(`${unthrottledBaseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'EmailFirst',
        last_name: 'User',
        email: emailB,
        phone: phoneB,
        password,
        confirm_password: password,
        terms: true,
        user_type: 'individual',
      }),
    });
    assert.equal(regB.status, 200);
    const bBody = await regB.json();
    let tokB = bBody.mobile_verification.challenge_token;

    // 1. Neither email nor phone verified -> 403 VERIFICATION_REQUIRED with BOTH verification options + mobile challenge
    const { cookie, csrfToken } = await getCsrf();
    const blockedNeither = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: emailB, password }),
    });
    assert.equal(blockedNeither.status, 403);
    const blockedBody = await blockedNeither.json();
    assert.equal(blockedBody.code, 'VERIFICATION_REQUIRED');
    assert.deepEqual(blockedBody.verification_options, { email: true, mobile: true });
    assert.match(blockedBody.mobile_verification.challenge_token, /^[a-f0-9]{64}$/);
    tokB = blockedBody.mobile_verification.challenge_token;

    // 2. Verify email ONLY -> email_verified=true, phone_verified=false -> login MUST SUCCEED (200) and /me MUST SUCCEED
    const rawTokEmailB = sentEmailVerificationTokens.get(emailB);
    const evB = await trackedFetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ token: rawTokEmailB }),
    });
    assert.equal(evB.status, 200);

    const emailOnlyLogin = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email: emailB, password }),
    });
    assert.equal(emailOnlyLogin.status, 200);
    const emailOnlyBody = await emailOnlyLogin.json();
    assert.equal(emailOnlyBody.user.email, emailB);
    assert.equal(emailOnlyBody.user.is_verified, true);
    assert.equal(emailOnlyBody.user.phone_verified, false);

    const emailCookie = (emailOnlyLogin.headers.get('set-cookie') || '').split(';')[0];
    const meEmailRes = await trackedFetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: emailCookie },
    });
    assert.equal(meEmailRes.status, 200);

    await trackedFetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: emailCookie, 'X-CSRF-Token': emailOnlyBody.csrfToken },
    });

    // Expire OTP in DB & test expiry rejection even with valid Firebase payload
    await pool.query(
      `UPDATE phone_verification_challenges
       SET otp_sent_at = DATE_SUB(NOW(), INTERVAL 10 MINUTE),
           otp_expires_at = DATE_SUB(NOW(), INTERVAL 5 MINUTE)
       WHERE token_hash = ?`,
      [sha256Hex(tokB)]
    );
    const expConfirm = await confirmMobileOtpVerification(tokB, 'valid.jwt.tok', '127.0.0.1', {
      firebaseVerifier: async () => ({ uid: 'uid_b', phoneNumber: phoneB }),
    });
    assert.equal(expConfirm.ok, false);
    assert.equal(expConfirm.statusCode, 400);
    assert.match(expConfirm.message, /expired/i);

    // Issue fresh OTP slot & trigger 5 failed attempts -> brute-force lockout (429)
    const freshSlot = await requestMobileOtpSlot(tokB);
    assert.equal(freshSlot.ok, true);
    for (let i = 0; i < 4; i++) {
      const f = await recordMobileOtpFailure(tokB, '127.0.0.1');
      assert.equal(f.ok, true);
    }
    const fifthLock = await recordMobileOtpFailure(tokB, '127.0.0.1');
    assert.equal(fifthLock.ok, false);
    assert.equal(fifthLock.statusCode, 429);

    const lockedConfirm = await confirmMobileOtpVerification(tokB, 'valid.jwt.tok', '127.0.0.1', {
      firebaseVerifier: async () => ({ uid: 'uid_b', phoneNumber: phoneB }),
    });
    assert.equal(lockedConfirm.ok, false);
    assert.equal(lockedConfirm.statusCode, 429);
  });

  it('preserves login for pre-existing Individual, Admin, Manager, and Collector accounts', async () => {
    for (const email of [emails.indLegacy, emails.admin, emails.manager, emails.collector]) {
      const { cookie, csrfToken } = await getCsrf();
      const res = await trackedFetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(res.status, 200, `Expected legacy/staff login to succeed for ${email}`);
      const body = await res.json();
      const loginCookie = (res.headers.get('set-cookie') || '').split(';')[0] || cookie;
      await trackedFetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: loginCookie, 'X-CSRF-Token': body.csrfToken },
      });
    }
  });
});
