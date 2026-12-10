const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { requireRole, ROLE_GROUPS, ROLES } = require('../src/middleware/rbac.middleware');

describe('Phase 6 Stage 2 Business Portal & Customer Role Authorization', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'BizPortalPass@1';

  const emails = {
    business: `biz_${runId}@example.com`,
    individual: `ind_${runId}@example.com`,
    collector: `col_${runId}@example.com`,
    admin: `adm_${runId}@example.com`,
    superadmin: `sup_${runId}@example.com`,
  };

  const userIds = {};
  const createdRequestIds = [];
  const createdContactIds = [];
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
    for (const [role, email] of Object.entries(emails)) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
         VALUES (?, ?, ?, '9876543210', ?, ?, 'active', 1)`,
        ['Test', role, email, pwHash, role]
      );
      userIds[role] = res.insertId;
    }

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
    if (createdContactIds.length > 0) {
      await pool.query('DELETE FROM contact_requests WHERE id IN (?)', [createdContactIds]);
    }
    if (ids.length > 0) {
      await pool.query('DELETE FROM notifications WHERE recipient_user_id IN (?)', [ids]);
      await pool.query('DELETE FROM pickup_requests WHERE user_id IN (?)', [ids]);
      await pool.query('DELETE FROM feedback WHERE user_id IN (?)', [ids]);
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

  it('allows business users to use all customer APIs and isolates data from individual users', async () => {
    const biz = await loginAs(emails.business);
    const ind = await loginAs(emails.individual);

    assert.equal(biz.user.user_type, ROLES.BUSINESS);

    // 1. CSRF rejected on business mutation when token missing
    const noCsrfRes = await trackedFetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: biz.cookie },
      body: JSON.stringify({
        waste_type: 'Office Printers',
        quantity: 20,
        address: '100 Corporate Park',
        phone: '9876543210',
      }),
    });
    assert.equal(noCsrfRes.status, 403);

    // 2. Business creates a pickup request
    const createRes = await trackedFetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: biz.cookie,
        'X-CSRF-Token': biz.csrfToken,
      },
      body: JSON.stringify({
        waste_type: 'Office Servers',
        quantity: 45.5,
        address: '100 Corporate Park',
        phone: '9876543210',
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    createdRequestIds.push(createBody.request_id);
    createdContactIds.push(createBody.contact_id);

    // 3. Business dashboard reflects real data
    const dashRes = await trackedFetch(`${baseUrl}/api/dashboard/user`, {
      headers: { Cookie: biz.cookie },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    assert.equal(dashBody.stats.total_pickups, 1);
    assert.equal(dashBody.stats.pending_pickups, 1);
    assert.equal(dashBody.stats.total_waste, 45.5);

    // 4. Individual user does NOT see business user's requests or dashboard stats
    const indDashRes = await trackedFetch(`${baseUrl}/api/dashboard/user`, {
      headers: { Cookie: ind.cookie },
    });
    const indDashBody = await indDashRes.json();
    assert.equal(indDashBody.stats.total_pickups, 0);

    const indReqRes = await trackedFetch(`${baseUrl}/api/requests/mine`, {
      headers: { Cookie: ind.cookie },
    });
    const indReqBody = await indReqRes.json();
    assert.equal(indReqBody.requests.length, 0);

    // 5. Business notifications & cross-user isolation
    const notifRes = await trackedFetch(`${baseUrl}/api/notifications`, {
      headers: { Cookie: biz.cookie },
    });
    assert.equal(notifRes.status, 200);
    const notifBody = await notifRes.json();
    assert.ok(notifBody.notifications.length >= 1);
    const bizNotifId = notifBody.notifications[0].id;

    // Individual cannot mark business notification as read
    const crossNotifRes = await trackedFetch(`${baseUrl}/api/notifications/${bizNotifId}/read`, {
      method: 'PATCH',
      headers: { Cookie: ind.cookie, 'X-CSRF-Token': ind.csrfToken },
    });
    assert.equal(crossNotifRes.status, 404);

    // Business marks all notifications as read
    const readAllRes = await trackedFetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'PATCH',
      headers: { Cookie: biz.cookie, 'X-CSRF-Token': biz.csrfToken },
    });
    assert.equal(readAllRes.status, 200);

    // 6. Business profile get & update
    const profRes = await trackedFetch(`${baseUrl}/api/profile`, {
      headers: { Cookie: biz.cookie },
    });
    assert.equal(profRes.status, 200);
    const profBody = await profRes.json();
    assert.equal(profBody.user.user_type, ROLES.BUSINESS);

    const patchProfRes = await trackedFetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: biz.cookie,
        'X-CSRF-Token': biz.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'Acme',
        last_name: 'Corp',
        phone: '9988776655',
      }),
    });
    assert.equal(patchProfRes.status, 200);

    // 7. Business submits feedback
    const fbRes = await trackedFetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: biz.cookie,
        'X-CSRF-Token': biz.csrfToken,
      },
      body: JSON.stringify({
        rating: 5,
        comment: 'Prompt commercial e-waste pickup.',
      }),
    });
    assert.equal(fbRes.status, 201);
  });

  it('rejects staff roles with 403 on all customer-only endpoints', async () => {
    const staffSessions = [];
    for (const role of ['collector', 'admin', 'superadmin']) {
      staffSessions.push({ role, session: await loginAs(emails[role]) });
    }

    const customerOnlyEndpoints = [
      ['GET', '/api/dashboard/user'],
      ['POST', '/api/requests', { waste_type: 'Laptop', quantity: 1, address: '1 St', phone: '9876543210' }],
      ['GET', '/api/requests/mine'],
      ['POST', '/api/feedback', { rating: 5, comment: 'Test' }],
    ];

    for (const { role, session } of staffSessions) {
      for (const [method, endpoint, body] of customerOnlyEndpoints) {
        const headers = { Cookie: session.cookie };
        if (method !== 'GET') {
          headers['X-CSRF-Token'] = session.csrfToken;
          headers['Content-Type'] = 'application/json';
        }
        const res = await trackedFetch(`${baseUrl}${endpoint}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
        });
        assert.equal(
          res.status,
          403,
          `Expected 403 for role=${role} on ${method} ${endpoint}, got ${res.status}`
        );
      }
    }

    // Verify manager role via requireRole(ROLE_GROUPS.CUSTOMER) directly
    const middleware = requireRole(ROLE_GROUPS.CUSTOMER);
    let capturedStatus = null;
    let nextCalled = false;
    middleware(
      { user: { user_type: ROLES.MANAGER } },
      {
        status(code) {
          capturedStatus = code;
          return { json: () => {} };
        },
      },
      () => {
        nextCalled = true;
      }
    );
    assert.equal(capturedStatus, 403);
    assert.equal(nextCalled, false);
  });
});
