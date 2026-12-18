const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { ROLES } = require('../src/middleware/rbac.middleware');
const { createPublicInquiry } = require('../src/services/inquiry.service');

describe('Stage 3 Public Inquiry Management Integration Tests', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'InquiryMgr@1';

  const emails = {
    manager: `inq_mgr_${runId}@example.com`,
    admin: `inq_adm_${runId}@example.com`,
    superadmin: `inq_sup_${runId}@example.com`,
    collector: `inq_col_${runId}@example.com`,
    individual: `inq_ind_${runId}@example.com`,
  };

  const userIds = {};
  const sessions = {};
  const createdSessionIds = new Set();
  const createdNotificationIds = [];

  function trackSessionFromResponse(res) {
    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : [res.headers.get('set-cookie')].filter(Boolean);
    for (const header of setCookies) {
      const pair = header.split(';')[0];
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const rawVal = decodeURIComponent(pair.slice(eqIdx + 1));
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
    assert.equal(csrfRes.status, 200);
    const { csrfToken } = await csrfRes.json();
    const initCookies = csrfRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

    const loginRes = await trackedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: initCookies,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    const body = await loginRes.json();
    const cookie = loginRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    return { cookie, csrfToken: body.csrfToken };
  }

  function makeMockInquiryStore(seedRows) {
    const rows = seedRows.map((r) => ({ ...r }));
    const loggedActivities = [];

    return {
      rows,
      loggedActivities,
      deps: {
        queryFn: async (sql, params = []) => {
          const normalized = sql.replace(/\s+/g, ' ').trim();

          if (/SUM\(CASE WHEN status = 'new'/i.test(normalized)) {
            return [
              [
                {
                  total_count: rows.length,
                  new_count: rows.filter((r) => r.status === 'new').length,
                  contacted_count: rows.filter((r) => r.status === 'contacted').length,
                  closed_count: rows.filter((r) => r.status === 'closed').length,
                },
              ],
            ];
          }

          if (/SELECT COUNT\(\*\) AS total FROM public_inquiries/i.test(normalized)) {
            let filtered = rows;
            let idx = 0;
            if (/pi\.inquiry_id = \?/i.test(normalized)) {
              const targetId = Number(params[idx++]);
              filtered = filtered.filter((r) => r.inquiry_id === targetId);
            }
            if (/pi\.status = \?/i.test(normalized)) {
              const st = params[idx++];
              filtered = filtered.filter((r) => r.status === st);
            }
            if (/pi\.full_name LIKE \?/i.test(normalized)) {
              const term = String(params[idx]).replace(/^%|%$/g, '').toLowerCase();
              filtered = filtered.filter(
                (r) =>
                  r.full_name.toLowerCase().includes(term) ||
                  r.phone.toLowerCase().includes(term) ||
                  String(r.email || '').toLowerCase().includes(term) ||
                  r.waste_type.toLowerCase().includes(term) ||
                  r.message.toLowerCase().includes(term)
              );
            }
            return [[{ total: filtered.length }]];
          }

          if (/FROM public_inquiries pi LEFT JOIN users u/i.test(normalized)) {
            let filtered = rows.slice();
            let idx = 0;
            if (/WHERE pi\.inquiry_id = \?/i.test(normalized)) {
              const targetId = Number(params[idx++]);
              const found = filtered.filter((r) => r.inquiry_id === targetId);
              return [found];
            }
            if (/pi\.inquiry_id = \?/i.test(normalized)) {
              const targetId = Number(params[idx++]);
              filtered = filtered.filter((r) => r.inquiry_id === targetId);
            }
            if (/pi\.status = \?/i.test(normalized)) {
              const st = params[idx++];
              filtered = filtered.filter((r) => r.status === st);
            }
            if (/pi\.full_name LIKE \?/i.test(normalized)) {
              const term = String(params[idx]).replace(/^%|%$/g, '').toLowerCase();
              idx += 5;
              filtered = filtered.filter(
                (r) =>
                  r.full_name.toLowerCase().includes(term) ||
                  r.phone.toLowerCase().includes(term) ||
                  String(r.email || '').toLowerCase().includes(term) ||
                  r.waste_type.toLowerCase().includes(term) ||
                  r.message.toLowerCase().includes(term)
              );
            }
            const limit = Number(params[idx++]);
            const offset = Number(params[idx++]);
            return [filtered.slice(offset, offset + limit)];
          }

          if (/SELECT inquiry_id, status FROM public_inquiries WHERE inquiry_id = \?/i.test(normalized)) {
            const targetId = Number(params[0]);
            const found = rows.find((r) => r.inquiry_id === targetId);
            return [found ? [{ inquiry_id: found.inquiry_id, status: found.status }] : []];
          }

          if (/UPDATE public_inquiries SET status = \?, updated_by = \?, updated_at = NOW\(\) WHERE inquiry_id = \?/i.test(normalized)) {
            const [nextStatus, updatedBy, targetId] = params;
            const target = rows.find((r) => r.inquiry_id === Number(targetId));
            if (target) {
              target.status = nextStatus;
              target.updated_by = updatedBy;
              target.updated_at = '2026-12-14T13:30:00.000Z';
              target.updated_by_name = 'Test manager';
              target.updated_by_role = 'manager';
            }
            return [{ affectedRows: target ? 1 : 0 }];
          }

          throw new Error(`Unexpected SQL in mock store: ${normalized}`);
        },
        activityLogger: async (actor, activityType, description, ipAddress) => {
          loggedActivities.push({ actor, activityType, description, ipAddress });
        },
      },
    };
  }

  before(async () => {
    const pwHash = await hashPassword(password);
    const specs = [
      ['manager', ROLES.MANAGER],
      ['admin', ROLES.ADMIN],
      ['superadmin', ROLES.SUPERADMIN],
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

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;

    for (const key of Object.keys(emails)) {
      sessions[key] = await loginAs(emails[key]);
    }
  });

  afterEach(() => {
    delete app.locals.managerInquiryDeps;
  });

  after(async () => {
    if (createdNotificationIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE id IN (?)', [createdNotificationIds]);
    }
    const uidList = Object.values(userIds).filter(Boolean);
    if (uidList.length > 0) {
      await pool.query('DELETE FROM activity_logs WHERE user_id IN (?)', [uidList]);
      await pool.query('DELETE FROM users WHERE user_id IN (?)', [uidList]);
    }
    if (createdSessionIds.size > 0) {
      await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [
        Array.from(createdSessionIds),
      ]);
    }
    await new Promise((resolve) => server.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  it('enforces 401 for unauthenticated and 403 for collector/individual on inquiry management endpoints', async () => {
    const unauthGet = await trackedFetch(`${baseUrl}/api/manager/inquiries`);
    assert.equal(unauthGet.status, 401);

    const colGet = await trackedFetch(`${baseUrl}/api/manager/inquiries`, {
      headers: { Cookie: sessions.collector.cookie },
    });
    assert.equal(colGet.status, 403);

    const indGet = await trackedFetch(`${baseUrl}/api/manager/inquiries`, {
      headers: { Cookie: sessions.individual.cookie },
    });
    assert.equal(indGet.status, 403);

    const colPatch = await trackedFetch(`${baseUrl}/api/manager/inquiries/1`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessions.collector.cookie,
        'X-CSRF-Token': sessions.collector.csrfToken,
      },
      body: JSON.stringify({ status: 'contacted' }),
    });
    assert.equal(colPatch.status, 403);
  });

  it('allows manager, admin, and superadmin to list, search, filter, and paginate inquiries', async () => {
    const store = makeMockInquiryStore([
      {
        inquiry_id: 1,
        full_name: 'Asha Kulkarni',
        phone: '9876543210',
        email: 'asha@example.com',
        address: 'Pune',
        waste_type: 'Laptops',
        message: 'Old office laptops',
        status: 'new',
        updated_by: null,
        updated_at: null,
        created_at: '2026-12-14T10:00:00.000Z',
        updated_by_name: null,
        updated_by_role: null,
      },
      {
        inquiry_id: 2,
        full_name: 'Rohan Mehta',
        phone: '9876543211',
        email: null,
        address: 'Mumbai',
        waste_type: 'Batteries',
        message: 'UPS batteries',
        status: 'contacted',
        updated_by: userIds.manager,
        updated_at: '2026-12-14T11:00:00.000Z',
        created_at: '2026-12-14T09:00:00.000Z',
        updated_by_name: 'Test manager',
        updated_by_role: 'manager',
      },
      {
        inquiry_id: 3,
        full_name: 'Neha Joshi',
        phone: '9876543212',
        email: 'neha@example.com',
        address: 'Nashik',
        waste_type: 'Monitors',
        message: 'CRT monitors',
        status: 'closed',
        updated_by: userIds.admin,
        updated_at: '2026-12-14T12:00:00.000Z',
        created_at: '2026-12-14T08:00:00.000Z',
        updated_by_name: 'Test admin',
        updated_by_role: 'admin',
      },
    ]);
    app.locals.managerInquiryDeps = store.deps;

    for (const roleKey of ['manager', 'admin', 'superadmin']) {
      const res = await trackedFetch(`${baseUrl}/api/manager/inquiries?page=1&per_page=5`, {
        headers: { Cookie: sessions[roleKey].cookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.status, 'success');
      assert.equal(body.inquiries.length, 3);
      assert.deepEqual(body.summary, { all: 3, new: 1, contacted: 1, closed: 1 });
    }

    const filterRes = await trackedFetch(
      `${baseUrl}/api/manager/inquiries?status=contacted&search=UPS`,
      { headers: { Cookie: sessions.manager.cookie } }
    );
    assert.equal(filterRes.status, 200);
    const filterBody = await filterRes.json();
    assert.equal(filterBody.inquiries.length, 1);
    assert.equal(filterBody.inquiries[0].inquiry_id, 2);
  });

  it('updates inquiry status, rejects invalid statuses, and logs activity', async () => {
    const store = makeMockInquiryStore([
      {
        inquiry_id: 7,
        full_name: 'Visitor Seven',
        phone: '9876543299',
        email: null,
        address: 'Pune',
        waste_type: 'Printers',
        message: 'Need pickup',
        status: 'new',
        updated_by: null,
        updated_at: null,
        created_at: '2026-12-14T10:00:00.000Z',
        updated_by_name: null,
        updated_by_role: null,
      },
    ]);
    app.locals.managerInquiryDeps = store.deps;

    const badStatusRes = await trackedFetch(`${baseUrl}/api/manager/inquiries/7`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessions.manager.cookie,
        'X-CSRF-Token': sessions.manager.csrfToken,
      },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(badStatusRes.status, 400);

    const notFoundRes = await trackedFetch(`${baseUrl}/api/manager/inquiries/999`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessions.manager.cookie,
        'X-CSRF-Token': sessions.manager.csrfToken,
      },
      body: JSON.stringify({ status: 'contacted' }),
    });
    assert.equal(notFoundRes.status, 404);

    const okRes = await trackedFetch(`${baseUrl}/api/manager/inquiries/7`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessions.manager.cookie,
        'X-CSRF-Token': sessions.manager.csrfToken,
      },
      body: JSON.stringify({ status: 'contacted' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.inquiry.status, 'contacted');
    assert.equal(okBody.inquiry.updated_by, userIds.manager);
    assert.ok(okBody.inquiry.updated_at);
    assert.equal(store.loggedActivities.length, 1);
    assert.equal(store.loggedActivities[0].activityType, 'manager_update_inquiry');
    assert.match(store.loggedActivities[0].description, /INQ-0007/);
  });

  it('creates privacy-safe staff notification on new public inquiry and restricts recipient scope', async () => {
    const notifyCalls = [];
    const created = await createPublicInquiry(
      {
        full_name: 'Private Visitor Name',
        phone: '9998887776',
        email: 'private@example.com',
        address: 'Secret Street 42',
        waste_type: 'Servers',
        message: 'Confidential message text',
      },
      {
        queryFn: async () => [{ insertId: 1 }],
        notifyQueryFn: async (sql, params) => {
          notifyCalls.push({ sql, params });
          return [{ insertId: 500 }];
        },
      }
    );
    assert.equal(created.inquiry_id, 1);
    assert.equal(notifyCalls.length, 1);
    assert.equal(notifyCalls[0].params[0], 'New Public Inquiry (INQ-0001)');
    assert.doesNotMatch(notifyCalls[0].params[1], /Private Visitor|9998887776|private@example\.com|Secret Street|Confidential/);

    // Verify notification scope across all roles using a scoped test notification row
    const [ins] = await pool.query(
      `INSERT INTO notifications (
         recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
       ) VALUES (NULL, 'New Public Inquiry (INQ-9999)', 'A new public e-waste inquiry has been submitted via the contact form.', 'public_inquiry', 0, 1, 'public_inquiry', 9999, NOW())`
    );
    createdNotificationIds.push(ins.insertId);

    for (const allowedRole of ['manager', 'admin', 'superadmin']) {
      const res = await trackedFetch(`${baseUrl}/api/notifications?page=1&per_page=20`, {
        headers: { Cookie: sessions[allowedRole].cookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(
        body.notifications.some((n) => Number(n.id) === ins.insertId),
        `Expected ${allowedRole} to receive public_inquiry notification`
      );
    }

    for (const blockedRole of ['collector', 'individual']) {
      const res = await trackedFetch(`${baseUrl}/api/notifications?page=1&per_page=20`, {
        headers: { Cookie: sessions[blockedRole].cookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(
        !body.notifications.some((n) => Number(n.id) === ins.insertId),
        `Expected ${blockedRole} NOT to receive public_inquiry notification`
      );
    }
  });
});
