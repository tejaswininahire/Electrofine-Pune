import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { changePasswordRequest, fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardRouteForRole } from '../../utils/roles';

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

export function ChangePasswordPage() {
  const { user, handlePasswordChanged, refreshSession } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    setServerError('');
    const errors = {};

    if (!currentPassword) {
      errors.currentPassword = 'Current password is required.';
    }

    if (!isStrongPassword(newPassword)) {
      errors.newPassword =
        'New password must be 8+ characters (max 72 bytes) with uppercase, lowercase, a number, and a special character.';
    } else if (currentPassword && newPassword === currentPassword) {
      errors.newPassword = 'New password must be different from your current password.';
    }

    if (!confirmNewPassword) {
      errors.confirmNewPassword = 'Please confirm your new password.';
    } else if (newPassword !== confirmNewPassword) {
      errors.confirmNewPassword = 'New passwords do not match.';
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

      const res = await changePasswordRequest({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });

      if (res.ok && res.data?.status === 'success') {
        const notice =
          res.data.message ||
          'Password updated successfully. Please log in again with your new password.';
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        await handlePasswordChanged();
        navigate('/login', { replace: true, state: { notice } });
        return;
      }

      if (res.status === 401) {
        await refreshSession();
        return;
      }

      setServerError(res.data?.message || 'Unable to change password. Please try again.');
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
            Change Password
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          Update your account password. All active sessions will be signed out.
        </p>

        {serverError && (
          <div className="alert-error" role="alert">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <label htmlFor="current-password">Current Password</label>
            <div className="password-input-wrap">
              <input
                id="current-password"
                name="currentPassword"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (fieldErrors.currentPassword) {
                    setFieldErrors((p) => ({ ...p, currentPassword: '' }));
                  }
                }}
                placeholder="Enter your current password"
                aria-invalid={Boolean(fieldErrors.currentPassword)}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
              >
                {showCurrent ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.currentPassword && (
              <span className="field-error" role="alert">
                {fieldErrors.currentPassword}
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="new-password">New Password</label>
            <div className="password-input-wrap">
              <input
                id="new-password"
                name="newPassword"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (fieldErrors.newPassword) {
                    setFieldErrors((p) => ({ ...p, newPassword: '' }));
                  }
                }}
                placeholder="Minimum 8 chars, upper, lower, digit, symbol"
                aria-invalid={Boolean(fieldErrors.newPassword)}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowNew((v) => !v)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
              >
                {showNew ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.newPassword && (
              <span className="field-error" role="alert">
                {fieldErrors.newPassword}
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="confirm-new-password">Confirm New Password</label>
            <div className="password-input-wrap">
              <input
                id="confirm-new-password"
                name="confirmNewPassword"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => {
                  setConfirmNewPassword(e.target.value);
                  if (fieldErrors.confirmNewPassword) {
                    setFieldErrors((p) => ({ ...p, confirmNewPassword: '' }));
                  }
                }}
                placeholder="Re-enter your new password"
                aria-invalid={Boolean(fieldErrors.confirmNewPassword)}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm new password' : 'Show confirm new password'}
              >
                {showConfirm ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.confirmNewPassword && (
              <span className="field-error" role="alert">
                {fieldErrors.confirmNewPassword}
              </span>
            )}
          </div>

          <button type="submit" className="btn btn-full" disabled={submitting}>
            {submitting ? 'Updating Password...' : 'Update Password'}
          </button>
        </form>

        <p className="meta-note" style={{ textAlign: 'center' }}>
          <Link to={getDashboardRouteForRole(user?.user_type)} className="text-link">
            Back to Dashboard
          </Link>
        </p>
      </section>
    </main>
  );
}
