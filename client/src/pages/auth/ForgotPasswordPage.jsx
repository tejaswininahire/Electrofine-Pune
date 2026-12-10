import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCsrfToken, forgotPasswordRequest } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    setFieldError('');
    setServerError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > 255) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const res = await forgotPasswordRequest(trimmedEmail);
      if (res.ok && res.data?.status === 'success') {
        setSuccessMessage(
          res.data.message ||
            'If an account exists for this email, password reset instructions have been sent.'
        );
        setEmail('');
      } else {
        setServerError(
          res.data?.message || 'Unable to process your request right now. Please try again.'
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
            Forgot Password
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          Enter your registered email to receive password reset instructions
        </p>

        {serverError && (
          <div className="alert-error" role="alert">
            {serverError}
          </div>
        )}

        {successMessage && (
          <div className="alert-success" role="status">
            {successMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <label htmlFor="forgot-email">Email Address</label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldError) setFieldError('');
              }}
              placeholder="you@example.com"
              aria-invalid={Boolean(fieldError)}
            />
            {fieldError && (
              <span className="field-error" role="alert">
                {fieldError}
              </span>
            )}
          </div>

          <button type="submit" className="btn btn-full" disabled={submitting}>
            {submitting ? 'Sending Instructions...' : 'Send Reset Instructions'}
          </button>
        </form>

        <p className="meta-note" style={{ textAlign: 'center' }}>
          <Link to="/login" className="text-link">
            Back to Sign In
          </Link>
        </p>
      </section>
    </main>
  );
}
