const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { sha256Hex } = require('../src/utils/crypto');
const { requireRole, ROLE_GROUPS, ROLES } = require('../src/middleware/rbac.middleware');

describe('Phase 9 Stage 2 Admin Portal Backend APIs & RBAC', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'AdminPortalPass@1';

  const emails = {
    admin: `adm_p9_${runId}@example.com`,
    superadmin: `sup_p9_${runId}@example.com`,
    manager: `mgr_p9_${runId}@example.com`,
    collector: `col_p9_${runId}@example.com`,
    individual: `ind_p9_${runId}@example.com`,
  };

  const userIds = {};
  const createdStaffIds = [];
  const createdStaffEmails = [];
  const createdNotifIds = [];
  let adminSession;
  let superadminSession;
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
    const pwHash = await hashPassword(password);
    const specs = [
      ['admin', ROLES.ADMIN],
      ['superadmin', ROLES.SUPERADMIN],
      ['manager', ROLES.MANAGER],
      ['collector', ROLES.COLLECTOR],
      ['individual', ROLES.INDIVIDUAL],
    ];

    for (const [key, role] of specs) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
         VALUES (?, ?, ?, '9876543210', ?, ?, 'active', 1)`,
        ['Test', key, emails[key], pwHash, role]
      );
      userIds[key] = res.insertId;
    }

    const [n1] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin)
       VALUES (?, 'Admin Personal Notice', 'Personal to admin.', 'system', 0, 0)`,
      [userIds.admin]
    );
    const [n2] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id)
       VALUES (NULL, 'Admin Security Event', 'System security notice.', 'security', 0, 1, 'system', NULL)`
    );
    const [n3] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin)
       VALUES (?, 'Individual Secret Notice', 'Private to individual.', 'system', 0, 0)`,
      [userIds.individual]
    );
    createdNotifIds.push(n1.insertId, n2.insertId, n3.insertId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;

    adminSession = await loginAs(emails.admin);
    superadminSession = await loginAs(emails.superadmin);
  });

  after(async () => {
    delete app.locals.adminDeps;
    const allIds = [...Object.values(userIds), ...createdStaffIds].filter(Boolean);
    const allEmails = [...Object.values(emails), ...createdStaffEmails];

    if (createdNotifIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE id IN (?)', [createdNotifIds]);
    }
    if (allEmails.length > 0) {
      await pool.query('DELETE FROM password_resets WHERE email IN (?)', [allEmails]);
    }
    if (allIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE recipient_user_id IN (?)', [allIds]);
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [allIds]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [allIds]);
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

  async function loginAs(email, pw = password) {
    const csrfRes = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const csrfBody = await csrfRes.json();
    const preCookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    const res = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: preCookie,
        'X-CSRF-Token': csrfBody.csrfToken,
      },
      body: JSON.stringify({ email, password: pw }),
    });
    assert.equal(res.status, 200, `Login failed for ${email} (${res.status})`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken, user: body.user };
  }

  it('allows admin & superadmin to view, filter, search, and paginate activity logs (read-only)', async () => {
    for (const sess of [adminSession, superadminSession]) {
      const res = await trackedFetch(
        `${baseUrl}/api/admin/activity-logs?page=1&per_page=10&activity_type=login&user_role=admin&search=adm_p9_${runId}`,
        { headers: { Cookie: sess.cookie } }
      );
      // search matches username/description/activity_type; also test unfiltered
      assert.equal(res.status, 200);
    }

    const today = new Date().toISOString().slice(0, 10);
    const listRes = await trackedFetch(
      `${baseUrl}/api/admin/activity-logs?page=1&per_page=5&activity_type=login&user_role=admin&date_from=${today}&date_to=${today}`,
      { headers: { Cookie: adminSession.cookie } }
    );
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(Array.isArray(listBody.logs));
    assert.ok(listBody.pagination.total >= 1);

    // Invalid params rejected with 400
    const badPage = await trackedFetch(`${baseUrl}/api/admin/activity-logs?page=0`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(badPage.status, 400);

    const badRole = await trackedFetch(`${baseUrl}/api/admin/activity-logs?user_role=hacker`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(badRole.status, 400);

    const badDate = await trackedFetch(`${baseUrl}/api/admin/activity-logs?date_from=2026-12-31&date_to=2026-01-01`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(badDate.status, 400);

    // Edit/delete logs are not supported
    const delRes = await trackedFetch(`${baseUrl}/api/admin/activity-logs/1`, {
      method: 'DELETE',
      headers: { Cookie: adminSession.cookie, 'X-CSRF-Token': adminSession.csrfToken },
    });
    assert.equal(delRes.status, 404);
  });

  it('creates collector & manager staff with hashed password_resets token, resends invite, completes password setup, and rolls back on failure', async () => {
    const capturedTokens = [];
    app.locals.adminDeps = {
      emailSender: async ({ to, token }) => {
        capturedTokens.push({ to, token });
        return { sent: true, messageId: 'mock-staff-id' };
      },
    };

    // 1. Disallowed roles & malformed inputs rejected
    for (const badRole of ['admin', 'superadmin', 'individual', 'business', 'unknown']) {
      const badRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminSession.cookie,
          'X-CSRF-Token': adminSession.csrfToken,
        },
        body: JSON.stringify({
          first_name: 'Bad',
          last_name: 'Role',
          email: `bad_${badRole}_${runId}@example.com`,
          phone: '9876543210',
          role: badRole,
        }),
      });
      assert.equal(badRes.status, 400, `Expected 400 for role=${badRole}`);
    }

    // 2. Create collector via admin & manager via superadmin
    const colEmail = `new_col_${runId}@example.com`;
    createdStaffEmails.push(colEmail);
    const createColRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        'X-CSRF-Token': adminSession.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'New',
        last_name: 'Collector',
        email: colEmail,
        phone: '9876543210',
        role: 'collector',
      }),
    });
    assert.equal(createColRes.status, 201);
    const colBody = await createColRes.json();
    createdStaffIds.push(colBody.staff.user_id);
    assert.equal(colBody.staff.user_type, 'collector');
    assert.equal(colBody.staff.is_verified, true);
    assert.equal(colBody.staff.password, undefined);
    assert.equal(colBody.token, undefined);
    assert.equal(colBody.email_sent, true);

    const mgrEmail = `new_mgr_${runId}@example.com`;
    createdStaffEmails.push(mgrEmail);
    const createMgrRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: superadminSession.cookie,
        'X-CSRF-Token': superadminSession.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'New',
        last_name: 'Manager',
        email: mgrEmail,
        phone: '9876543211',
        role: 'manager',
      }),
    });
    assert.equal(createMgrRes.status, 201);
    const mgrBody = await createMgrRes.json();
    createdStaffIds.push(mgrBody.staff.user_id);

    // Duplicate email rejected with 409
    const dupRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        'X-CSRF-Token': adminSession.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'Dup',
        last_name: 'User',
        email: colEmail,
        phone: '9876543210',
        role: 'collector',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 3. List staff returns created collector & manager with no secrets
    const listStaffRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(listStaffRes.status, 200);
    const listStaffBody = await listStaffRes.json();
    const staffEmails = listStaffBody.staff.map((s) => s.email);
    assert.ok(staffEmails.includes(colEmail));
    assert.ok(staffEmails.includes(mgrEmail));
    assert.equal(listStaffBody.staff[0].password, undefined);

    // 4. Verify token is hashed in password_resets & resend invalidates previous token
    const firstToken = capturedTokens.find((t) => t.to === colEmail).token;
    const [[prRow]] = await pool.query(
      'SELECT token FROM password_resets WHERE email = ? LIMIT 1',
      [colEmail]
    );
    assert.equal(prRow.token, sha256Hex(firstToken));
    assert.notEqual(prRow.token, firstToken);

    const resendRes = await trackedFetch(`${baseUrl}/api/admin/staff/${colBody.staff.user_id}/resend-setup`, {
      method: 'POST',
      headers: { Cookie: adminSession.cookie, 'X-CSRF-Token': adminSession.csrfToken },
    });
    assert.equal(resendRes.status, 200);
    const secondToken = capturedTokens[capturedTokens.length - 1].token;
    assert.notEqual(secondToken, firstToken);

    // Resend for non-staff (admin) rejected with 400
    const badResend = await trackedFetch(`${baseUrl}/api/admin/staff/${userIds.admin}/resend-setup`, {
      method: 'POST',
      headers: { Cookie: adminSession.cookie, 'X-CSRF-Token': adminSession.csrfToken },
    });
    assert.equal(badResend.status, 400);

    // 5. Staff sets password via existing /api/auth/reset-password flow (old token rejected, new token works)
    const csrfRes = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const csrfData = await csrfRes.json();
    const anonCookie = (csrfRes.headers.get('set-cookie') || '').split(';')[0];

    const oldReset = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: anonCookie,
        'X-CSRF-Token': csrfData.csrfToken,
      },
      body: JSON.stringify({
        token: firstToken,
        password: 'NewStaffPass!2026',
        confirmPassword: 'NewStaffPass!2026',
      }),
    });
    assert.equal(oldReset.status, 400);

    const newReset = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: anonCookie,
        'X-CSRF-Token': csrfData.csrfToken,
      },
      body: JSON.stringify({
        token: secondToken,
        password: 'NewStaffPass!2026',
        confirmPassword: 'NewStaffPass!2026',
      }),
    });
    assert.equal(newReset.status, 200);

    // Token reuse rejected
    const reuseReset = await trackedFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: anonCookie,
        'X-CSRF-Token': csrfData.csrfToken,
      },
      body: JSON.stringify({
        token: secondToken,
        password: 'NewStaffPass!2026',
        confirmPassword: 'NewStaffPass!2026',
      }),
    });
    assert.equal(reuseReset.status, 400);

    // 6. Email delivery failure handled safely
    const failEmail = `fail_mail_${runId}@example.com`;
    createdStaffEmails.push(failEmail);
    app.locals.adminDeps = {
      emailSender: async () => ({ sent: false, errorCode: 'EMAIL_SEND_FAILED' }),
    };
    const mailFailCreate = await trackedFetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        'X-CSRF-Token': adminSession.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'Mail',
        last_name: 'Fail',
        email: failEmail,
        phone: '9876543210',
        role: 'collector',
      }),
    });
    assert.equal(mailFailCreate.status, 201);
    const mailFailBody = await mailFailCreate.json();
    createdStaffIds.push(mailFailBody.staff.user_id);
    assert.equal(mailFailBody.email_sent, false);

    // 7. Transaction rollback when activityLogger fails
    const rbEmail = `rb_col_${runId}@example.com`;
    app.locals.adminDeps = {
      activityLogger: async () => {
        throw new Error('Simulated admin log failure');
      },
      emailSender: async () => ({ sent: true }),
    };
    const rbRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminSession.cookie,
        'X-CSRF-Token': adminSession.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'Rollback',
        last_name: 'User',
        email: rbEmail,
        phone: '9876543210',
        role: 'collector',
      }),
    });
    assert.equal(rbRes.status, 500);
    const [rbCheck] = await pool.query('SELECT user_id FROM users WHERE email = ?', [rbEmail]);
    assert.equal(rbCheck.length, 0);

    delete app.locals.adminDeps;
  });

  it('enforces admin notifications/profile scoping and 6-role RBAC isolation', async () => {
    // Admin sees personal + is_for_admin = 1 notifications, NOT individual's private notice
    const admNotif = await trackedFetch(`${baseUrl}/api/notifications`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(admNotif.status, 200);
    const admNotifBody = await admNotif.json();
    const titles = admNotifBody.notifications.map((n) => n.title);
    assert.ok(titles.includes('Admin Personal Notice'));
    assert.ok(titles.includes('Admin Security Event'));
    assert.ok(!titles.includes('Individual Secret Notice'));

    // Cannot mark another user's private notification as read
    const crossRead = await trackedFetch(`${baseUrl}/api/notifications/${createdNotifIds[2]}/read`, {
      method: 'PATCH',
      headers: { Cookie: adminSession.cookie, 'X-CSRF-Token': adminSession.csrfToken },
    });
    assert.equal(crossRead.status, 404);

    // Superadmin profile & notifications work
    const supProf = await trackedFetch(`${baseUrl}/api/profile`, {
      headers: { Cookie: superadminSession.cookie },
    });
    assert.equal(supProf.status, 200);

    // Manager, Collector, Individual rejected with 403 on /api/admin/*
    for (const key of ['manager', 'collector', 'individual']) {
      const sess = await loginAs(emails[key]);
      const logsRes = await trackedFetch(`${baseUrl}/api/admin/activity-logs`, {
        headers: { Cookie: sess.cookie },
      });
      assert.equal(logsRes.status, 403, `Expected 403 on activity-logs for ${key}`);

      const staffRes = await trackedFetch(`${baseUrl}/api/admin/staff`, {
        headers: { Cookie: sess.cookie },
      });
      assert.equal(staffRes.status, 403, `Expected 403 on admin/staff for ${key}`);
    }

    // Business also rejected via requireRole(ROLE_GROUPS.ADMIN)
    const adminMiddleware = requireRole(ROLE_GROUPS.ADMIN);
    let status = null;
    adminMiddleware(
      { user: { user_type: ROLES.BUSINESS } },
      { status(c) { status = c; return { json() {} }; } },
      () => {}
    );
    assert.equal(status, 403);
  });
});
