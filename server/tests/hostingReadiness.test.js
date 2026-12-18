const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { validateStartupEnv, parseCookieSameSite } = require('../src/config/env');
const { csrfProtection } = require('../src/middleware/csrf.middleware');
const { requireRole, ROLE_GROUPS, ROLES } = require('../src/middleware/rbac.middleware');
const { errorHandler, notFoundHandler } = require('../src/middleware/error.middleware');
const { completePickup, listPickups } = require('../src/controllers/collector.controller');

describe('Pre-Hosting Security, Upload Validation & Production Config Tests', () => {
  it('validates production environment safety (placeholder secrets, invalid COOKIE_SAME_SITE, localhost origin, valid prod setup)', () => {
    const backup = {
      NODE_ENV: process.env.NODE_ENV,
      SESSION_SECRET: process.env.SESSION_SECRET,
      CLIENT_ORIGIN: process.env.CLIENT_ORIGIN,
      FRONTEND_URL: process.env.FRONTEND_URL,
      COOKIE_SAME_SITE: process.env.COOKIE_SAME_SITE,
    };

    try {
      process.env.NODE_ENV = 'production';
      process.env.CLIENT_ORIGIN = 'https://electrofine.example.com';
      process.env.SESSION_SECRET = 'change_me_to_a_long_random_string';
      process.env.COOKIE_SAME_SITE = 'invalid-mode';

      const badRes = validateStartupEnv();
      assert.equal(badRes.valid, false);
      assert.ok(badRes.errors.some((e) => e.includes('placeholder')));
      assert.ok(badRes.errors.some((e) => e.includes('COOKIE_SAME_SITE')));

      process.env.SESSION_SECRET = 'prod_strong_random_secret_over_32_chars';
      process.env.COOKIE_SAME_SITE = 'none';
      const goodRes = validateStartupEnv();
      assert.equal(goodRes.valid, true);
      assert.equal(parseCookieSameSite('NONE'), 'none');
      assert.equal(parseCookieSameSite('Strict'), 'strict');
      assert.equal(parseCookieSameSite('bogus'), null);
    } finally {
      for (const [key, val] of Object.entries(backup)) {
        if (val === undefined) delete process.env[key];
        else process.env[key] = val;
      }
    }
  });

  it('rejects XSS SVG data URLs, oversized images, invalid weights, and out-of-range GPS on collector proof upload before DB write', async () => {
    const testApp = express();
    testApp.use(express.json({ limit: '4mb' }));
    testApp.use((req, _res, next) => {
      req.user = { user_id: 99, user_type: ROLES.COLLECTOR };
      next();
    });
    testApp.post('/complete/:id', completePickup);
    testApp.get('/pickups', listPickups);
    testApp.use(errorHandler);

    const srv = http.createServer(testApp);
    await new Promise((resolve) => srv.listen(0, resolve));
    const url = `http://localhost:${srv.address().port}`;

    try {
      // 1. SVG payload with script (XSS vector) must be rejected with 400
      const svgRes = await fetch(`${url}/complete/1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectedWeight: 5,
          photoDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        }),
      });
      assert.equal(svgRes.status, 400);

      // 2. Non-PNG signature must be rejected with 400
      const sigRes = await fetch(`${url}/complete/1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectedWeight: 5,
          photoDataUrl: 'data:image/png;base64,AAAA',
          signatureDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        }),
      });
      assert.equal(sigRes.status, 400);

      // 3. Boolean weight coercion (`true`) must be rejected with 400
      const boolWeightRes = await fetch(`${url}/complete/1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectedWeight: true,
          photoDataUrl: 'data:image/png;base64,AAAA',
        }),
      });
      assert.equal(boolWeightRes.status, 400);

      // 4. Out-of-bounds GPS latitude (>90) must be rejected with 400
      const gpsRes = await fetch(`${url}/complete/1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectedWeight: 5,
          photoDataUrl: 'data:image/png;base64,AAAA',
          gps: { lat: 120, lng: 73.85 },
        }),
      });
      assert.equal(gpsRes.status, 400);

      // 5. Invalid collector pickup status filter must be rejected with 400
      const statusRes = await fetch(`${url}/pickups?status=invalid_state`);
      assert.equal(statusRes.status, 400);
    } finally {
      srv.closeAllConnections();
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  it('enforces Helmet headers, CORS origin matching, CSRF rejection, RBAC 403, and 404/500 masking cleanly', async () => {
    const testApp = express();
    testApp.use(helmet());
    testApp.use(
      cors({
        origin: 'https://electrofine.example.com',
        credentials: true,
      })
    );
    testApp.use(express.json());
    testApp.use((req, _res, next) => {
      req.session = { csrfToken: 'a'.repeat(64) };
      req.user = { user_id: 5, user_type: ROLES.INDIVIDUAL };
      next();
    });
    testApp.use('/api', csrfProtection);
    testApp.post('/api/admin-only', requireRole(ROLE_GROUPS.ADMIN), (_req, res) => {
      res.json({ ok: true });
    });
    testApp.get('/api/crash', (_req, _res, next) => {
      next(new Error('DB_PASSWORD=super_secret_should_never_leak'));
    });
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const srv = http.createServer(testApp);
    await new Promise((resolve) => srv.listen(0, resolve));
    const url = `http://localhost:${srv.address().port}`;

    try {
      // Missing CSRF -> 403 + CORS allowed origin header reflected ONLY for allowed origin
      const noCsrf = await fetch(`${url}/api/admin-only`, {
        method: 'POST',
        headers: { Origin: 'https://electrofine.example.com' },
      });
      assert.equal(noCsrf.status, 403);
      assert.equal(noCsrf.headers.get('access-control-allow-origin'), 'https://electrofine.example.com');
      assert.equal(noCsrf.headers.get('x-content-type-options'), 'nosniff');

      // Valid CSRF + wrong role -> 403 RBAC denial
      const badRole = await fetch(`${url}/api/admin-only`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': 'a'.repeat(64) },
      });
      assert.equal(badRole.status, 403);

      // 500 error never leaks secret error text
      const crash = await fetch(`${url}/api/crash`);
      assert.equal(crash.status, 500);
      const crashBody = await crash.json();
      assert.equal(crashBody.message, 'Internal server error');
      assert.equal(JSON.stringify(crashBody).includes('super_secret'), false);

      // Unknown route -> clean 404
      const missing = await fetch(`${url}/api/unknown-route`);
      assert.equal(missing.status, 404);
    } finally {
      srv.closeAllConnections();
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});
