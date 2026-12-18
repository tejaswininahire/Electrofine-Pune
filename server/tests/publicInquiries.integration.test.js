const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');

describe('Public Inquiries Integration Tests', () => {
  let server;
  let baseUrl;
  const createdSessionIds = new Set();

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

  async function bootstrapCsrf() {
    const res = trackSessionFromResponse(await globalThis.fetch(`${baseUrl}/api/auth/csrf`));
    assert.equal(res.status, 200);
    const data = await res.json();
    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : [res.headers.get('set-cookie')].filter(Boolean);
    const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
    return { csrfToken: data.csrfToken, cookie };
  }

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
  });

  afterEach(() => {
    delete app.locals.inquiryDeps;
  });

  after(async () => {
    if (createdSessionIds.size > 0) {
      await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [
        Array.from(createdSessionIds),
      ]);
    }
    await new Promise((resolve) => server.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  it('rejects POST /api/inquiries without valid CSRF token (403)', async () => {
    const { cookie } = await bootstrapCsrf();

    const noTokenRes = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          full_name: 'Visitor One',
          phone: '9876543210',
          address: '123 Main St',
          waste_type: 'Laptops',
          message: 'Need pickup assistance',
        }),
      })
    );
    assert.equal(noTokenRes.status, 403);

    const badTokenRes = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': 'invalid-token',
        },
        body: JSON.stringify({
          full_name: 'Visitor One',
          phone: '9876543210',
          address: '123 Main St',
          waste_type: 'Laptops',
          message: 'Need pickup assistance',
        }),
      })
    );
    assert.equal(badTokenRes.status, 403);
  });

  it('submits anonymous inquiry without email (stores NULL) and with optional email', async () => {
    const recordedCalls = [];
    app.locals.inquiryDeps = {
      queryFn: async (sql, params) => {
        recordedCalls.push({ sql, params });
        return [{ insertId: recordedCalls.length + 100 }];
      },
    };

    const { csrfToken, cookie } = await bootstrapCsrf();

    const res1 = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          full_name: '  Asha Kulkarni  ',
          phone: '+91 9876543210',
          email: '',
          address: '45 Green Park, Pune',
          waste_type: 'Old Monitors',
          message: 'Please call me to arrange a pickup.',
        }),
      })
    );
    assert.equal(res1.status, 201);
    const body1 = await res1.json();
    assert.equal(body1.status, 'success');
    assert.equal(body1.inquiry_id, 101);
    assert.match(recordedCalls[0].sql, /INSERT INTO public_inquiries/i);
    assert.deepEqual(recordedCalls[0].params, [
      'Asha Kulkarni',
      '+91 9876543210',
      null,
      '45 Green Park, Pune',
      'Old Monitors',
      'Please call me to arrange a pickup.',
    ]);

    const res2 = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          full_name: 'Rohan Mehta',
          phone: '9876543211',
          email: 'ROHAN@Example.com',
          address: '90 MG Road, Pune',
          waste_type: 'Batteries',
          message: 'Have 5 old UPS batteries.',
        }),
      })
    );
    assert.equal(res2.status, 201);
    assert.equal(recordedCalls[1].params[2], 'rohan@example.com');
  });

  it('rejects missing required fields, invalid phone number, and invalid optional email (400)', async () => {
    let dbCalled = false;
    app.locals.inquiryDeps = {
      queryFn: async () => {
        dbCalled = true;
        return [{ insertId: 1 }];
      },
    };
    const { csrfToken, cookie } = await bootstrapCsrf();

    const missingRes = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ full_name: '', phone: '', address: '', waste_type: '', message: '' }),
      })
    );
    assert.equal(missingRes.status, 400);

    const badPhoneRes = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          full_name: 'Test User',
          phone: 'abc',
          address: 'Pune',
          waste_type: 'Cables',
          message: 'Call me',
        }),
      })
    );
    assert.equal(badPhoneRes.status, 400);
    const badPhoneBody = await badPhoneRes.json();
    assert.match(badPhoneBody.message, /phone/i);

    const badEmailRes = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          full_name: 'Test User',
          phone: '9876543210',
          email: 'not-an-email',
          address: 'Pune',
          waste_type: 'Cables',
          message: 'Call me',
        }),
      })
    );
    assert.equal(badEmailRes.status, 400);
    const badEmailBody = await badEmailRes.json();
    assert.match(badEmailBody.message, /email/i);
    assert.equal(dbCalled, false);
  });

  it('handles honeypot spam without writing to database', async () => {
    let dbCalled = false;
    app.locals.inquiryDeps = {
      queryFn: async () => {
        dbCalled = true;
        return [{ insertId: 999 }];
      },
    };
    const { csrfToken, cookie } = await bootstrapCsrf();

    const res = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          full_name: 'Bot User',
          phone: '9876543210',
          address: 'Spam St',
          waste_type: 'Laptops',
          message: 'Buy crypto',
          website: 'http://spam.example.com',
        }),
      })
    );
    assert.equal(res.status, 201);
    assert.equal(dbCalled, false);
  });

  it('masks database errors with generic HTTP 500 Internal server error', async () => {
    app.locals.inquiryDeps = {
      queryFn: async () => {
        const err = new Error('ER_NO_SUCH_TABLE: secret_db_detail');
        err.code = 'ER_NO_SUCH_TABLE';
        throw err;
      },
    };
    const { csrfToken, cookie } = await bootstrapCsrf();

    const res = trackSessionFromResponse(
      await globalThis.fetch(`${baseUrl}/api/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          full_name: 'Visitor',
          phone: '9876543210',
          address: 'Pune',
          waste_type: 'Monitors',
          message: 'Help needed',
        }),
      })
    );
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.message, 'Internal server error');
    assert.doesNotMatch(JSON.stringify(body), /ER_NO_SUCH_TABLE|secret_db_detail/);
  });

  it('enforces public inquiry rate limiting (429 after max attempts)', async () => {
    app.locals.inquiryDeps = {
      queryFn: async () => [{ insertId: 1 }],
    };
    const { csrfToken, cookie } = await bootstrapCsrf();

    let hit429 = false;
    for (let i = 0; i < 10; i++) {
      const res = trackSessionFromResponse(
        await globalThis.fetch(`${baseUrl}/api/inquiries`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookie,
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify({
            full_name: 'Visitor',
            phone: '9876543210',
            address: 'Pune',
            waste_type: 'Monitors',
            message: 'Inquiry',
          }),
        })
      );
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true);
  });
});
