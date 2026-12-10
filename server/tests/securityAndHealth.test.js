const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const app = require('../src/app');
const { pool } = require('../src/config/db');
const { closeSessionStore } = require('../src/config/session');
const { errorHandler } = require('../src/middleware/error.middleware');
const { env } = require('../src/config/env');

describe('Phase 12 Security Fixes (M-1 Error Responses & L-2 Health Diagnostics)', () => {
  let appServer;
  let appBaseUrl;
  let errServer;
  let errBaseUrl;

  before(async () => {
    appServer = http.createServer(app);
    await new Promise((resolve) => appServer.listen(0, resolve));
    appBaseUrl = `http://localhost:${appServer.address().port}`;

    const errApp = express();
    errApp.get('/boom-sql', (req, res, next) => {
      const err = new Error("ER_ACCESS_DENIED_ERROR: Access denied for user 'root'@'localhost'");
      err.statusCode = 500;
      next(err);
    });
    errApp.get('/boom-default', (req, res, next) => {
      next(new Error('Unexpected stack leak details'));
    });
    errApp.get('/bad-request', (req, res, next) => {
      const err = new Error('Validation failed: quantity must be positive');
      err.statusCode = 400;
      next(err);
    });
    errApp.get('/forbidden', (req, res, next) => {
      const err = new Error('Access denied.');
      err.statusCode = 403;
      next(err);
    });
    errApp.use(errorHandler);

    errServer = http.createServer(errApp);
    await new Promise((resolve) => errServer.listen(0, resolve));
    errBaseUrl = `http://localhost:${errServer.address().port}`;
  });

  afterEach(() => {
    delete app.locals.healthCheckDb;
    delete app.locals.healthNodeEnv;
  });

  after(async () => {
    appServer.closeAllConnections();
    errServer.closeAllConnections();
    await new Promise((resolve) => appServer.close(resolve));
    await new Promise((resolve) => errServer.close(resolve));
    await closeSessionStore();
    await pool.end();
  });

  it('M-1: masks 5xx internal error details in development, staging, and production while preserving 4xx messages', async () => {
    const originalEnv = env.nodeEnv;
    try {
      for (const mode of ['development', 'staging', 'production']) {
        env.nodeEnv = mode;

        const r500 = await fetch(`${errBaseUrl}/boom-sql`);
        assert.equal(r500.status, 500);
        const b500 = await r500.json();
        assert.equal(b500.status, 'error');
        assert.equal(b500.message, 'Internal server error');
        assert.ok(!JSON.stringify(b500).includes('ER_ACCESS_DENIED_ERROR'));

        const rDefault = await fetch(`${errBaseUrl}/boom-default`);
        assert.equal(rDefault.status, 500);
        const bDefault = await rDefault.json();
        assert.equal(bDefault.message, 'Internal server error');

        const r400 = await fetch(`${errBaseUrl}/bad-request`);
        assert.equal(r400.status, 400);
        const b400 = await r400.json();
        assert.equal(b400.message, 'Validation failed: quantity must be positive');

        const r403 = await fetch(`${errBaseUrl}/forbidden`);
        assert.equal(r403.status, 403);
        const b403 = await r403.json();
        assert.equal(b403.message, 'Access denied.');
      }
    } finally {
      env.nodeEnv = originalEnv;
    }
  });

  it('L-2: returns healthy status in both development and production', async () => {
    app.locals.healthCheckDb = async () => ({ connected: true });

    for (const mode of ['development', 'production']) {
      app.locals.healthNodeEnv = mode;
      const res = await fetch(`${appBaseUrl}/api/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.status, 'ok');
      assert.equal(body.database, 'connected');
      assert.equal(body.environment, mode);
      assert.equal(body.databaseError, undefined);
      assert.equal(body.missingEnvVars, undefined);
    }
  });

  it('L-2: hides databaseError and missingEnvVars in production while preserving development diagnostics', async () => {
    app.locals.healthCheckDb = async () => ({
      connected: false,
      errorCode: 'ECONNREFUSED',
      missingVars: ['DB_HOST', 'DB_NAME'],
    });

    app.locals.healthNodeEnv = 'development';
    const devRes = await fetch(`${appBaseUrl}/api/health`);
    assert.equal(devRes.status, 503);
    const devBody = await devRes.json();
    assert.equal(devBody.status, 'degraded');
    assert.equal(devBody.database, 'disconnected');
    assert.equal(devBody.databaseError, 'ECONNREFUSED');
    assert.deepEqual(devBody.missingEnvVars, ['DB_HOST', 'DB_NAME']);

    app.locals.healthNodeEnv = 'production';
    const prodRes = await fetch(`${appBaseUrl}/api/health`);
    assert.equal(prodRes.status, 503);
    const prodBody = await prodRes.json();
    assert.equal(prodBody.status, 'degraded');
    assert.equal(prodBody.database, 'disconnected');
    assert.equal(prodBody.databaseError, undefined);
    assert.equal(prodBody.missingEnvVars, undefined);
  });
});
