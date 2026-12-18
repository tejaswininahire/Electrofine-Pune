const admin = require('firebase-admin');
const { env } = require('./env');
const { normalizePhoneToE164 } = require('../utils/validators');

const MAX_TOKEN_AGE_SECONDS = 15 * 60;

function validateFirebaseAdminConfig(firebaseConfig = env.firebase) {
  const projectId = String(firebaseConfig?.projectId || '').trim();
  const clientEmail = String(firebaseConfig?.clientEmail || '').trim();
  const privateKey = String(firebaseConfig?.privateKey || '').replace(/\\n/g, '\n').trim();

  const missingVars = [];
  if (!projectId || projectId.includes('your-firebase-project-id')) {
    missingVars.push('FIREBASE_PROJECT_ID');
  }
  if (!clientEmail || clientEmail.includes('your-firebase-project-id')) {
    missingVars.push('FIREBASE_CLIENT_EMAIL');
  }
  if (!privateKey || !privateKey.includes('BEGIN PRIVATE KEY') || privateKey.includes('REPLACE_WITH_YOUR_PRIVATE_KEY')) {
    missingVars.push('FIREBASE_PRIVATE_KEY');
  }

  return {
    valid: missingVars.length === 0,
    missingVars,
    projectId,
    clientEmail,
    privateKey,
  };
}

function getFirebaseAdminAuth(firebaseConfig = env.firebase) {
  const validation = validateFirebaseAdminConfig(firebaseConfig);
  if (!validation.valid) {
    const err = new Error('Firebase Admin credentials are not configured on the server.');
    err.code = 'FIREBASE_NOT_CONFIGURED';
    err.missingVars = validation.missingVars;
    throw err;
  }

  const appName = `electrofine-${validation.projectId}`;
  const existing = admin.apps.find((a) => a && a.name === appName);
  const firebaseApp =
    existing ||
    admin.initializeApp(
      {
        credential: admin.credential.cert({
          projectId: validation.projectId,
          clientEmail: validation.clientEmail,
          privateKey: validation.privateKey,
        }),
        projectId: validation.projectId,
      },
      appName
    );

  return firebaseApp.auth();
}

/**
 * Verifies a Firebase Phone Auth ID token via Firebase Admin SDK and returns the
 * verified E.164 phone number and Firebase UID. Never accepts unverified or non-phone tokens.
 */
async function verifyFirebasePhoneIdToken(idToken, options = {}) {
  const tokenStr = typeof idToken === 'string' ? idToken.trim() : '';
  if (!tokenStr || tokenStr.length > 16384 || tokenStr.split('.').length !== 3) {
    const err = new Error('Invalid Firebase ID token format.');
    err.code = 'FIREBASE_INVALID_TOKEN';
    throw err;
  }

  const authInstance = options.authInstance || getFirebaseAdminAuth(options.firebaseConfig || env.firebase);
  const decoded = await authInstance.verifyIdToken(tokenStr, true);

  const signInProvider = decoded?.firebase?.sign_in_provider;
  if (signInProvider !== 'phone') {
    const err = new Error('Token was not issued via Firebase Phone Authentication.');
    err.code = 'FIREBASE_INVALID_PROVIDER';
    throw err;
  }

  const verifiedPhone = normalizePhoneToE164(decoded?.phone_number || '');
  if (!verifiedPhone) {
    const err = new Error('Verified phone number missing or invalid in Firebase token.');
    err.code = 'FIREBASE_MISSING_PHONE';
    throw err;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof decoded.auth_time === 'number' && nowSec - decoded.auth_time > MAX_TOKEN_AGE_SECONDS) {
    const err = new Error('Firebase authentication session has expired. Please request a new OTP.');
    err.code = 'FIREBASE_TOKEN_STALE';
    throw err;
  }

  return {
    uid: decoded.uid,
    phoneNumber: verifiedPhone,
    authTime: decoded.auth_time || null,
  };
}

module.exports = {
  validateFirebaseAdminConfig,
  getFirebaseAdminAuth,
  verifyFirebasePhoneIdToken,
};
