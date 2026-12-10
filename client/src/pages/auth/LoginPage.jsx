import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getDefaultRouteForRole } from '../../utils/roles';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { isLoading, isAuthenticated, user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const notice = location.state?.notice || '';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isLoading) {
    return (
      <main className="app-shell">
        <section className="card" aria-busy="true">
          <p className="subtitle" style={{ margin: 0 }}>
            Checking session...
          </p>
        </section>
      </main>
    );
  }

  if (isAuthenticated && user) {
    return <Navigate to={getDefaultRouteForRole(user.user_type)} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await login(trimmedEmail, password);
      if (result.ok && result.user) {
        navigate(getDefaultRouteForRole(result.user.user_type), { replace: true });
      } else {
        setErrorMessage(result.message || 'Invalid email or password.');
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
            Electrofine Sign In
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          Access your e-waste consultancy account
        </p>

        {notice && (
          <div className="alert-success" role="status">
            {notice}
          </div>
        )}

        {errorMessage && (
          <div className="alert-error" role="alert">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <div className="password-input-wrap">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-full" disabled={submitting}>
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <p className="meta-note" style={{ textAlign: 'center' }}>
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-link">
            Register
          </Link>
          {' · '}
          <Link to="/forgot-password" className="text-link">
            Forgot Password?
          </Link>
          {' · '}
          <Link to="/resend-verification" className="text-link">
            Resend Verification
          </Link>
          {' · '}
          <Link to="/" className="text-link">
            Back to Home
          </Link>
        </p>
      </section>
    </main>
  );
}
