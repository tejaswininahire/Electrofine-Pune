const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { hasLoginVerification, toSafeUser } = require('../src/middleware/auth.middleware');
const { normalizePhoneToE164, maskPhoneNumber } = require('../src/utils/validators');
const { verifyFirebasePhoneIdToken, validateFirebaseAdminConfig } = require('../src/config/firebaseAdmin');

describe('Individual Dual Verification Matrix & Firebase Guard Unit Tests', () => {
  it('allows Individual login if email_verified OR phone_verified is true, and blocks only when neither is verified', () => {
    assert.equal(hasLoginVerification({ user_type: 'individual', is_verified: 1, phone_verified: 0 }), true);
    assert.equal(hasLoginVerification({ user_type: 'individual', is_verified: 0, phone_verified: 1 }), true);
    assert.equal(hasLoginVerification({ user_type: 'individual', is_verified: 1, phone_verified: 1 }), true);
    assert.equal(hasLoginVerification({ user_type: 'individual', is_verified: 0, phone_verified: 0 }), false);
  });

  it('preserves strict email_verified = 1 requirement for Business, Collector, Manager, Admin, and Superadmin', () => {
    for (const role of ['business', 'collector', 'manager', 'admin', 'superadmin']) {
      assert.equal(hasLoginVerification({ user_type: role, is_verified: 1, phone_verified: 0 }), true);
      assert.equal(hasLoginVerification({ user_type: role, is_verified: 0, phone_verified: 1 }), false);
      assert.equal(hasLoginVerification({ user_type: role, is_verified: 0, phone_verified: 0 }), false);
    }
  });

  it('includes independent is_verified and phone_verified booleans in toSafeUser without exposing secrets', () => {
    const safe = toSafeUser({
      user_id: 42,
      first_name: 'Asha',
      last_name: 'Patil',
      email: 'asha@example.com',
      phone: '+919876543210',
      user_type: 'individual',
      status: 'active',
      is_verified: 0,
      phone_verified: 1,
      password: 'secret_hash_should_not_appear',
    });
    assert.equal(safe.is_verified, false);
    assert.equal(safe.phone_verified, true);
    assert.equal('password' in safe, false);
  });

  it('normalizes E.164 and masks Indian & international numbers without leaking prefix digits', () => {
    assert.equal(normalizePhoneToE164('9876543210'), '+919876543210');
    assert.equal(normalizePhoneToE164('+91 98765-43210'), '+919876543210');
    assert.equal(maskPhoneNumber('+919876543210'), '+91 ******3210');
    assert.equal(maskPhoneNumber('+16505553434'), '+1 ******3434');
    assert.equal(maskPhoneNumber('9876543210'), '******3210');
  });

  it('validates Firebase Admin config and strictly enforces phone provider, phone claim, and auth freshness', async () => {
    const missingCfg = validateFirebaseAdminConfig({ projectId: '', clientEmail: '', privateKey: '' });
    assert.equal(missingCfg.valid, false);
    assert.deepEqual(missingCfg.missingVars, [
      'FIREBASE_PROJECT_ID',
      'FIREBASE_CLIENT_EMAIL',
      'FIREBASE_PRIVATE_KEY',
    ]);

    await assert.rejects(
      () =>
        verifyFirebasePhoneIdToken('header.payload.sig', {
          authInstance: {
            verifyIdToken: async () => ({
              uid: 'u1',
              firebase: { sign_in_provider: 'password' },
              phone_number: '+919876543210',
              auth_time: Math.floor(Date.now() / 1000),
            }),
          },
        }),
      (err) => err.code === 'FIREBASE_INVALID_PROVIDER'
    );

    const valid = await verifyFirebasePhoneIdToken('header.payload.sig', {
      authInstance: {
        verifyIdToken: async () => ({
          uid: 'u2',
          firebase: { sign_in_provider: 'phone' },
          phone_number: '+919876543210',
          auth_time: Math.floor(Date.now() / 1000),
        }),
      },
    });
    assert.equal(valid.phoneNumber, '+919876543210');
  });
});
