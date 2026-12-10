const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { hashPassword } = require('../src/utils/password');
const { sha256Hex } = require('../src/utils/crypto');
const { requireRole, ROLES } = require('../src/middleware/rbac.middleware');

describe('Phase 7 Stage 3 Collector QR Generation & Verification APIs', () => {
  let server;
  let baseUrl;
  const runId = Date.now();
  const password = 'QrTestPass@1';

  const emails = {
    collectorA: `qr_col_a_${runId}@example.com`,
    collectorB: `qr_col_b_${runId}@example.com`,
    customer: `qr_cust_${runId}@example.com`,
    business: `qr_biz_${runId}@example.com`,
    admin: `qr_adm_${runId}@example.com`,
  };

  const userIds = {};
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
        ['QR', key, email, pwHash, roleMap[key]]
      );
      userIds[key] = res.insertId;
    }

    const seeds = [
      [userIds.customer, 'Private Customer', emails.customer, '9998887776', 'Servers', 18.5, '99 Secret St', 'assigned', userIds.collectorA, 'Admin Secret Note'],
      [userIds.customer, 'Private Customer', emails.customer, '9998887776', 'Laptops', 5.0, '100 Secret St', 'assigned', userIds.collectorB, 'ColB Note'],
      [userIds.customer, 'Private Customer', emails.customer, '9998887776', 'TVs', 7.0, '101 Secret St', 'pending', null, 'Unassigned Note'],
      [userIds.customer, 'Private Customer', emails.customer, '9998887776', 'Done', 3.0, '102 Secret St', 'completed', userIds.collectorA, 'Done Note'],
    ];

    for (const s of seeds) {
      const [ins] = await pool.query(
        `INSERT INTO pickup_requests (user_id, name, email, phone, waste_type, quantity, address, status, assigned_collector_id, admin_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s
      );
      createdRequestIds.push(ins.insertId);
    }

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  after(async () => {
    const ids = Object.values(userIds).filter(Boolean);
    if (createdRequestIds.length > 0) {
      await pool.query('DELETE FROM pickup_requests WHERE request_id IN (?)', [createdRequestIds]);
    }
    if (ids.length > 0) {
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
    assert.equal(res.status, 200);
    const body = await res.json();
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { cookie, csrfToken: body.csrfToken, user: body.user };
  }

  it('generates hashed 24h QR tokens, enforces ownership/expiry/regeneration/revocation, rejects numeric IDs, and protects PII', async () => {
    const reqA = createdRequestIds[0];
    const reqB = createdRequestIds[1];
    const reqUnassigned = createdRequestIds[2];
    const reqCompleted = createdRequestIds[3];

    // Unauthenticated rejected
    const unauthRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqA}/qr`, { method: 'POST' });
    assert.equal(unauthRes.status, 403); // CSRF first on unauth POST

    const colA = await loginAs(emails.collectorA);
    const colB = await loginAs(emails.collectorB);

    // 1. Missing CSRF rejected
    const noCsrf = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqA}/qr`, {
      method: 'POST',
      headers: { Cookie: colA.cookie },
    });
    assert.equal(noCsrf.status, 403);

    // 2. Generate QR for assigned pickup
    const genRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqA}/qr`, {
      method: 'POST',
      headers: { Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
    });
    assert.equal(genRes.status, 200);
    const genBody = await genRes.json();
    assert.match(genBody.token, /^[a-f0-9]{64}$/);
    assert.ok(genBody.expires_at);

    // Verify DB stores SHA-256 hash only, never raw token, and 24h UTC expiry
    const [[dbRow]] = await pool.query(
      'SELECT qr_token_hash, TIMESTAMPDIFF(HOUR, UTC_TIMESTAMP(), qr_token_expires) AS hours_left FROM pickup_requests WHERE request_id = ?',
      [reqA]
    );
    assert.equal(dbRow.qr_token_hash, sha256Hex(genBody.token));
    assert.notEqual(dbRow.qr_token_hash, genBody.token);
    assert.ok(dbRow.hours_left >= 23 && dbRow.hours_left <= 24);

    // 3. Verify valid token: returns minimal operational info, omits PII, does not alter status
    const verRes = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({ token: genBody.token }),
    });
    assert.equal(verRes.status, 200);
    const verBody = await verRes.json();
    assert.equal(verBody.pickup.request_id, reqA);
    assert.equal(verBody.pickup.waste_type, 'Servers');
    assert.equal(verBody.pickup.status, 'assigned');
    assert.equal(verBody.pickup.email, undefined);
    assert.equal(verBody.pickup.phone, undefined);
    assert.equal(verBody.pickup.address, undefined);
    assert.equal(verBody.pickup.name, undefined);
    assert.equal(verBody.pickup.admin_notes, undefined);

    // 4. Reject numeric request-ID fallback and invalid tokens
    const numericRes = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({ token: String(reqA) }),
    });
    assert.equal(numericRes.status, 400);

    const invalidHexRes = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({ token: '0'.repeat(64) }),
    });
    assert.equal(invalidHexRes.status, 404);

    // 5. Other collector cannot generate, revoke, or verify Collector A's token
    const crossGen = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqA}/qr`, {
      method: 'POST',
      headers: { Cookie: colB.cookie, 'X-CSRF-Token': colB.csrfToken },
    });
    assert.equal(crossGen.status, 403);

    const crossVerify = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colB.cookie,
        'X-CSRF-Token': colB.csrfToken,
      },
      body: JSON.stringify({ token: genBody.token }),
    });
    assert.equal(crossVerify.status, 403);

    // Unassigned pickup rejected on generate
    const unassGen = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqUnassigned}/qr`, {
      method: 'POST',
      headers: { Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
    });
    assert.equal(unassGen.status, 403);

    // Completed pickup rejected on generate
    const compGen = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqCompleted}/qr`, {
      method: 'POST',
      headers: { Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
    });
    assert.equal(compGen.status, 400);

    // 6. Regeneration invalidates previous token
    const regenRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqA}/qr`, {
      method: 'POST',
      headers: { Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
    });
    assert.equal(regenRes.status, 200);
    const regenBody = await regenRes.json();
    assert.notEqual(regenBody.token, genBody.token);

    const oldTokenVer = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({ token: genBody.token }),
    });
    assert.equal(oldTokenVer.status, 404);

    // 7. Expired token rejected with 410
    await pool.query(
      'UPDATE pickup_requests SET qr_token_expires = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE request_id = ?',
      [reqA]
    );
    const expVer = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: colA.cookie,
        'X-CSRF-Token': colA.csrfToken,
      },
      body: JSON.stringify({ token: regenBody.token }),
    });
    assert.equal(expVer.status, 410);

    // 8. Revoke clears token hash & expiry
    const revRes = await trackedFetch(`${baseUrl}/api/collector/pickups/${reqA}/qr`, {
      method: 'DELETE',
      headers: { Cookie: colA.cookie, 'X-CSRF-Token': colA.csrfToken },
    });
    assert.equal(revRes.status, 200);
    const [[revRow]] = await pool.query(
      'SELECT qr_token_hash, qr_token_expires FROM pickup_requests WHERE request_id = ?',
      [reqA]
    );
    assert.equal(revRow.qr_token_hash, null);
    assert.equal(revRow.qr_token_expires, null);
  });

  it('rejects non-collector roles with 403 on QR endpoints', async () => {
    for (const key of ['customer', 'business', 'admin']) {
      const sess = await loginAs(emails[key]);
      const g = await trackedFetch(`${baseUrl}/api/collector/pickups/${createdRequestIds[0]}/qr`, {
        method: 'POST',
        headers: { Cookie: sess.cookie, 'X-CSRF-Token': sess.csrfToken },
      });
      assert.equal(g.status, 403);

      const v = await trackedFetch(`${baseUrl}/api/collector/qr/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sess.cookie,
          'X-CSRF-Token': sess.csrfToken,
        },
        body: JSON.stringify({ token: 'a'.repeat(64) }),
      });
      assert.equal(v.status, 403);
    }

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
