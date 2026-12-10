import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCsrfToken, verifyEmailRequest } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleVerifyClick() {
    if (submitting || verified || !token) return;

    setSubmitting(true);
    setErrorMessage('');
    setMessage('');

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const res = await verifyEmailRequest(token);
      if (res.ok && res.data?.status === 'success') {
        setVerified(true);
        setMessage(res.data.message || 'Email verified successfully. You can now log in.');
      } else {
        setErrorMessage(
          res.data?.message || 'Verification failed. The link may be invalid or expired.'
        );
      }
    } catch {
      setErrorMessage('Unable to connect to the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="card auth-card">
        <div className="auth-brand-header">
          <img src="/assets/lg.png" alt="Electrofine Logo" className="auth-brand-logo" />
          <h1 className="brand-title" style={{ margin: 0 }}>
            Verify Your Email
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          Confirm your email address to activate your Electrofine account
        </p>

        {!token ? (
          <>
            <div className="alert-error" role="alert">
              Verification link is missing or incomplete.
            </div>
            <p className="meta-note" style={{ textAlign: 'center' }}>
              <Link to="/resend-verification" className="text-link">
                Request a new verification email
              </Link>
              {' · '}
              <Link to="/login" className="text-link">
                Back to Sign In
              </Link>
            </p>
          </>
        ) : verified ? (
          <>
            <div className="alert-success" role="status">
              {message}
            </div>
            <Link to="/login" className="btn btn-full">
              Proceed to Sign In
            </Link>
          </>
        ) : (
          <>
            {errorMessage && (
              <div className="alert-error" role="alert">
                <p style={{ margin: '0 0 8px' }}>{errorMessage}</p>
                <Link to="/resend-verification" className="text-link">
                  Request a new verification email
                </Link>
              </div>
            )}

            <p style={{ margin: '0 0 20px', fontSize: '0.95rem' }}>
              Click the button below to confirm your email address.
            </p>

            <button
              type="button"
              className="btn btn-full"
              onClick={handleVerifyClick}
              disabled={submitting}
            >
              {submitting ? 'Verifying...' : 'Verify Email'}
            </button>

            <p className="meta-note" style={{ textAlign: 'center' }}>
              <Link to="/resend-verification" className="text-link">
                Resend Verification Email
              </Link>
              {' · '}
              <Link to="/login" className="text-link">
                Back to Sign In
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
