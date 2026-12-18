import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { fetchCsrfToken, registerRequest } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { normalizePhoneToE164 } from '../../utils/phone';
import { getDefaultRouteForRole } from '../../utils/roles';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

function getUtf8ByteLength(value) {
  return new TextEncoder().encode(String(value || '')).length;
}

function validateForm(values) {
  const errors = {};

  const firstName = values.first_name.trim();
  const lastName = values.last_name.trim();
  const email = values.email.trim();
  const phone = values.phone.trim();
  const { password, confirm_password: confirmPassword, user_type: userType, terms } = values;

  if (!firstName) {
    errors.first_name = 'First name is required.';
  } else if (firstName.length > 100) {
    errors.first_name = 'First name must be 100 characters or fewer.';
  }

  if (!lastName) {
    errors.last_name = 'Last name is required.';
  } else if (lastName.length > 100) {
    errors.last_name = 'Last name must be 100 characters or fewer.';
  }

  if (!email || !EMAIL_REGEX.test(email) || email.length > 255) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!phone) {
    errors.phone = 'Phone number is required.';
  } else if (userType === 'individual') {
    if (!normalizePhoneToE164(phone)) {
      errors.phone =
        'Please enter a valid 10-digit mobile number or international format (e.g. +919876543210).';
    }
  } else if (!PHONE_REGEX.test(phone)) {
    errors.phone = 'Please enter a valid phone number (7–20 digits or phone symbols).';
  }

  if (userType !== 'individual' && userType !== 'business') {
    errors.user_type = 'Please select Individual or Business.';
  }

  if (
    !password ||
    password.length < 8 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    errors.password =
      'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.';
  } else if (getUtf8ByteLength(password) > 72) {
    errors.password = 'Password must not exceed 72 UTF-8 bytes.';
  }

  if (!confirmPassword) {
    errors.confirm_password = 'Please confirm your password.';
  } else if (password !== confirmPassword) {
    errors.confirm_password = 'Passwords do not match.';
  }

  if (!terms) {
    errors.terms = 'You must accept the Terms and Conditions.';
  }

  return errors;
}

export function RegisterPage() {
  const { isLoading, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    user_type: 'individual',
    password: '',
    confirm_password: '',
    terms: false,
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [deliveryWarning, setDeliveryWarning] = useState('');
  const [lastRegisteredEmail, setLastRegisteredEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    const nextValue = type === 'checkbox' ? checked : value;
    setForm((prev) => ({ ...prev, [name]: nextValue }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    setServerError('');
    setSuccessMessage('');
    setDeliveryWarning('');
    setLastRegisteredEmail('');

    const errors = validateForm(form);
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

      const submittedEmail = form.email.trim().toLowerCase();
      const res = await registerRequest({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: submittedEmail,
        phone: form.phone.trim(),
        user_type: form.user_type,
        password: form.password,
        confirm_password: form.confirm_password,
        terms: form.terms,
      });

      const isDeliveryWarning =
        res.status === 202 ||
        res.data?.status === 'warning' ||
        res.data?.email_dispatched === false;
      const mobileVerif = res.data?.mobile_verification;

      if (mobileVerif?.required && mobileVerif?.challenge_token) {
        try {
          window.sessionStorage.setItem('ef_mobile_challenge_token', mobileVerif.challenge_token);
        } catch {
          // Ignore storage limitations
        }
        navigate('/verify-mobile', {
          replace: true,
          state: {
            challengeToken: mobileVerif.challenge_token,
            maskedPhone: mobileVerif.masked_phone,
            phoneE164: mobileVerif.phone_e164,
            emailVerified: false,
            registeredEmail: submittedEmail,
            emailDeliveryFailed: isDeliveryWarning,
            emailNotice: res.data?.message || '',
          },
        });
        return;
      }

      if (isDeliveryWarning) {
        setLastRegisteredEmail(submittedEmail);
        setDeliveryWarning(
          res.data?.message ||
            'Your account registration was saved, but we could not send the verification email right now. Please use Resend Verification shortly.'
        );
        setForm({
          first_name: '',
          last_name: '',
          email: '',
          phone: '',
          user_type: 'individual',
          password: '',
          confirm_password: '',
          terms: false,
        });
      } else if (res.ok && res.data?.status === 'success') {
        setLastRegisteredEmail(submittedEmail);
        setSuccessMessage(
          res.data.message ||
            'Please check your email inbox for a verification link to activate your account.'
        );
        setForm({
          first_name: '',
          last_name: '',
          email: '',
          phone: '',
          user_type: 'individual',
          password: '',
          confirm_password: '',
          terms: false,
        });
      } else {
        setServerError(res.data?.message || 'Registration failed. Please check your details.');
      }
    } catch {
      setServerError('Unable to connect to the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="card auth-card auth-card-wide">
        <div className="auth-brand-header">
          <img src="/assets/lg.png" alt="Electrofine Logo" className="auth-brand-logo" />
          <h1 className="brand-title" style={{ margin: 0 }}>
            Create Electrofine Account
          </h1>
        </div>
        <p className="subtitle" style={{ textAlign: 'center' }}>
          Register as an individual or business e-waste contributor
        </p>

        {serverError && (
          <div className="alert-error" role="alert">
            {serverError}
          </div>
        )}

        {deliveryWarning && (
          <div
            role="alert"
            style={{
              padding: '12px 14px',
              borderRadius: '8px',
              background: '#fffbeb',
              border: '1px solid #f59e0b',
              color: '#92400e',
              marginBottom: '16px',
            }}
          >
            <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{deliveryWarning}</p>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              Click{' '}
              <Link
                to={
                  lastRegisteredEmail
                    ? `/resend-verification?email=${encodeURIComponent(lastRegisteredEmail)}`
                    : '/resend-verification'
                }
                className="text-link"
              >
                Resend Verification
              </Link>{' '}
              to request your verification link once mail service is ready.
            </p>
          </div>
        )}

        {successMessage && (
          <div className="alert-success" role="status">
            <p style={{ margin: '0 0 8px' }}>{successMessage}</p>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              Check your inbox (and spam/junk folder). Once you verify your email address, you can{' '}
              <Link to="/login" className="text-link">
                Sign In here
              </Link>
              . Didn&apos;t receive the email?{' '}
              <Link
                to={
                  lastRegisteredEmail
                    ? `/resend-verification?email=${encodeURIComponent(lastRegisteredEmail)}`
                    : '/resend-verification'
                }
                className="text-link"
              >
                Resend Verification
              </Link>
              .
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="first_name">First Name</label>
              <input
                id="first_name"
                name="first_name"
                type="text"
                autoComplete="given-name"
                value={form.first_name}
                onChange={handleChange}
                placeholder="First name"
                aria-invalid={Boolean(fieldErrors.first_name)}
              />
              {fieldErrors.first_name && (
                <span className="field-error" role="alert">
                  {fieldErrors.first_name}
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="last_name">Last Name</label>
              <input
                id="last_name"
                name="last_name"
                type="text"
                autoComplete="family-name"
                value={form.last_name}
                onChange={handleChange}
                placeholder="Last name"
                aria-invalid={Boolean(fieldErrors.last_name)}
              />
              {fieldErrors.last_name && (
                <span className="field-error" role="alert">
                  {fieldErrors.last_name}
                </span>
              )}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              placeholder="you@example.com"
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && (
              <span className="field-error" role="alert">
                {fieldErrors.email}
              </span>
            )}
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="phone">Phone Number</label>
              <input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={handleChange}
                placeholder="e.g. 9876543210"
                aria-invalid={Boolean(fieldErrors.phone)}
              />
              {fieldErrors.phone && (
                <span className="field-error" role="alert">
                  {fieldErrors.phone}
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="user_type">Account Type</label>
              <select
                id="user_type"
                name="user_type"
                value={form.user_type}
                onChange={handleChange}
                aria-invalid={Boolean(fieldErrors.user_type)}
              >
                <option value="individual">Individual</option>
                <option value="business">Business</option>
              </select>
              {fieldErrors.user_type && (
                <span className="field-error" role="alert">
                  {fieldErrors.user_type}
                </span>
              )}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <div className="password-input-wrap">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={form.password}
                onChange={handleChange}
                placeholder="Minimum 8 chars, upper, lower, digit, symbol"
                aria-invalid={Boolean(fieldErrors.password)}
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
            {fieldErrors.password && (
              <span className="field-error" role="alert">
                {fieldErrors.password}
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="confirm_password">Confirm Password</label>
            <div className="password-input-wrap">
              <input
                id="confirm_password"
                name="confirm_password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={form.confirm_password}
                onChange={handleChange}
                placeholder="Re-enter your password"
                aria-invalid={Boolean(fieldErrors.confirm_password)}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowConfirmPassword((v) => !v)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirmPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.confirm_password && (
              <span className="field-error" role="alert">
                {fieldErrors.confirm_password}
              </span>
            )}
          </div>

          <div className="form-group">
            <label className="checkbox-group" htmlFor="terms">
              <input
                id="terms"
                name="terms"
                type="checkbox"
                checked={form.terms}
                onChange={handleChange}
              />
              <span>I agree to the Electrofine Terms and Conditions</span>
            </label>
            {fieldErrors.terms && (
              <span className="field-error" role="alert">
                {fieldErrors.terms}
              </span>
            )}
          </div>

          <button type="submit" className="btn btn-full" disabled={submitting}>
            {submitting ? 'Creating Account...' : 'Register'}
          </button>
        </form>

        <p className="meta-note" style={{ textAlign: 'center' }}>
          Already have an account?{' '}
          <Link to="/login" className="text-link">
            Sign In
          </Link>
        </p>
      </section>
    </main>
  );
}
