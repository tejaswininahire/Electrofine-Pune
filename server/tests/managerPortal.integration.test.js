const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { sha256Hex } = require('../src/utils/crypto');
const { requireRole, ROLE_GROUPS, ROLES } = require('../src/middleware/rbac.middleware');

describe('Phase 8 Stage 2 Manager Portal Backend APIs & RBAC', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'ManagerPass@1';

  const emails = {
    manager: `mgr_${runId}@example.com`,
    collectorActive: `mgr_col_act_${runId}@example.com`,
    collectorActive2: `mgr_col_act2_${runId}@example.com`,
    collectorInactive: `mgr_col_inact_${runId}@example.com`,
    collectorUnverified: `mgr_col_unver_${runId}@example.com`,
    individual: `mgr_ind_${runId}@example.com`,
    business: `mgr_biz_${runId}@example.com`,
  };

  let mgrSession;
  const userIds = {};
  const createdRequestIds = [];
  const createdFeedbackIds = [];
  const createdNotifIds = [];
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
      ['manager', ROLES.MANAGER, 'active', 1],
      ['collectorActive', ROLES.COLLECTOR, 'active', 1],
      ['collectorActive2', ROLES.COLLECTOR, 'active', 1],
      ['collectorInactive', ROLES.COLLECTOR, 'inactive', 1],
      ['collectorUnverified', ROLES.COLLECTOR, 'active', 0],
      ['individual', ROLES.INDIVIDUAL, 'active', 1],
      ['business', ROLES.BUSINESS, 'active', 1],
    ];

    for (const [key, role, status, verified] of specs) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
         VALUES (?, ?, ?, '9876543210', ?, ?, ?, ?)`,
        ['Test', key, emails[key], pwHash, role, status, verified]
      );
      userIds[key] = res.insertId;
    }

    const reqSeeds = [
      [userIds.individual, 'Alpha Customer', emails.individual, '9876543210', 'Laptops', 12.5, '10 Alpha St', 'pending', null, null],
      [userIds.business, 'Beta Corp', emails.business, '9876543211', 'Servers', 50.0, '20 Beta Rd', 'pending', null, null],
      [userIds.individual, 'Gamma User', emails.individual, '9876543212', 'Monitors', 8.0, '30 Gamma Ave', 'completed', null, null],
    ];

    for (const r of reqSeeds) {
      const [ins] = await pool.query(
        `INSERT INTO pickup_requests (user_id, name, email, phone, waste_type, quantity, address, status, assigned_collector_id, assigned_to)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        r
      );
      createdRequestIds.push(ins.insertId);
    }

    const [fb] = await pool.query(
      `INSERT INTO feedback (user_id, name, email, rating, comments, created_at)
       VALUES (?, 'Alpha Customer', ?, 5, 'Great service', NOW())`,
      [userIds.individual, emails.individual]
    );
    createdFeedbackIds.push(fb.insertId);

    const [n1] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin)
       VALUES (?, 'Manager Direct Notice', 'Personal manager alert.', 'system', 0, 0)`,
      [userIds.manager]
    );
    const [n2] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id)
       VALUES (NULL, 'New Pickup Operational Alert', 'New request submitted.', 'pickup_request', 0, 1, 'pickup_request', ?)`,
      [createdRequestIds[0]]
    );
    const [n3] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id)
       VALUES (NULL, 'Admin Security Alert', 'Admin-only audit event.', 'security', 0, 1, 'system', NULL)`
    );
    const [n4] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin)
       VALUES (?, 'Individual Private Notice', 'Private to individual.', 'system', 0, 0)`,
      [userIds.individual]
    );
    createdNotifIds.push(n1.insertId, n2.insertId, n3.insertId, n4.insertId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
    mgrSession = await loginAs(emails.manager);
  });

  after(async () => {
    delete app.locals.managerDeps;
    const ids = Object.values(userIds).filter(Boolean);
    if (createdRequestIds.length > 0) {
      await pool.query(
        "DELETE FROM notifications WHERE related_type = 'pickup_request' AND related_id IN (?)",
        [createdRequestIds]
      );
      await pool.query('DELETE FROM pickup_requests WHERE request_id IN (?)', [createdRequestIds]);
    }
    if (createdFeedbackIds.length > 0) {
      await pool.query('DELETE FROM feedback WHERE id IN (?)', [createdFeedbackIds]);
    }
    if (createdNotifIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE id IN (?)', [createdNotifIds]);
    }
    if (ids.length > 0) {
      await pool.query('DELETE FROM notifications WHERE recipient_user_id IN (?)', [ids]);
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [ids]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [ids]);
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

  async function loginAs(email) {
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
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200, `Login failed for ${email}`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken, user: body.user };
  }

  it('provides manager dashboard analytics, collector list, request filters/sorting, and feedback', async () => {
    const mgr = mgrSession;

    // Dashboard for day, month, year
    for (const period of ['day', 'month', 'year']) {
      const dashRes = await trackedFetch(`${baseUrl}/api/manager/dashboard?period=${period}`, {
        headers: { Cookie: mgr.cookie },
      });
      assert.equal(dashRes.status, 200);
      const dashBody = await dashRes.json();
      assert.ok(dashBody.metrics.total_pickups >= 3);
      assert.equal(
        dashBody.metrics.co2_saved,
        Number((dashBody.metrics.total_waste * 0.41).toFixed(2))
      );
      assert.equal(dashBody.time_series.period, period);
      assert.ok(Array.isArray(dashBody.material_breakdown.labels));
      assert.ok(Array.isArray(dashBody.recent_requests));
      assert.ok(dashBody.feedback_summary.total >= 1);
    }

    // Collectors list: only active verified collectors, no passwords/hashes
    const colRes = await trackedFetch(`${baseUrl}/api/manager/collectors`, {
      headers: { Cookie: mgr.cookie },
    });
    assert.equal(colRes.status, 200);
    const colBody = await colRes.json();
    const colIds = colBody.collectors.map((c) => c.user_id);
    assert.ok(colIds.includes(userIds.collectorActive));
    assert.ok(colIds.includes(userIds.collectorActive2));
    assert.ok(!colIds.includes(userIds.collectorInactive));
    assert.ok(!colIds.includes(userIds.collectorUnverified));
    assert.ok(!colIds.includes(userIds.manager));
    assert.equal(colBody.collectors[0].password, undefined);

    // Requests pagination, search, status, sort
    const reqListRes = await trackedFetch(
      `${baseUrl}/api/manager/requests?page=1&per_page=10&status=pending&search=Beta&sort=qty_desc`,
      { headers: { Cookie: mgr.cookie } }
    );
    assert.equal(reqListRes.status, 200);
    const reqListBody = await reqListRes.json();
    assert.equal(reqListBody.requests.length, 1);
    assert.equal(reqListBody.requests[0].name, 'Beta Corp');

    // Invalid filter/sort rejected with 400
    const badSort = await trackedFetch(`${baseUrl}/api/manager/requests?sort=sql_inject`, {
      headers: { Cookie: mgr.cookie },
    });
    assert.equal(badSort.status, 400);

    // Feedback pagination
    const fbRes = await trackedFetch(`${baseUrl}/api/manager/feedback?page=1&per_page=5`, {
      headers: { Cookie: mgr.cookie },
    });
    assert.equal(fbRes.status, 200);
    const fbBody = await fbRes.json();
    assert.ok(fbBody.avg_rating > 0);
    assert.ok(fbBody.breakdown['5'] >= 1);
  });

  it('updates requests transactionally, syncs assigned_collector_id & assigned_to, invalidates QR, and resends emails', async () => {
    const mgr = mgrSession;
    const reqId = createdRequestIds[0];
    const reqRejectId = createdRequestIds[1];

    let emailCalls = 0;
    app.locals.managerDeps = {
      emailSender: async () => {
        emailCalls += 1;
        return { sent: true, messageId: 'mock-msg-id' };
      },
    };

    // 1. Invalid collector rejected (inactive / unverified / non-collector)
    for (const badCol of [userIds.collectorInactive, userIds.collectorUnverified, userIds.individual, 9999999]) {
      const badRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: mgr.cookie,
          'X-CSRF-Token': mgr.csrfToken,
        },
        body: JSON.stringify({ assigned_collector_id: badCol }),
      });
      assert.equal(badRes.status, 400);
    }

    // 2. Accept, schedule, assign collector, driver, vehicle, raw admin_notes
    const updateRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({
        status: 'scheduled',
        scheduled_date: '2026-12-20 10:30:00',
        assigned_collector_id: userIds.collectorActive,
        driver_name: 'Driver One',
        vehicle_number: 'MH-01-EC-1234',
        admin_notes: 'Gate code <1234> & call on arrival',
      }),
    });
    assert.equal(updateRes.status, 200);
    const updateBody = await updateRes.json();
    assert.equal(updateBody.request.status, 'scheduled');
    assert.equal(updateBody.request.assigned_collector_id, userIds.collectorActive);
    assert.equal(updateBody.request.assigned_to, 'Test collectorActive');
    assert.equal(updateBody.request.admin_notes, 'Gate code <1234> & call on arrival');
    assert.equal(updateBody.email_sent, true);
    assert.equal(emailCalls, 1);

    // 3. Seed QR token hash then reassign collector -> QR token must be invalidated
    const fakeHash = sha256Hex('temp-qr-token');
    await pool.query(
      'UPDATE pickup_requests SET qr_token_hash = ?, qr_token_expires = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR) WHERE request_id = ?',
      [fakeHash, reqId]
    );

    const reassignRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ assigned_collector_id: userIds.collectorActive2 }),
    });
    assert.equal(reassignRes.status, 200);
    const [[qrCheck]] = await pool.query(
      'SELECT qr_token_hash, qr_token_expires, assigned_collector_id, assigned_to FROM pickup_requests WHERE request_id = ?',
      [reqId]
    );
    assert.equal(qrCheck.qr_token_hash, null);
    assert.equal(qrCheck.qr_token_expires, null);
    assert.equal(qrCheck.assigned_collector_id, userIds.collectorActive2);
    assert.equal(qrCheck.assigned_to, 'Test collectorActive2');

    // 4. Reject request
    const rejRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqRejectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ status: 'rejected', admin_notes: 'Out of service area' }),
    });
    assert.equal(rejRes.status, 200);

    // Cannot change status from terminal 'rejected'
    const postRejectRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqRejectId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ status: 'accepted' }),
    });
    assert.equal(postRejectRes.status, 400);

    // 5. Transaction rollback on activity log failure
    app.locals.managerDeps = {
      activityLogger: async () => {
        throw new Error('Simulated log error');
      },
      emailSender: async () => ({ sent: true }),
    };
    const rollbackRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ driver_name: 'Should Rollback' }),
    });
    assert.equal(rollbackRes.status, 500);
    const [[afterRollback]] = await pool.query(
      'SELECT driver_name FROM pickup_requests WHERE request_id = ?',
      [reqId]
    );
    assert.equal(afterRollback.driver_name, 'Driver One');

    // 6. Resend schedule email success & failure handling
    app.locals.managerDeps = {
      emailSender: async () => ({ sent: true, messageId: 'ok' }),
    };
    const resendOk = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}/resend-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({}),
    });
    assert.equal(resendOk.status, 200);

    app.locals.managerDeps = {
      emailSender: async () => ({ sent: false, errorCode: 'EMAIL_SEND_FAILED' }),
    };
    const resendFail = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}/resend-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({}),
    });
    assert.equal(resendFail.status, 502);
    const resendFailBody = await resendFail.json();
    assert.equal(resendFailBody.debug, undefined);

    delete app.locals.managerDeps;
  });

  it('scopes manager notifications and profile and enforces 6-role RBAC matrix', async () => {
    const mgr = mgrSession;

    // Manager notifications: personal + pickup_request staff alerts, NOT admin security or private individual
    const notifRes = await trackedFetch(`${baseUrl}/api/notifications`, {
      headers: { Cookie: mgr.cookie },
    });
    assert.equal(notifRes.status, 200);
    const notifBody = await notifRes.json();
    const titles = notifBody.notifications.map((n) => n.title);
    assert.ok(titles.includes('Manager Direct Notice'));
    assert.ok(titles.includes('New Pickup Operational Alert'));
    assert.ok(!titles.includes('Admin Security Alert'));
    assert.ok(!titles.includes('Individual Private Notice'));

    // Manager profile GET & PATCH
    const profRes = await trackedFetch(`${baseUrl}/api/profile`, { headers: { Cookie: mgr.cookie } });
    assert.equal(profRes.status, 200);
    const patchProf = await trackedFetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ first_name: 'Mgr', last_name: 'Updated', phone: '9988776655' }),
    });
    assert.equal(patchProf.status, 200);

    // Manager blocked from collector-only and customer-only endpoints
    for (const ep of [
      '/api/collector/dashboard',
      '/api/collector/pickups',
      '/api/dashboard/user',
      '/api/requests/mine',
    ]) {
      const r = await trackedFetch(`${baseUrl}${ep}`, { headers: { Cookie: mgr.cookie } });
      assert.equal(r.status, 403, `Expected 403 for manager on ${ep}`);
    }

    // Individual, Business, Collector rejected with 403 on /api/manager/*
    for (const key of ['individual', 'business', 'collectorActive']) {
      const sess = await loginAs(emails[key]);
      const r = await trackedFetch(`${baseUrl}/api/manager/dashboard`, {
        headers: { Cookie: sess.cookie },
      });
      assert.equal(r.status, 403, `Expected 403 for ${key} on /api/manager/dashboard`);
    }

    // Verify Admin & Superadmin allowed by requireRole(ROLE_GROUPS.MANAGEMENT)
    const mgmtMiddleware = requireRole(ROLE_GROUPS.MANAGEMENT);
    for (const role of [ROLES.MANAGER, ROLES.ADMIN, ROLES.SUPERADMIN]) {
      let called = false;
      mgmtMiddleware(
        { user: { user_type: role } },
        { status() { return { json() {} }; } },
        () => {
          called = true;
        }
      );
      assert.equal(called, true, `Expected MANAGEMENT middleware to allow ${role}`);
    }
  });
});
