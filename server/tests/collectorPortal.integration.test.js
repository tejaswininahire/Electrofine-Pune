const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { requireRole, ROLES } = require('../src/middleware/rbac.middleware');

describe('Phase 7 Stage 2 Collector Core Backend APIs', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'CollectorPass@1';

  const emails = {
    collectorA: `col_a_${runId}@example.com`,
    collectorB: `col_b_${runId}@example.com`,
    customer: `cust_c_${runId}@example.com`,
    business: `biz_c_${runId}@example.com`,
    admin: `adm_c_${runId}@example.com`,
  };

  const userIds = {};
  const createdRequestIds = [];
  const createdNotificationIds = [];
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
    const roleMap = {
      collectorA: ROLES.COLLECTOR,
      collectorB: ROLES.COLLECTOR,
      customer: ROLES.INDIVIDUAL,
      business: ROLES.BUSINESS,
      admin: ROLES.ADMIN,
    };

    for (const [key, email] of Object.entries(emails)) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
         VALUES (?, ?, ?, '9876543210', ?, ?, 'active', 1)`,
        ['Test', key, email, pwHash, roleMap[key]]
      );
      userIds[key] = res.insertId;
    }

    // Seed pickups for Collector A (assigned, accepted, scheduled, pending-not-allowed),
    // Collector B (assigned), and unassigned (pending)
    const seedPickups = [
      [userIds.customer, 'Customer One', '9876543210', 'Laptops', 5.0, '10 Park St', 'assigned', userIds.collectorA],
      [userIds.customer, 'Customer One', '9876543210', 'Phones', 2.0, '11 Park St', 'accepted', userIds.collectorA],
      [userIds.customer, 'Customer One', '9876543210', 'Monitors', 12.0, '12 Park St', 'scheduled', userIds.collectorA],
      [userIds.customer, 'Customer One', '9876543210', 'Printers', 8.0, '13 Park St', 'assigned', userIds.collectorB],
      [userIds.customer, 'Customer One', '9876543210', 'Unassigned TV', 15.0, '14 Park St', 'pending', null],
    ];

    for (const row of seedPickups) {
      const [ins] = await pool.query(
        `INSERT INTO pickup_requests (user_id, name, email, phone, waste_type, quantity, address, status, assigned_collector_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [row[0], row[1], emails.customer, row[2], row[3], row[4], row[5], row[6], row[7]]
      );
      createdRequestIds.push(ins.insertId);
    }

    // Seed notifications:
    // 1. Personal notification for Collector A
    const [n1] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin)
       VALUES (?, 'Route Assigned', 'You have new pickups.', 'system', 0, 0)`,
      [userIds.collectorA]
    );
    createdNotificationIds.push(n1.insertId);

    // 2. Staff pickup notification for Collector A's assigned request
    const [n2] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id)
       VALUES (NULL, 'Assigned Pickup Notice', 'Laptops pickup assigned.', 'pickup_request', 0, 1, 'pickup_request', ?)`,
      [createdRequestIds[0]]
    );
    createdNotificationIds.push(n2.insertId);

    // 3. Unassigned admin notification (must NOT be visible to Collector A)
    const [n3] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id)
       VALUES (NULL, 'Unassigned Admin Notice', 'Secret unassigned request.', 'pickup_request', 0, 1, 'pickup_request', ?)`,
      [createdRequestIds[4]]
    );
    createdNotificationIds.push(n3.insertId);

    // 4. Personal notification for Collector B (must NOT be visible to Collector A)
    const [n4] = await pool.query(
      `INSERT INTO notifications (recipient_user_id, title, message, type, is_read, is_for_admin)
       VALUES (?, 'Collector B Private', 'Private to B.', 'system', 0, 0)`,
      [userIds.collectorB]
    );
    createdNotificationIds.push(n4.insertId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    const ids = Object.values(userIds).filter(Boolean);
    if (createdRequestIds.length > 0) {
      await pool.query(
        "DELETE FROM notifications WHERE related_type = 'pickup_request' AND related_id IN (?)",
        [createdRequestIds]
      );
      await pool.query('DELETE FROM pickup_requests WHERE request_id IN (?)', [createdRequestIds]);
    }
    if (createdNotificationIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE id IN (?)', [createdNotificationIds]);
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

  it('enforces auth, CSRF, collector dashboard/pickups scoping, status transitions, and ownership', async () => {
    // Unauthenticated rejected
    const unauthRes = await trackedFetch(`${baseUrl}/api/collector/dashboard`);
    assert.equal(unauthRes.status, 401);

    const colA = await loginAs(emails.collectorA);
    const colB = await loginAs(emails.collectorB);

    // Dashboard stats scoped to Collector A (3 assigned, 0 in_transit, 0 completed)
    const dashRes = await trackedFetch(`${baseUrl}/api/collector/dashboard`, {
      headers: { Cookie: colA.cookie },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    assert.equal(dashBody.stats.total_assigned, 3);
    assert.equal(dashBody.stats.pending_action, 3);
    assert.equal(dashBody.stats.in_transit, 0);
    assert.equal(dashBody.stats.completed, 0);
    assert.equal(dashBody.recent_pickups.length, 3);

    // Assigned pickups list only shows Collector A's 3 pickups & omits email/admin_notes
    const listRes = await trackedFetch(`${baseUrl}/api/collector/pickups`, {
      headers: { Cookie: colA.cookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.pickups.length, 3);
    assert.equal(listBody.pickups[0].email, undefined);
    assert.equal(listBody.pickups[0].admin_notes, undefined);

    // Missing CSRF rejected with 403
    const noCsrfRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[0]}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: colA.cookie },
      body: JSON.stringify({ status: 'in_transit' }),
    });
    assert.equal(noCsrfRes.status, 403);

    // Cross-collector and unassigned ownership rejected with 403
    const otherCollectorRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[3]}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
      body: JSON.stringify({ status: 'in_transit' }),
    });
    assert.equal(otherCollectorRes.status, 403);

    const unassignedRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[4]}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
      body: JSON.stringify({ status: 'in_transit' }),
    });
    assert.equal(unassignedRes.status, 403);

    // Invalid transition rejected (assigned -> completed directly, or rejected/cancelled)
    for (const badStatus of ['completed', 'rejected', 'cancelled', 'pending']) {
      const badRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[0]}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
        body: JSON.stringify({ status: badStatus }),
      });
      assert.equal(badRes.status, 400, `Expected 400 for assigned -> ${badStatus}`);
    }

    // Valid transitions: assigned -> in_transit, accepted -> in_transit, scheduled -> in_transit
    for (const reqId of [createdRequestIds[0], createdRequestIds[1], createdRequestIds[2]]) {
      const trRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
        body: JSON.stringify({ status: 'in_transit' }),
      });
      assert.equal(trRes.status, 200);
      const trBody = await trRes.json();
      assert.equal(trBody.pickup.status, 'in_transit');
    }

    // Valid transition: in_transit -> completed sets completed_date, notifies customer, logs activity
    const compRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[0]}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(compRes.status, 200);
    const compBody = await compRes.json();
    assert.equal(compBody.pickup.status, 'completed');
    assert.ok(compBody.pickup.completed_date, 'completed_date must be populated');

    // Verify customer notification & activity log were written
    const [custNotifs] = await pool.query(
      "SELECT title FROM notifications WHERE recipient_user_id = ? AND related_id = ? AND related_type = 'pickup_request'",
      [userIds.customer, createdRequestIds[0]]
    );
    assert.ok(custNotifs.length >= 2);

    const [actLogs] = await pool.query(
      "SELECT activity_type FROM activity_logs WHERE user_id = ? AND activity_type = 'collector_status_update'",
      [userIds.collectorA]
    );
    assert.ok(actLogs.length >= 4);

    // Completed -> in_transit rejected
    const revertRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[0]}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
      body: JSON.stringify({ status: 'in_transit' }),
    });
    assert.equal(revertRes.status, 400);

    // Collector notifications: sees personal + assigned pickup notification, NOT unassigned or Collector B's
    const notifRes = await trackedFetch(`${baseUrl}/api/notifications`, {
      headers: { Cookie: colA.cookie },
    });
    assert.equal(notifRes.status, 200);
    const notifBody = await notifRes.json();
    const titles = notifBody.notifications.map((n) => n.title);
    assert.ok(titles.includes('Route Assigned'));
    assert.ok(titles.includes('Assigned Pickup Notice'));
    assert.ok(!titles.includes('Unassigned Admin Notice'));
    assert.ok(!titles.includes('Collector B Private'));

    // Cannot mark unassigned/other collector's notification as read
    const badNotifRead = await trackedFetch(`${baseUrl}/api/notifications/${createdNotificationIds[2]}/read`, {
      method: 'PATCH',
      headers: { Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
    });
    assert.equal(badNotifRead.status, 404);

    // Collector profile get & update
    const profRes = await trackedFetch(`${baseUrl}/api/profile`, { headers: { Cookie: colA.cookie } });
    assert.equal(profRes.status, 200);
    const patchProf = await trackedFetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
      body: JSON.stringify({ first_name: 'Col', last_name: 'Updated', phone: '9988776655' }),
    });
    assert.equal(patchProf.status, 200);

    // Collector B's dashboard stays isolated (1 assigned)
    const dashBRes = await trackedFetch(`${baseUrl}/api/collector/dashboard`, {
      headers: { Cookie: colB.cookie },
    });
    const dashBBody = await dashBRes.json();
    assert.equal(dashBBody.stats.total_assigned, 1);
  });

  it('rejects non-collector roles with 403 on collector-only endpoints', async () => {
    for (const key of ['customer', 'business', 'admin']) {
      const sess = await loginAs(emails[key]);
      const getDash = await trackedFetch(`${baseUrl}/api/collector/dashboard`, { headers: { Cookie: sess.cookie } });
      assert.equal(getDash.status, 403, `Expected 403 on collector dashboard for ${key}`);
      const getPickups = await trackedFetch(`${baseUrl}/api/collector/pickups`, { headers: { Cookie: sess.cookie } });
      assert.equal(getPickups.status, 403, `Expected 403 on collector pickups for ${key}`);
      const patchStatus = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[0]}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: sess.cookie, 'X-CSRF-Token': sess.csrfToken },
        body: JSON.stringify({ status: 'in_transit' }),
      });
      assert.equal(patchStatus.status, 403, `Expected 403 on collector status patch for ${key}`);
    }

    // Verify manager and superadmin via requireRole([ROLES.COLLECTOR])
    const middleware = requireRole([ROLES.COLLECTOR]);
    for (const role of [ROLES.MANAGER, ROLES.SUPERADMIN]) {
      let status = null;
      middleware(
        { user: { user_type: role } },
        { status(code) { status = code; return { json: () => {} }; } },
        () => {}
      );
      assert.equal(status, 403);
    }
  });
});
