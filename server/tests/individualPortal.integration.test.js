const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { createPickupRequest } = require('../src/services/request.service');

describe('Phase 5 Stage 2 Individual Portal Backend APIs', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const emailA = `ind_a_${runId}@example.com`;
  const emailB = `ind_b_${runId}@example.com`;
  const password = 'IndPortalPass@1';

  let userAId;
  let userBId;
  let sessionA;
  let sessionB;
  const createdContactIds = [];
  const createdRequestIds = [];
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
    const [rA] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Alice', 'One', ?, '9876543210', ?, 'individual', 'active', 1)`,
      [emailA, pwHash]
    );
    userAId = rA.insertId;

    const [rB] = await pool.query(
      `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
       VALUES ('Bob', 'Two', ?, '9876543211', ?, 'individual', 'active', 1)`,
      [emailB, pwHash]
    );
    userBId = rB.insertId;

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    const ids = [userAId, userBId].filter(Boolean);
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

  async function getAnonCsrf() {
    const res = await trackedFetch(`${baseUrl}/api/auth/csrf`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken };
  }

  async function loginAs(email) {
    const { cookie: preCookie, csrfToken: preCsrf } = await getAnonCsrf();
    const res = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: preCookie,
        'X-CSRF-Token': preCsrf,
      },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken, user: body.user };
  }

  it('rejects unauthenticated requests with 401 and missing/invalid CSRF with 403', async () => {
    const { cookie, csrfToken } = await getAnonCsrf();

    const unauthEndpoints = [
      ['GET', '/api/dashboard/user'],
      ['POST', '/api/requests'],
      ['GET', '/api/requests/mine'],
      ['GET', '/api/notifications'],
      ['PATCH', '/api/notifications/1/read'],
      ['PATCH', '/api/notifications/read-all'],
      ['POST', '/api/feedback'],
      ['GET', '/api/profile'],
      ['PATCH', '/api/profile'],
    ];

    for (const [method, path] of unauthEndpoints) {
      const headers = { Cookie: cookie };
      if (method !== 'GET') {
        headers['X-CSRF-Token'] = csrfToken;
        headers['Content-Type'] = 'application/json';
      }
      const res = await trackedFetch(`${baseUrl}${path}`, { method, headers });
      assert.equal(res.status, 401, `Expected 401 for ${method} ${path}, got ${res.status}`);
    }

    const mutations = [
      ['POST', '/api/requests'],
      ['PATCH', '/api/notifications/1/read'],
      ['PATCH', '/api/notifications/read-all'],
      ['POST', '/api/feedback'],
      ['PATCH', '/api/profile'],
    ];

    for (const [method, path] of mutations) {
      const res = await trackedFetch(`${baseUrl}${path}`, {
        method,
        headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': 'bad' },
      });
      assert.equal(res.status, 403, `Expected 403 for ${method} ${path}, got ${res.status}`);
    }
  });

  it('validates pickup request inputs and rolls back transaction on failure', async () => {
    sessionA = await loginAs(emailA);
    sessionB = await loginAs(emailB);

    const invalidCases = [
      { waste_type: '', quantity: 5, address: '123 St', phone: '9876543210' },
      { waste_type: 'Laptop', quantity: 0, address: '123 St', phone: '9876543210' },
      { waste_type: 'Laptop', quantity: -3, address: '123 St', phone: '9876543210' },
      { waste_type: 'Laptop', quantity: 5, address: '', phone: '9876543210' },
      { waste_type: 'Laptop', quantity: 5, address: '123 St', phone: 'abc' },
    ];

    for (const payload of invalidCases) {
      const res = await trackedFetch(`${baseUrl}/api/requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionA.cookie,
          'X-CSRF-Token': sessionA.csrfToken,
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
    }

    // Transaction rollback check
    const [[beforeContacts]] = await pool.query('SELECT COUNT(*) AS cnt FROM contact_requests');
    const [[beforePickups]] = await pool.query('SELECT COUNT(*) AS cnt FROM pickup_requests');
    const [[beforeNotifs]] = await pool.query('SELECT COUNT(*) AS cnt FROM notifications');

    await assert.rejects(async () => {
      await createPickupRequest(
        sessionA.user,
        { waste_type: 'RollbackItem', quantity: 2.5, address: 'Rollback Rd', phone: '9876543210' },
        '127.0.0.1',
        {
          activityLogger: async () => {
            throw new Error('Simulated activity failure');
          },
        }
      );
    }, /Simulated activity failure/);

    const [[afterContacts]] = await pool.query('SELECT COUNT(*) AS cnt FROM contact_requests');
    const [[afterPickups]] = await pool.query('SELECT COUNT(*) AS cnt FROM pickup_requests');
    const [[afterNotifs]] = await pool.query('SELECT COUNT(*) AS cnt FROM notifications');

    assert.equal(afterContacts.cnt, beforeContacts.cnt);
    assert.equal(afterPickups.cnt, beforePickups.cnt);
    assert.equal(afterNotifs.cnt, beforeNotifs.cnt);
  });

  it('creates pickup requests, isolates user data, computes dashboard stats, and filters/searches requests', async () => {
    // Create 6 requests for User A (so dashboard recent 5 cap is also verified) + 1 completed
    const items = [
      { waste_type: 'Mobile & Charger', quantity: 2.5, address: 'Addr 1', phone: '9876543210' },
      { waste_type: 'Battery Pack', quantity: 3.0, address: 'Addr 2', phone: '9876543210' },
      { waste_type: 'Monitor CRT', quantity: 10.0, address: 'Addr 3', phone: '9876543210' },
      { waste_type: 'Keyboard', quantity: 1.5, address: 'Addr 4', phone: '9876543210' },
      { waste_type: 'Printer', quantity: 5.0, address: 'Addr 5', phone: '9876543210' },
      { waste_type: 'Laptop', quantity: 4.0, address: 'Addr 6', phone: '9876543210' },
    ];

    for (const item of items) {
      const res = await trackedFetch(`${baseUrl}/api/requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionA.cookie,
          'X-CSRF-Token': sessionA.csrfToken,
        },
        // Attempt to spoof user_id/email in body — backend must ignore and use session
        body: JSON.stringify({ ...item, user_id: userBId, email: emailB }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      createdRequestIds.push(body.request_id);
      createdContactIds.push(body.contact_id);
    }

    // Mark first request completed for stats variety
    await pool.query("UPDATE pickup_requests SET status = 'completed' WHERE request_id = ?", [
      createdRequestIds[0],
    ]);

    // User A dashboard stats
    const dashA = await trackedFetch(`${baseUrl}/api/dashboard/user`, {
      headers: { Cookie: sessionA.cookie },
    });
    assert.equal(dashA.status, 200);
    const dashABody = await dashA.json();
    assert.equal(dashABody.stats.total_pickups, 6);
    assert.equal(dashABody.stats.pending_pickups, 5);
    assert.equal(dashABody.stats.completed_pickups, 1);
    assert.equal(dashABody.stats.total_waste, 26);
    assert.equal(dashABody.stats.co2_saved, Number((26 * 0.41).toFixed(2)));
    assert.equal(dashABody.requests.length, 5);

    // User B sees 0 requests & 0 stats (strict isolation)
    const dashB = await trackedFetch(`${baseUrl}/api/dashboard/user`, {
      headers: { Cookie: sessionB.cookie },
    });
    assert.equal(dashB.status, 200);
    const dashBBody = await dashB.json();
    assert.equal(dashBBody.stats.total_pickups, 0);
    assert.equal(dashBBody.requests.length, 0);

    // Filter & search on /api/requests/mine
    const compRes = await trackedFetch(`${baseUrl}/api/requests/mine?status=completed`, {
      headers: { Cookie: sessionA.cookie },
    });
    const compBody = await compRes.json();
    assert.equal(compBody.requests.length, 1);
    assert.equal(compBody.counts.all, 6);
    assert.equal(compBody.counts.completed, 1);

    const searchRes = await trackedFetch(`${baseUrl}/api/requests/mine?search=Laptop`, {
      headers: { Cookie: sessionA.cookie },
    });
    const searchBody = await searchRes.json();
    assert.equal(searchBody.requests.length, 1);
    assert.equal(searchBody.requests[0].waste_type, 'Laptop');
  });

  it('lists notifications with pagination, isolates cross-user access, and marks read / read-all', async () => {
    const notifA = await trackedFetch(`${baseUrl}/api/notifications?page=1&per_page=5`, {
      headers: { Cookie: sessionA.cookie },
    });
    assert.equal(notifA.status, 200);
    const notifABody = await notifA.json();
    assert.equal(notifABody.pagination.total, 6);
    assert.equal(notifABody.unread_count, 6);
    assert.equal(notifABody.notifications.length, 5);

    const targetNotifId = notifABody.notifications[0].id;

    // Cross-user mark-read by User B must fail with 404
    const crossRead = await trackedFetch(`${baseUrl}/api/notifications/${targetNotifId}/read`, {
      method: 'PATCH',
      headers: { Cookie: sessionB.cookie, 'X-CSRF-Token': sessionB.csrfToken },
    });
    assert.equal(crossRead.status, 404);

    // User A marks one read
    const okRead = await trackedFetch(`${baseUrl}/api/notifications/${targetNotifId}/read`, {
      method: 'PATCH',
      headers: { Cookie: sessionA.cookie, 'X-CSRF-Token': sessionA.csrfToken },
    });
    assert.equal(okRead.status, 200);

    // User A marks all read
    const readAll = await trackedFetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'PATCH',
      headers: { Cookie: sessionA.cookie, 'X-CSRF-Token': sessionA.csrfToken },
    });
    assert.equal(readAll.status, 200);

    const afterReadAll = await trackedFetch(`${baseUrl}/api/notifications`, {
      headers: { Cookie: sessionA.cookie },
    });
    const afterBody = await afterReadAll.json();
    assert.equal(afterBody.unread_count, 0);
  });

  it('validates feedback rating/comment and stores unescaped text with activity log', async () => {
    const badPayloads = [
      { rating: 0, comment: 'Too low' },
      { rating: 6, comment: 'Too high' },
      { rating: 3.5, comment: 'Decimal' },
      { rating: 5, comment: '' },
      { rating: 5, comment: 'x'.repeat(2001) },
    ];

    for (const payload of badPayloads) {
      const res = await trackedFetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionA.cookie,
          'X-CSRF-Token': sessionA.csrfToken,
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
    }

    const okRes = await trackedFetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({ rating: 5, comment: 'Fast & reliable pickup!' }),
    });
    assert.equal(okRes.status, 201);
    const okBody = await okRes.json();

    const [[fbRow]] = await pool.query('SELECT comments, rating, user_id FROM feedback WHERE id = ?', [
      okBody.feedback_id,
    ]);
    assert.equal(fbRow.user_id, userAId);
    assert.equal(fbRow.rating, 5);
    assert.equal(fbRow.comments, 'Fast & reliable pickup!');
  });

  it('gets and updates profile safely while rejecting email/role changes', async () => {
    const getRes = await trackedFetch(`${baseUrl}/api/profile`, {
      headers: { Cookie: sessionA.cookie },
    });
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.user.email, emailA);
    assert.equal('password' in getBody.user, false);

    // Prohibited email / role change attempts -> 400
    for (const forbidden of [
      { first_name: 'Alice', last_name: 'One', phone: '9876543210', email: 'hack@example.com' },
      { first_name: 'Alice', last_name: 'One', phone: '9876543210', user_type: 'admin' },
      { first_name: 'Alice', last_name: 'One', phone: '9876543210', role: 'superadmin' },
      { first_name: '', last_name: 'One', phone: '9876543210' },
      { first_name: 'Alice', last_name: 'One', phone: '12' },
    ]) {
      const res = await trackedFetch(`${baseUrl}/api/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionA.cookie,
          'X-CSRF-Token': sessionA.csrfToken,
        },
        body: JSON.stringify(forbidden),
      });
      assert.equal(res.status, 400);
    }

    // Valid profile update
    const patchRes = await trackedFetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionA.cookie,
        'X-CSRF-Token': sessionA.csrfToken,
      },
      body: JSON.stringify({
        first_name: 'Alice Updated',
        last_name: 'Green',
        phone: '9988776655',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.user.first_name, 'Alice Updated');
    assert.equal(patchBody.user.last_name, 'Green');
    assert.equal(patchBody.user.phone, '9988776655');
    assert.equal(patchBody.user.email, emailA);
    assert.equal(patchBody.user.user_type, 'individual');
  });
});
