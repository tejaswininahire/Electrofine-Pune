const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');

const { validateStartupEnv } = require('../src/config/env');
const {
  validateSmtpConfig,
  createTransporter,
  verifySmtpConnection,
} = require('../src/config/mailer');
const {
  buildVerificationLink,
  renderVerificationEmail,
} = require('../src/templates/emails/verifyEmail');
const {
  buildPasswordResetLink,
  renderPasswordResetEmail,
} = require('../src/templates/emails/resetPassword');
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendMailSafely,
} = require('../src/services/email.service');

describe('Phase 3 Stage 1 Email Infrastructure Tests', () => {
  it('validateSmtpConfig detects missing fields and invalid ports', () => {
    const missing = validateSmtpConfig({
      host: '',
      port: 587,
      user: '',
      pass: '',
      from: '',
    });
    assert.equal(missing.valid, false);
    assert.equal(missing.errorCode, 'MISSING_SMTP_CONFIG');
    assert.deepEqual(missing.missingVars, [
      'SMTP_HOST',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_FROM',
    ]);

    const badPort = validateSmtpConfig({
      host: 'smtp.example.com',
      port: 99999,
      user: 'user@example.com',
      pass: 'placeholder',
      from: 'no-reply@example.com',
    });
    assert.equal(badPort.valid, false);
    assert.equal(badPort.errorCode, 'INVALID_SMTP_PORT');

    const ok = validateSmtpConfig({
      host: 'smtp.example.com',
      port: 587,
      user: 'user@example.com',
      pass: 'placeholder',
      from: 'no-reply@example.com',
    });
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.missingVars, []);
  });

  it('verifySmtpConnection works with mock transporter and returns safe error code on failure', async () => {
    const okRes = await verifySmtpConnection({
      verify: async () => true,
    });
    assert.deepEqual(okRes, { ok: true });

    const failRes = await verifySmtpConnection({
      verify: async () => {
        const err = new Error('Invalid login for secret_user@example.com');
        err.code = 'EAUTH';
        throw err;
      },
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.errorCode, 'EAUTH');
    assert.equal('message' in failRes, false);
  });

  it('generates React frontend links using CLIENT_ORIGIN without double slashes', () => {
    const verifyUrl = buildVerificationLink('http://localhost:5173/', 'abc+123=');
    assert.equal(verifyUrl, 'http://localhost:5173/verify-email?token=abc%2B123%3D');

    const resetUrl = buildPasswordResetLink('https://electrofine.example.com/', 'tok_xyz');
    assert.equal(resetUrl, 'https://electrofine.example.com/reset-password?token=tok_xyz');
  });

  it('renders verification and reset templates with HTML escaping', () => {
    const ver = renderVerificationEmail({
      firstName: '<script>alert(1)</script>',
      verificationUrl: 'http://localhost:5173/verify-email?token=test123',
      expiryHours: 24,
    });
    assert.equal(ver.subject, 'Verify Your Electrofine Account');
    assert.ok(!ver.html.includes('<script>'));
    assert.ok(ver.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(ver.html.includes('http://localhost:5173/verify-email?token=test123'));
    assert.ok(ver.html.includes('Security Notice'));
    assert.ok(ver.html.includes('24 hours'));
    assert.ok(ver.text.includes('http://localhost:5173/verify-email?token=test123'));
    assert.ok(ver.text.includes('Security Notice'));

    const rst = renderPasswordResetEmail({
      firstName: 'Riddhi & Co',
      resetUrl: 'http://localhost:5173/reset-password?token=reset123',
      expiryHours: 1,
    });
    assert.equal(rst.subject, 'Electrofine: Password Reset Request');
    assert.ok(rst.html.includes('Riddhi &amp; Co'));
    assert.ok(rst.html.includes('http://localhost:5173/reset-password?token=reset123'));
  });

  it('sends verification and password reset emails via Nodemailer jsonTransport (no real emails)', async () => {
    const mockTransporter = nodemailer.createTransport({ jsonTransport: true });
    const smtpConfig = {
      from: 'no-reply@example.com',
      fromName: 'Electrofine Recycling Pvt. Ltd.',
    };

    const verResult = await sendVerificationEmail(
      { to: 'user@example.com', firstName: 'Riddhi', token: 'vtok_123' },
      { transporter: mockTransporter, smtpConfig, clientOrigin: 'http://localhost:5173' }
    );
    assert.equal(verResult.sent, true);
    assert.ok(verResult.messageId);

    const rstResult = await sendPasswordResetEmail(
      { to: 'user@example.com', firstName: 'Riddhi', token: 'rtok_456' },
      { transporter: mockTransporter, smtpConfig, clientOrigin: 'http://localhost:5173' }
    );
    assert.equal(rstResult.sent, true);
    assert.ok(rstResult.messageId);
  });

  it('sendMailSafely catches transport errors without exposing credentials or internal messages', async () => {
    const failingTransporter = {
      sendMail: async () => {
        const err = new Error('SMTP auth failed with secret_password_value');
        err.code = 'EAUTH';
        throw err;
      },
    };

    const result = await sendMailSafely(
      { to: 'user@example.com', subject: 'Test', text: 'Body' },
      {
        transporter: failingTransporter,
        smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine' },
      }
    );

    assert.deepEqual(result, { sent: false, errorCode: 'EMAIL_SEND_FAILED' });
    assert.equal(JSON.stringify(result).includes('secret_password_value'), false);
  });

  it('sendMailSafely handles SMTP connection timeouts and recipient rejections without false success', async () => {
    const timeoutTransporter = {
      sendMail: async () => {
        const err = new Error('Connection timeout');
        err.code = 'ETIMEDOUT';
        err.command = 'CONN';
        throw err;
      },
    };
    const timeoutResult = await sendMailSafely(
      { to: 'user@example.com', subject: 'Timeout Test', text: 'Body' },
      {
        transporter: timeoutTransporter,
        smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine' },
      }
    );
    assert.deepEqual(timeoutResult, { sent: false, errorCode: 'EMAIL_SEND_FAILED' });

    const rejectedTransporter = {
      sendMail: async () => ({ accepted: [], rejected: ['user@example.com'], messageId: null }),
    };
    const rejectedResult = await sendMailSafely(
      { to: 'user@example.com', subject: 'Rejected Test', text: 'Body' },
      {
        transporter: rejectedTransporter,
        smtpConfig: { from: 'no-reply@example.com', fromName: 'Electrofine' },
      }
    );
    assert.deepEqual(rejectedResult, { sent: false, errorCode: 'EMAIL_SEND_FAILED' });
  });

  it('createTransporter configures SMTP timeouts and TLS settings', () => {
    const transporter = createTransporter({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      user: 'user@example.com',
      pass: 'placeholder_pass',
      from: 'no-reply@example.com',
    });
    assert.equal(transporter.options.connectionTimeout, 10000);
    assert.equal(transporter.options.greetingTimeout, 10000);
    assert.equal(transporter.options.socketTimeout, 15000);
    assert.equal(transporter.options.requireTLS, true);
  });

  it('validateStartupEnv rejects localhost CLIENT_ORIGIN in production mode', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevOrigin = process.env.CLIENT_ORIGIN;
    try {
      process.env.NODE_ENV = 'production';
      process.env.CLIENT_ORIGIN = 'http://localhost:5173';
      const badProd = validateStartupEnv();
      assert.equal(badProd.valid, false);
      assert.ok(badProd.errors.some((e) => e.includes('localhost')));

      process.env.CLIENT_ORIGIN = 'https://electrofine.example.com';
      const okProd = validateStartupEnv();
      assert.equal(okProd.valid, true);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevOrigin === undefined) delete process.env.CLIENT_ORIGIN;
      else process.env.CLIENT_ORIGIN = prevOrigin;
    }
  });
});
