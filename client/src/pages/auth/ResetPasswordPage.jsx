import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCsrfToken, resetPasswordRequest } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';

function isStrongPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    new TextEncoder().encode(password).length <= 72 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting || successMessage || !token) return;

    setServerError('');
    const errors = {};

    if (!isStrongPassword(password)) {
      errors.password =
        'Password must be 8+ characters (max 72 bytes) with uppercase, lowercase, a number, and a special character.';
    }
    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your new password.';
    } else if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const res = await resetPasswordRequest({
        token,
        password,
        confirmPassword,
      });

      if (res.ok && res.data?.status === 'success') {
        setSuccessMessage(
          res.data.message || 'Password has been reset successfully. You can now log in.'
        );
        setPassword('');
        setConfirmPassword('');
      } else {
        setServerError(
          res.data?.message || 'Password reset failed. The link may be invalid or expired.'
        );
      }
    } catch {
      setServerError('Unable to connect to the server. Please try again.');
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
            Reset Password
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          Choose a strong new password for your Electrofine account
        </p>

        {!token ? (
          <>
            <div className="alert-error" role="alert">
              Password reset link is missing or incomplete.
            </div>
            <p className="meta-note" style={{ textAlign: 'center' }}>
              <Link to="/forgot-password" className="text-link">
                Request a new reset link
              </Link>
              {' · '}
              <Link to="/login" className="text-link">
                Back to Sign In
              </Link>
            </p>
          </>
        ) : successMessage ? (
          <>
            <div className="alert-success" role="status">
              {successMessage}
            </div>
            <Link to="/login" className="btn btn-full">
              Proceed to Sign In
            </Link>
          </>
        ) : (
          <>
            {serverError && (
              <div className="alert-error" role="alert">
                <p style={{ margin: '0 0 8px' }}>{serverError}</p>
                <Link to="/forgot-password" className="text-link">
                  Request a new reset link
                </Link>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="auth-form">
              <div className="form-group">
                <label htmlFor="reset-password">New Password</label>
                <div className="password-input-wrap">
                  <input
                    id="reset-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((p) => ({ ...p, password: '' }));
                      }
                    }}
                    placeholder="Minimum 8 chars, upper, lower, digit, symbol"
                    aria-invalid={Boolean(fieldErrors.password)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                {fieldErrors.password && (
                  <span className="field-error" role="alert">
                    {fieldErrors.password}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="reset-confirm-password">Confirm New Password</label>
                <div className="password-input-wrap">
                  <input
                    id="reset-confirm-password"
                    name="confirmPassword"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (fieldErrors.confirmPassword) {
                        setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                      }
                    }}
                    placeholder="Re-enter your new password"
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showConfirm ? 'Hide' : 'Show'}
                  </button>
                </div>
                {fieldErrors.confirmPassword && (
                  <span className="field-error" role="alert">
                    {fieldErrors.confirmPassword}
                  </span>
                )}
              </div>

              <button type="submit" className="btn btn-full" disabled={submitting}>
                {submitting ? 'Resetting Password...' : 'Reset Password'}
              </button>
            </form>

            <p className="meta-note" style={{ textAlign: 'center' }}>
              <Link to="/forgot-password" className="text-link">
                Request a new reset link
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
