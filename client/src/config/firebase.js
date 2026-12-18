import { getApps, initializeApp } from 'firebase/app';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth';

function getFirebaseConfig() {
  return {
    apiKey: String(import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
    authDomain: String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
    projectId: String(import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
    messagingSenderId: String(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
    appId: String(import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
  };
}

export function isFirebasePhoneAuthConfigured() {
  const cfg = getFirebaseConfig();
  if (!cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) {
    return false;
  }
  if (
    cfg.apiKey.includes('your_firebase') ||
    cfg.projectId.includes('your-project-id') ||
    cfg.appId.includes('your_firebase')
  ) {
    return false;
  }
  return true;
}

export function getFirebaseAuthInstance() {
  if (!isFirebasePhoneAuthConfigured()) {
    const err = new Error('Firebase Phone Authentication is not configured.');
    err.code = 'FIREBASE_CLIENT_NOT_CONFIGURED';
    throw err;
  }
  const cfg = getFirebaseConfig();
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(cfg);
  return getAuth(app);
}

export function createPhoneRecaptchaVerifier(containerId, auth) {
  return new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
}

export async function sendFirebaseOtp(phoneE164, recaptchaVerifier) {
  const auth = getFirebaseAuthInstance();
  return signInWithPhoneNumber(auth, phoneE164, recaptchaVerifier);
}
