import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  changeMobileNumber,
  confirmMobileOtp,
  fetchCsrfToken,
  fetchMobileVerificationSession,
  reportMobileOtpFailure,
  requestMobileOtpSlot,
} from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import {
  createPhoneRecaptchaVerifier,
  getFirebaseAuthInstance,
  isFirebasePhoneAuthConfigured,
  sendFirebaseOtp,
} from '../../config/firebase';
import { normalizePhoneToE164 } from '../../utils/phone';

const CHALLENGE_STORAGE_KEY = 'ef_mobile_challenge_token';
const OTP_REGEX = /^\d{6}$/;

function readInitialToken(locationState) {
  if (typeof locationState?.challengeToken === 'string' && locationState.challengeToken.trim()) {
    try {
      window.sessionStorage.setItem(CHALLENGE_STORAGE_KEY, locationState.challengeToken.trim());
    } catch {
      // Ignore storage failures safely
    }
    return locationState.challengeToken.trim();
  }
  try {
    return window.sessionStorage.getItem(CHALLENGE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function formatTimer(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function mapFirebaseOtpError(err) {
  const code = String(err?.code || '');
  if (code === 'auth/invalid-verification-code') {
    return 'Incorrect OTP code. Please check the 6-digit SMS code and try again.';
  }
  if (code === 'auth/code-expired') {
    return 'This OTP has expired. Please request a new OTP.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many SMS attempts for this mobile number. Please wait before trying again.';
  }
  if (code === 'auth/invalid-phone-number') {
    return 'The registered mobile number format was rejected by the SMS provider.';
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/missing-client-identifier') {
    return 'reCAPTCHA verification could not be completed. Please reload the page and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Phone Authentication is not enabled in Firebase Console yet. Enable Sign-in method -> Phone.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Authentication. Add it under Authorized domains in Firebase Console.';
  }
  if (code === 'auth/invalid-app-credential') {
    return 'Firebase app credential or reCAPTCHA validation failed. Verify VITE_FIREBASE_* keys and authorized domains.';
  }
  if (code === 'auth/quota-exceeded') {
    return 'Daily SMS quota exceeded on the authentication provider. Please try again later.';
  }
  return err?.message || 'Unable to process SMS verification right now.';
}

export function VerifyMobilePage() {
  const location = useLocation();
  const [challengeToken] = useState(() => readInitialToken(location.state));
  const initialEmailNotice = location.state?.emailNotice || '';
  const initialEmailDeliveryFailed = Boolean(location.state?.emailDeliveryFailed);
  const initialRegisteredEmail = location.state?.registeredEmail || '';

  const [sessionInfo, setSessionInfo] = useState(() =>
    location.state?.maskedPhone
      ? {
          masked_phone: location.state.maskedPhone,
          phone_e164: location.state.phoneE164 || '',
          phone_verified: false,
          email_verified: Boolean(location.state?.emailVerified),
          otp_sent: false,
          resend_cooldown_seconds: 0,
          resends_remaining: 5,
          attempts_remaining: 5,
          is_locked: false,
        }
      : null
  );
  const [loadingSession, setLoadingSession] = useState(Boolean(challengeToken));
  const [otp, setOtp] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [otpExpirySeconds, setOtpExpirySeconds] = useState(0);

  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [verifiedState, setVerifiedState] = useState(null);

  const [showChangePhone, setShowChangePhone] = useState(false);
  const [changePasswordInput, setChangePasswordInput] = useState('');
  const [changeNewPhoneInput, setChangeNewPhoneInput] = useState('');
  const [changingPhone, setChangingPhone] = useState(false);

  const confirmationRef = useRef(null);
  const recaptchaRef = useRef(null);
  const autoSendTriggeredRef = useRef(false);
  const firebaseConfigured = isFirebasePhoneAuthConfigured();

  const clearRecaptcha = useCallback(() => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore widget clear race
      }
      recaptchaRef.current = null;
    }
    if (typeof document !== 'undefined') {
      const container = document.getElementById('recaptcha-container');
      if (container) {
        container.replaceChildren();
      }
    }
  }, []);

  useEffect(() => clearRecaptcha, [clearRecaptcha]);

  const applySessionTiming = useCallback((session) => {
    if (!session) return;
    setSessionInfo(session);
    setCooldownSeconds(Number(session.resend_cooldown_seconds || 0));
    if (session.otp_expires_at) {
      const diff = Math.max(
        0,
        Math.floor((new Date(session.otp_expires_at).getTime() - Date.now()) / 1000)
      );
      setOtpExpirySeconds(diff);
    } else {
      setOtpExpirySeconds(0);
    }
  }, []);

  useEffect(() => {
    if (cooldownSeconds <= 0 && otpExpirySeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds((c) => (c > 0 ? c - 1 : 0));
      setOtpExpirySeconds((e) => (e > 0 ? e - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds, otpExpirySeconds]);

  const triggerSendOtp = useCallback(
    async ({ isAuto = false } = {}) => {
      if (!challengeToken || sendingOtp || verifiedState) return;
      if (!firebaseConfigured) {
        if (!isAuto) {
          setErrorMessage(
            'SMS OTP delivery cannot start because Firebase Web Phone Authentication keys are not configured.'
          );
        }
        return;
      }

      setSendingOtp(true);
      if (!isAuto) {
        setErrorMessage('');
        setStatusMessage('');
      }

      try {
        if (!getCsrfToken()) {
          await fetchCsrfToken();
        }
        const preCheck = await fetchMobileVerificationSession(challengeToken);
        if (!preCheck.ok || !preCheck.data?.session) {
          setErrorMessage(preCheck.data?.message || 'Unable to verify mobile session.');
          return;
        }
        const preSession = preCheck.data.session;
        applySessionTiming(preSession);
        if (preSession.is_locked) {
          setErrorMessage('Too many failed verification attempts. Please wait 15 minutes before retrying.');
          return;
        }
        if (preSession.resends_remaining <= 0) {
          setErrorMessage('Maximum OTP resend limit reached for this session. Please sign in again later.');
          return;
        }
        if (Number(preSession.resend_cooldown_seconds || 0) > 0) {
          setErrorMessage(`Please wait ${preSession.resend_cooldown_seconds} seconds before requesting a new OTP.`);
          return;
        }

        clearRecaptcha();
        const auth = getFirebaseAuthInstance();
        const verifier = createPhoneRecaptchaVerifier('recaptcha-container', auth);
        recaptchaRef.current = verifier;

        const targetPhone = preSession.phone_e164;
        const confirmation = await sendFirebaseOtp(targetPhone, verifier);
        confirmationRef.current = confirmation;

        const slotRes = await requestMobileOtpSlot(challengeToken);
        if (slotRes.ok && slotRes.data?.session) {
          applySessionTiming(slotRes.data.session);
        } else if (slotRes.data?.retry_after_seconds) {
          setCooldownSeconds(Number(slotRes.data.retry_after_seconds));
        }

        setStatusMessage(`A 6-digit verification code has been sent via SMS to ${preSession.masked_phone}.`);
      } catch (err) {
        clearRecaptcha();
        setErrorMessage(mapFirebaseOtpError(err));
      } finally {
        setSendingOtp(false);
      }
    },
    [applySessionTiming, challengeToken, clearRecaptcha, firebaseConfigured, sendingOtp, verifiedState]
  );

  useEffect(() => {
    if (!challengeToken) {
      return;
    }

    let cancelled = false;
    async function init() {
      try {
        if (!getCsrfToken()) {
          await fetchCsrfToken();
        }
        const res = await fetchMobileVerificationSession(challengeToken);
        if (cancelled) return;
        if (res.ok && res.data?.session) {
          const s = res.data.session;
          applySessionTiming(s);
          if (s.phone_verified) {
            setVerifiedState({
              phone_verified: true,
              email_verified: Boolean(s.email_verified),
              can_login: true,
              masked_phone: s.masked_phone,
              message: s.email_verified
                ? 'Your mobile number and email are verified. You can sign in now.'
                : 'Your mobile number is already verified. You can sign in now (email verification remains optional).',
            });
          } else if (
            firebaseConfigured &&
            !s.otp_sent &&
            !s.is_locked &&
            !autoSendTriggeredRef.current
          ) {
            autoSendTriggeredRef.current = true;
            window.setTimeout(() => {
              triggerSendOtp({ isAuto: true });
            }, 0);
          }
        } else {
          setErrorMessage(
            res.data?.message ||
              'Your mobile verification session could not be loaded. Please sign in to restart.'
          );
        }
      } catch {
        if (!cancelled) {
          setErrorMessage('Unable to connect to the server. Please try again.');
        }
      } finally {
        if (!cancelled) setLoadingSession(false);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [applySessionTiming, challengeToken, firebaseConfigured, triggerSendOtp]);

  async function handleVerifyOtp(e) {
    e.preventDefault();
    if (verifyingOtp || !challengeToken) return;
    setErrorMessage('');
    setStatusMessage('');

    const cleanOtp = otp.trim();
    if (!OTP_REGEX.test(cleanOtp)) {
      setErrorMessage('Please enter the valid 6-digit numeric OTP sent to your mobile.');
      return;
    }

    if (!firebaseConfigured || !confirmationRef.current) {
      setErrorMessage(
        firebaseConfigured
          ? 'Please click Send OTP first before entering the code.'
          : 'Mobile OTP verification is unavailable until Firebase SMS configuration is added.'
      );
      return;
    }

    setVerifyingOtp(true);
    try {
      const credential = await confirmationRef.current.confirm(cleanOtp);
      const firebaseIdToken = await credential.user.getIdToken(true);

      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await confirmMobileOtp(challengeToken, firebaseIdToken);
      if (res.ok && res.data?.status === 'success') {
        try {
          window.sessionStorage.removeItem(CHALLENGE_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setVerifiedState(res.data);
        setOtp('');
      } else {
        setErrorMessage(res.data?.message || 'Unable to verify mobile OTP.');
        if (res.data?.attempts_remaining !== undefined) {
          setSessionInfo((prev) =>
            prev ? { ...prev, attempts_remaining: res.data.attempts_remaining } : prev
          );
        }
      }
    } catch (err) {
      const fbMsg = mapFirebaseOtpError(err);
      if (!getCsrfToken()) {
        await fetchCsrfToken().catch(() => {});
      }
      const failRes = await reportMobileOtpFailure(challengeToken).catch(() => null);
      if (failRes?.data?.attempts_remaining !== undefined) {
        setSessionInfo((prev) =>
          prev
            ? {
                ...prev,
                attempts_remaining: failRes.data.attempts_remaining,
                is_locked: failRes.status === 429,
              }
            : prev
        );
      }
      setErrorMessage(failRes?.status === 429 ? failRes.data.message : fbMsg);
    } finally {
      setVerifyingOtp(false);
    }
  }

  async function handleChangePhone(e) {
    e.preventDefault();
    if (changingPhone || !challengeToken) return;
    setErrorMessage('');
    setStatusMessage('');

    const normalized = normalizePhoneToE164(changeNewPhoneInput);
    if (!normalized) {
      setErrorMessage('Please enter a valid mobile number (e.g. 9876543210 or +919876543210).');
      return;
    }
    if (!changePasswordInput) {
      setErrorMessage('Please enter your account password to confirm the mobile number change.');
      return;
    }

    setChangingPhone(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await changeMobileNumber(challengeToken, changePasswordInput, normalized);
      if (res.ok && res.data?.session) {
        applySessionTiming(res.data.session);
        confirmationRef.current = null;
        setOtp('');
        setChangePasswordInput('');
        setChangeNewPhoneInput('');
        setShowChangePhone(false);
        setStatusMessage(
          res.data.message || 'Mobile number updated. Requesting a new OTP shortly.'
        );
        if (firebaseConfigured) {
          window.setTimeout(() => {
            triggerSendOtp({ isAuto: true });
          }, 0);
        }
      } else {
        setErrorMessage(res.data?.message || 'Unable to change mobile number.');
      }
    } catch {
      setErrorMessage('Unable to connect to the server. Please try again.');
    } finally {
      setChangingPhone(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="card auth-card auth-card-wide" aria-busy={loadingSession}>
        <div className="auth-brand-header">
          <img src="/assets/lg.png" alt="Electrofine Logo" className="auth-brand-logo" />
          <h1 className="brand-title" style={{ margin: 0 }}>
            Verify Your Mobile Number
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          {sessionInfo?.masked_phone
            ? `Enter the 6-digit OTP sent to ${sessionInfo.masked_phone}`
            : 'Complete two-step mobile verification for your Individual account'}
        </p>

        <div id="recaptcha-container" />

        {!challengeToken ? (
          <div className="alert-error" role="alert">
            <p style={{ margin: '0 0 8px' }}>
              No active mobile verification session found. Please register or sign in with your email
              and password to continue verification.
            </p>
            <Link to="/login" className="text-link">
              Go to Sign In
            </Link>
          </div>
        ) : loadingSession ? (
          <p className="subtitle" style={{ textAlign: 'center', margin: '16px 0' }}>
            Loading mobile verification details...
          </p>
        ) : verifiedState ? (
          <div>
            <div className="alert-success" role="status">
              <p style={{ margin: '0 0 8px', fontWeight: 600 }}>
                Mobile Number Verified ({verifiedState.masked_phone || sessionInfo?.masked_phone})
              </p>
              <p style={{ margin: 0, fontSize: '0.9rem' }}>{verifiedState.message}</p>
            </div>

            {initialEmailDeliveryFailed && !verifiedState.email_verified && (
              <div className="alert-warning-box" role="alert">
                {initialEmailNotice ||
                  'Verification email could not be sent during registration. Request a new email link below.'}
              </div>
            )}

            <div className="otp-status-checklist">
              <div className="otp-status-row done">Mobile Verification: Completed (Sign in unlocked)</div>
              <div className={`otp-status-row ${verifiedState.email_verified ? 'done' : 'pending'}`}>
                Email Verification:{' '}
                {verifiedState.email_verified
                  ? 'Completed'
                  : 'Pending (optional — your account can sign in now)'}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
              <Link to="/login" className="btn btn-full">
                Proceed to Sign In
              </Link>
              {!verifiedState.email_verified && (
                <Link
                  to={
                    initialRegisteredEmail
                      ? `/resend-verification?email=${encodeURIComponent(initialRegisteredEmail)}`
                      : '/resend-verification'
                  }
                  className="btn btn-secondary btn-full"
                >
                  Resend Email Verification Link (Optional)
                </Link>
              )}
            </div>
          </div>
        ) : (
          <>
            {!firebaseConfigured && (
              <div className="alert-warning-box" role="alert">
                <strong>SMS Provider Setup Required:</strong> Firebase Web SDK configuration (
                <code>VITE_FIREBASE_*</code>) is not yet set in <code>client/.env</code>, so real SMS
                OTP cannot be dispatched from this environment until configured. You can still
                verify via your email link and sign in right away.
              </div>
            )}

            {initialEmailNotice && (
              <div
                className={initialEmailDeliveryFailed ? 'alert-warning-box' : 'alert-success'}
                role={initialEmailDeliveryFailed ? 'alert' : 'status'}
              >
                <p style={{ margin: '0 0 6px' }}>{initialEmailNotice}</p>
                {!sessionInfo?.email_verified && (
                  <p style={{ margin: 0, fontSize: '0.85rem' }}>
                    Verified via email link already?{' '}
                    <Link to="/login" className="text-link">
                      Sign In Directly
                    </Link>
                    {' · '}
                    <Link
                      to={
                        initialRegisteredEmail
                          ? `/resend-verification?email=${encodeURIComponent(initialRegisteredEmail)}`
                          : '/resend-verification'
                      }
                      className="text-link"
                    >
                      Resend Email Verification
                    </Link>
                  </p>
                )}
              </div>
            )}

            {statusMessage && (
              <div className="alert-success" role="status">
                {statusMessage}
              </div>
            )}

            {errorMessage && (
              <div className="alert-error" role="alert">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleVerifyOtp} noValidate className="auth-form">
              <div className="form-group">
                <div className="label-counter-row">
                  <label htmlFor="mobile-otp-code">6-Digit OTP Code</label>
                  {otpExpirySeconds > 0 && (
                    <span className="otp-timer-pill" aria-live="polite">
                      Expires in {formatTimer(otpExpirySeconds)}
                    </span>
                  )}
                </div>
                <input
                  id="mobile-otp-code"
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className="otp-digit-input"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="• • • • • •"
                  disabled={verifyingOtp || sessionInfo?.is_locked}
                />
                {sessionInfo && (
                  <span className="otp-meta-sub">
                    {sessionInfo.attempts_remaining} attempt(s) remaining ·{' '}
                    {sessionInfo.resends_remaining} resend(s) left
                  </span>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-full"
                disabled={verifyingOtp || sessionInfo?.is_locked}
              >
                {verifyingOtp ? 'Verifying OTP...' : 'Verify OTP'}
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={() => triggerSendOtp({ isAuto: false })}
                disabled={
                  sendingOtp ||
                  cooldownSeconds > 0 ||
                  sessionInfo?.is_locked ||
                  (sessionInfo && sessionInfo.resends_remaining <= 0)
                }
              >
                {sendingOtp
                  ? 'Sending OTP...'
                  : cooldownSeconds > 0
                    ? `Resend OTP in ${formatTimer(cooldownSeconds)}`
                    : sessionInfo?.otp_sent
                      ? 'Resend OTP'
                      : 'Send OTP'}
              </button>
            </form>

            <div className="otp-change-phone-wrap">
              <button
                type="button"
                className="text-link otp-change-toggle"
                onClick={() => {
                  setShowChangePhone((v) => !v);
                  setErrorMessage('');
                }}
              >
                {showChangePhone ? 'Hide Change Mobile Number' : 'Entered wrong mobile number? Change Number'}
              </button>

              {showChangePhone && (
                <form onSubmit={handleChangePhone} noValidate className="auth-form otp-change-form">
                  <div className="form-group">
                    <label htmlFor="change-phone-input">New Mobile Number</label>
                    <input
                      id="change-phone-input"
                      type="tel"
                      value={changeNewPhoneInput}
                      onChange={(e) => setChangeNewPhoneInput(e.target.value)}
                      placeholder="e.g. 9876543210 or +919876543210"
                      disabled={changingPhone}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="change-phone-password">Confirm Account Password</label>
                    <input
                      id="change-phone-password"
                      type="password"
                      autoComplete="current-password"
                      value={changePasswordInput}
                      onChange={(e) => setChangePasswordInput(e.target.value)}
                      placeholder="Enter your password to authorize change"
                      disabled={changingPhone}
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary btn-full" disabled={changingPhone}>
                    {changingPhone ? 'Updating Number...' : 'Update Mobile Number & Send OTP'}
                  </button>
                </form>
              )}
            </div>

            <p className="meta-note" style={{ textAlign: 'center' }}>
              <Link to="/login" className="text-link">
                Back to Sign In
              </Link>
              {' · '}
              <Link
                to={
                  initialRegisteredEmail
                    ? `/resend-verification?email=${encodeURIComponent(initialRegisteredEmail)}`
                    : '/resend-verification'
                }
                className="text-link"
              >
                Resend Email Verification
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
