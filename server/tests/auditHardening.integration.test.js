const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { ROLES } = require('../src/middleware/rbac.middleware');

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Audit Hardening: Completion Proofs, Shared Notification Reads & Validation', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'AuditPass@1';

  const emails = {
    collectorA: `audit_col_a_${runId}@example.com`,
    collectorB: `audit_col_b_${runId}@example.com`,
    manager: `audit_mgr_${runId}@example.com`,
    admin: `audit_adm_${runId}@example.com`,
    individual: `audit_ind_${runId}@example.com`,
  };

  const userIds = {};
  const createdRequestIds = [];
  const createdInquiryIds = [];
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
    assert.equal(res.status, 200, `Expected 200 login for ${email}`);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken, user: body.user };
  }

  before(async () => {
    const pwHash = await hashPassword(password);
    const roleMap = {
      collectorA: ROLES.COLLECTOR,
      collectorB: ROLES.COLLECTOR,
      manager: ROLES.MANAGER,
      admin: ROLES.ADMIN,
      individual: ROLES.INDIVIDUAL,
    };

    for (const [key, email] of Object.entries(emails)) {
      const [res] = await pool.query(
        `INSERT INTO users (first_name, last_name, email, phone, password, user_type, status, is_verified)
         VALUES (?, ?, ?, '9876543210', ?, ?, 'active', 1)`,
        ['Audit', key, email, pwHash, roleMap[key]]
      );
      userIds[key] = res.insertId;
    }

    const [reqAssigned] = await pool.query(
      `INSERT INTO pickup_requests (user_id, name, email, phone, waste_type, quantity, address, status, assigned_collector_id)
       VALUES (?, 'Audit Customer', ?, '9876543210', 'Laptops', 4.5, '22 MG Road Pune', 'in_transit', ?)`,
      [userIds.individual, emails.individual, userIds.collectorA]
    );
    createdRequestIds.push(reqAssigned.insertId);

    const [reqPending] = await pool.query(
      `INSERT INTO pickup_requests (user_id, name, email, phone, waste_type, quantity, address, status, assigned_collector_id)
       VALUES (?, 'Audit Pending', ?, '9876543210', 'Monitors', 9.0, '45 Baner Road', 'pending', NULL)`,
      [userIds.individual, emails.individual]
    );
    createdRequestIds.push(reqPending.insertId);

    const [inqRes] = await pool.query(
      `INSERT INTO public_inquiries (full_name, phone, email, address, waste_type, message, status)
       VALUES ('Closed Inquiry User', '9876543211', 'closed@example.com', 'Pune', 'Batteries', 'Already closed', 'closed')`
    );
    createdInquiryIds.push(inqRes.insertId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    const uids = Object.values(userIds).filter(Boolean);
    if (createdNotificationIds.length > 0) {
      await pool.query('DELETE FROM notification_reads WHERE notification_id IN (?)', [
        createdNotificationIds,
      ]);
      await pool.query('DELETE FROM notifications WHERE id IN (?)', [createdNotificationIds]);
    }
    if (createdRequestIds.length > 0) {
      await pool.query(
        `DELETE nr FROM notification_reads nr
         JOIN notifications n ON n.id = nr.notification_id
         WHERE n.related_type = 'pickup_request' AND n.related_id IN (?)`,
        [createdRequestIds]
      );
      await pool.query(
        "DELETE FROM notifications WHERE related_type = 'pickup_request' AND related_id IN (?)",
        [createdRequestIds]
      );
      await pool.query('DELETE FROM pickup_completion_proofs WHERE request_id IN (?)', [
        createdRequestIds,
      ]);
      await pool.query('DELETE FROM pickup_requests WHERE request_id IN (?)', [createdRequestIds]);
    }
    if (createdInquiryIds.length > 0) {
      await pool.query('DELETE FROM public_inquiries WHERE inquiry_id IN (?)', [createdInquiryIds]);
    }
    if (uids.length > 0) {
      await pool.query('DELETE FROM notification_reads WHERE user_id IN (?)', [uids]);
      await pool.query('DELETE FROM notifications WHERE recipient_user_id IN (?)', [uids]);
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [uids]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [uids]);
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

  it('persists collector completion proof on server and exposes it to collector and manager', async () => {
    const reqId = createdRequestIds[0];
    const colA = await loginAs(emails.collectorA);
    const colB = await loginAs(emails.collectorB);
    const mgr = await loginAs(emails.manager);

    // Non-collector rejected
    const mgrRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqId}/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ collectedWeight: 5.5, photoDataUrl: SAMPLE_PNG_DATA_URL }),
    });
    assert.equal(mgrRes.status, 403);

    // Other collector rejected
    const wrongColRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqId}/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colB.cookie,
        'X-CSRF-Token': colB.csrfToken,
      },
      body: JSON.stringify({ collectedWeight: 5.5, photoDataUrl: SAMPLE_PNG_DATA_URL }),
    });
    assert.equal(wrongColRes.status, 403);

    // Invalid payloads rejected with 400
    for (const badBody of [
      { collectedWeight: true, photoDataUrl: SAMPLE_PNG_DATA_URL },
      { collectedWeight: 0, photoDataUrl: SAMPLE_PNG_DATA_URL },
      { collectedWeight: 5, photoDataUrl: 'data:text/plain;base64,SGVsbG8=' },
      {
        collectedWeight: 5,
        photoDataUrl: SAMPLE_PNG_DATA_URL,
        gps: { lat: 95, lng: 73.8567 },
      },
    ]) {
      const badRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqId}/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: colA.cookie,
          'X-CSRF-Token': colA.csrfToken,
        },
        body: JSON.stringify(badBody),
      });
      assert.equal(badRes.status, 400);
    }

    // Valid completion proof submission
    const okRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqId}/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({
        collectedWeight: 6.25,
        photoDataUrl: SAMPLE_PNG_DATA_URL,
        signatureDataUrl: SAMPLE_PNG_DATA_URL,
        gps: { lat: 18.5204, lng: 73.8567, accuracy: 12 },
        remarks: 'Verified on site',
        proofTimestamp: '2026-12-15T10:30:00.000Z',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.pickup.status, 'completed');
    assert.ok(okBody.pickup.completion_proof);
    assert.equal(okBody.pickup.completion_proof.collected_weight, 6.25);
    assert.equal(okBody.pickup.completion_proof.photo_data_url, SAMPLE_PNG_DATA_URL);
    assert.equal(okBody.pickup.completion_proof.signature_data_url, SAMPLE_PNG_DATA_URL);
    assert.equal(okBody.pickup.completion_proof.gps.lat, 18.5204);
    assert.equal(okBody.pickup.completion_proof.remarks, 'Verified on site');
    assert.equal(okBody.pickup.email, undefined);
    assert.equal(okBody.pickup.admin_notes, undefined);

    // Duplicate / terminal completion rejected cleanly
    const dupRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqId}/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({ collectedWeight: 6.25, photoDataUrl: SAMPLE_PNG_DATA_URL }),
    });
    assert.equal(dupRes.status, 400);

    // Fresh collector session sees persisted proof without relying on browser localStorage
    const colAFresh = await loginAs(emails.collectorA);
    const colListRes = await trackedFetch(`${baseUrl}/api/collector/pickups?status=completed`, {
      headers: { Cookie: colAFresh.cookie },
    });
    assert.equal(colListRes.status, 200);
    const colListBody = await colListRes.json();
    const matchedCol = colListBody.pickups.find((p) => Number(p.request_id) === reqId);
    assert.ok(matchedCol?.completion_proof);
    assert.equal(matchedCol.completion_proof.collected_weight, 6.25);

    // Manager sees persisted completion proof in requests list & dashboard
    const mgrListRes = await trackedFetch(`${baseUrl}/api/manager/requests?status=completed`, {
      headers: { Cookie: mgr.cookie },
    });
    assert.equal(mgrListRes.status, 200);
    const mgrListBody = await mgrListRes.json();
    const matchedMgr = mgrListBody.requests.find((r) => Number(r.request_id) === reqId);
    assert.ok(matchedMgr?.completion_proof);
    assert.equal(matchedMgr.completion_proof.remarks, 'Verified on site');

    // Manager cannot mutate or resend email on completed pickup
    const lockRes = await trackedFetch(`${baseUrl}/api/manager/requests/${reqId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ driver_name: 'Tamper Attempt' }),
    });
    assert.equal(lockRes.status, 400);

    const resendCompletedRes = await trackedFetch(
      `${baseUrl}/api/manager/requests/${reqId}/resend-email`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: mgr.cookie,
          'X-CSRF-Token': mgr.csrfToken,
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(resendCompletedRes.status, 400);
  });

  it('tracks shared notification reads per user and strips customer email from shared alert', async () => {
    const ind = await loginAs(emails.individual);
    const mgr = await loginAs(emails.manager);
    const adm = await loginAs(emails.admin);

    const createRes = await trackedFetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ind.cookie,
        'X-CSRF-Token': ind.csrfToken,
      },
      body: JSON.stringify({
        name: 'Shared Alert Customer',
        phone: '9876543210',
        waste_type: 'Printers',
        quantity: 3.5,
        address: 'Kothrud, Pune',
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    const newReqId = Number(createBody.request_id);
    createdRequestIds.push(newReqId);

    const mgrList = await trackedFetch(`${baseUrl}/api/notifications?per_page=20`, {
      headers: { Cookie: mgr.cookie },
    });
    assert.equal(mgrList.status, 200);
    const mgrNotifBody = await mgrList.json();
    const sharedNotif = mgrNotifBody.notifications.find(
      (n) => Number(n.related_id) === newReqId && n.recipient_user_id === null
    );
    assert.ok(sharedNotif, 'Expected shared staff notification for created pickup');
    assert.equal(sharedNotif.is_read, 0);
    assert.ok(!sharedNotif.message.includes(emails.individual), 'Shared notification must not expose customer email');

    // Manager marks shared notification read
    const readRes = await trackedFetch(`${baseUrl}/api/notifications/${sharedNotif.id}/read`, {
      method: 'PATCH',
      headers: {
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
    });
    assert.equal(readRes.status, 200);

    const mgrAfter = await (
      await trackedFetch(`${baseUrl}/api/notifications?per_page=20`, {
        headers: { Cookie: mgr.cookie },
      })
    ).json();
    const mgrItemAfter = mgrAfter.notifications.find((n) => Number(n.id) === Number(sharedNotif.id));
    assert.equal(mgrItemAfter.is_read, 1);

    // Admin STILL sees the shared alert as unread
    const admAfter = await (
      await trackedFetch(`${baseUrl}/api/notifications?per_page=20`, {
        headers: { Cookie: adm.cookie },
      })
    ).json();
    const admItemAfter = admAfter.notifications.find((n) => Number(n.id) === Number(sharedNotif.id));
    assert.equal(admItemAfter.is_read, 0);
  });

  it('enforces calendar dates, strict numbers, workflow transitions, and inquiry closure locks', async () => {
    const pendingId = createdRequestIds[1];
    const closedInquiryId = createdInquiryIds[0];
    const mgr = await loginAs(emails.manager);
    const adm = await loginAs(emails.admin);
    const ind = await loginAs(emails.individual);

    // Invalid calendar dates rejected
    const badMgrDateQuery = await trackedFetch(
      `${baseUrl}/api/manager/requests?date_from=2026-02-31`,
      { headers: { Cookie: mgr.cookie } }
    );
    assert.equal(badMgrDateQuery.status, 400);

    const badAdminDateQuery = await trackedFetch(
      `${baseUrl}/api/admin/activity-logs?date_to=2026-02-30`,
      { headers: { Cookie: adm.cookie } }
    );
    assert.equal(badAdminDateQuery.status, 400);

    const badPatchSchedule = await trackedFetch(`${baseUrl}/api/manager/requests/${pendingId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ scheduled_date: '2026-02-30 10:00' }),
    });
    assert.equal(badPatchSchedule.status, 400);

    const badBoolCollector = await trackedFetch(`${baseUrl}/api/manager/requests/${pendingId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: mgr.cookie,
        'X-CSRF-Token': mgr.csrfToken,
      },
      body: JSON.stringify({ assigned_collector_id: true }),
    });
    assert.equal(badBoolCollector.status, 400);

    const badPendingToCompleted = await trackedFetch(
      `${baseUrl}/api/manager/requests/${pendingId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: mgr.cookie,
          'X-CSRF-Token': mgr.csrfToken,
        },
        body: JSON.stringify({ status: 'completed' }),
      }
    );
    assert.equal(badPendingToCompleted.status, 400);

    const badAssignedNoCollector = await trackedFetch(
      `${baseUrl}/api/manager/requests/${pendingId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: mgr.cookie,
          'X-CSRF-Token': mgr.csrfToken,
        },
        body: JSON.stringify({ status: 'assigned' }),
      }
    );
    assert.equal(badAssignedNoCollector.status, 400);

    // Closed inquiry cannot be reopened
    const reopenInqRes = await trackedFetch(
      `${baseUrl}/api/manager/inquiries/${closedInquiryId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: mgr.cookie,
          'X-CSRF-Token': mgr.csrfToken,
        },
        body: JSON.stringify({ status: 'new' }),
      }
    );
    assert.equal(reopenInqRes.status, 400);

    // Strict quantity & feedback rating reject boolean true
    const boolQtyRes = await trackedFetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ind.cookie,
        'X-CSRF-Token': ind.csrfToken,
      },
      body: JSON.stringify({
        name: 'Bool Qty',
        phone: '9876543210',
        waste_type: 'Laptops',
        quantity: true,
        address: 'Pune',
      }),
    });
    assert.equal(boolQtyRes.status, 400);

    const boolRatingRes = await trackedFetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ind.cookie,
        'X-CSRF-Token': ind.csrfToken,
      },
      body: JSON.stringify({ rating: true, comment: 'Test rating' }),
    });
    assert.equal(boolRatingRes.status, 400);
  });
});
