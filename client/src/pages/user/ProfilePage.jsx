import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProfile, updateProfile } from '../../api/customer.api';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { useAuth } from '../../hooks/useAuth';

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

function getChangePasswordRoute(role) {
  const normalized = String(role || '').toLowerCase();
  if (normalized === 'admin') return '/admin/change-password';
  if (normalized === 'superadmin') return '/superadmin/change-password';
  return '/change-password';
}

export function ProfilePage({ LayoutComponent = CustomerLayout }) {
  const Layout = LayoutComponent;
  const { updateUser } = useAuth();

  const [activeTab, setActiveTab] = useState('personal');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savedProfile, setSavedProfile] = useState(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [userType, setUserType] = useState('');

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  function applyProfileData(u) {
    setSavedProfile(u);
    setFirstName(u.first_name || '');
    setLastName(u.last_name || '');
    setPhone(u.phone || '');
    setEmail(u.email || '');
    setUserType(u.user_type || '');
  }

  useEffect(() => {
    let cancelled = false;
    fetchProfile()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.user) {
          applyProfileData(res.data.user);
        } else {
          setServerError(res.data?.message || 'Unable to load profile.');
        }
      })
      .catch(() => {
        if (!cancelled) setServerError('Unable to connect to the server.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleCancel() {
    if (savedProfile) {
      applyProfileData(savedProfile);
    }
    setFieldErrors({});
    setServerError('');
    setSuccessMessage('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    setServerError('');
    setSuccessMessage('');

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = phone.trim();

    const errors = {};
    if (!trimmedFirst || trimmedFirst.length > 100) {
      errors.first_name = 'First name is required (max 100 characters).';
    }
    if (!trimmedLast || trimmedLast.length > 100) {
      errors.last_name = 'Last name is required (max 100 characters).';
    }
    if (!trimmedPhone || !PHONE_REGEX.test(trimmedPhone)) {
      errors.phone = 'Please enter a valid phone number (7–20 characters).';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await updateProfile({
        first_name: trimmedFirst,
        last_name: trimmedLast,
        phone: trimmedPhone,
      });

      if (res.ok && res.data?.status === 'success' && res.data?.user) {
        applyProfileData(res.data.user);
        updateUser(res.data.user);
        setSuccessMessage(res.data.message || 'Profile updated successfully.');
      } else {
        setServerError(res.data?.message || 'Failed to update profile.');
      }
    } catch {
      setServerError('Unable to connect to the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const changePasswordPath = getChangePasswordRoute(userType || savedProfile?.user_type);
  const displayFirst = firstName || savedProfile?.first_name || '';
  const displayLast = lastName || savedProfile?.last_name || '';
  const displayFullName = `${displayFirst} ${displayLast}`.trim() || 'Member';
  const displayEmail = email || savedProfile?.email || '';
  const displayRole = userType || savedProfile?.user_type || 'Member';
  const avatarInitials = `${(displayFirst[0] || 'E').toUpperCase()}${(displayLast[0] || '').toUpperCase()}`;

  return (
    <Layout
      title="Profile Settings"
      subtitle="Manage your personal contact details, security, and account preferences"
    >
      {loading ? (
        <section className="panel-card" aria-busy="true">
          <p className="subtitle" style={{ margin: 0 }}>
            Loading profile...
          </p>
        </section>
      ) : (
        <div className="profile-layout-grid">
          <aside className="panel-card profile-summary-card" aria-label="Profile summary">
            <div className="profile-avatar-summary" aria-hidden="true">
              {avatarInitials}
            </div>
            <h2 className="profile-summary-name">{displayFullName}</h2>
            <p className="profile-summary-email">{displayEmail}</p>
            <span className="badge badge-ok profile-summary-role">
              {displayRole} Account
            </span>

            <div className="profile-summary-meta">
              <div className="profile-summary-row">
                <span>Account Status</span>
                <strong>Active</strong>
              </div>
              <div className="profile-summary-row">
                <span>Email Verification</span>
                <strong>Verified</strong>
              </div>
              {phone && (
                <div className="profile-summary-row">
                  <span>Phone</span>
                  <strong>{phone}</strong>
                </div>
              )}
            </div>
          </aside>

          <section className="panel-card profile-settings-card">
            <div className="profile-tabs" role="tablist" aria-label="Profile sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'personal'}
                className={`profile-tab-btn${activeTab === 'personal' ? ' active' : ''}`}
                onClick={() => setActiveTab('personal')}
              >
                Personal Info
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'security'}
                className={`profile-tab-btn${activeTab === 'security' ? ' active' : ''}`}
                onClick={() => setActiveTab('security')}
              >
                Security
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'preferences'}
                className={`profile-tab-btn${activeTab === 'preferences' ? ' active' : ''}`}
                onClick={() => setActiveTab('preferences')}
              >
                Preferences
              </button>
            </div>

            <div className="profile-tab-body">
              {activeTab === 'personal' && (
                <>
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
                    <div className="form-row-2">
                      <div className="form-group">
                        <label htmlFor="profile-first-name">First Name</label>
                        <input
                          id="profile-first-name"
                          name="first_name"
                          type="text"
                          value={firstName}
                          onChange={(e) => {
                            setFirstName(e.target.value);
                            if (fieldErrors.first_name) {
                              setFieldErrors((p) => ({ ...p, first_name: '' }));
                            }
                          }}
                          aria-invalid={Boolean(fieldErrors.first_name)}
                        />
                        {fieldErrors.first_name && (
                          <span className="field-error" role="alert">
                            {fieldErrors.first_name}
                          </span>
                        )}
                      </div>

                      <div className="form-group">
                        <label htmlFor="profile-last-name">Last Name</label>
                        <input
                          id="profile-last-name"
                          name="last_name"
                          type="text"
                          value={lastName}
                          onChange={(e) => {
                            setLastName(e.target.value);
                            if (fieldErrors.last_name) {
                              setFieldErrors((p) => ({ ...p, last_name: '' }));
                            }
                          }}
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
                      <label htmlFor="profile-phone">Phone Number</label>
                      <input
                        id="profile-phone"
                        name="phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (fieldErrors.phone) {
                            setFieldErrors((p) => ({ ...p, phone: '' }));
                          }
                        }}
                        aria-invalid={Boolean(fieldErrors.phone)}
                      />
                      {fieldErrors.phone && (
                        <span className="field-error" role="alert">
                          {fieldErrors.phone}
                        </span>
                      )}
                    </div>

                    <div className="form-row-2">
                      <div className="form-group">
                        <label htmlFor="profile-email">Email Address (Read-only)</label>
                        <input
                          id="profile-email"
                          type="email"
                          value={email}
                          disabled
                          readOnly
                        />
                      </div>

                      <div className="form-group">
                        <label htmlFor="profile-role">Account Role (Read-only)</label>
                        <input
                          id="profile-role"
                          type="text"
                          value={userType}
                          disabled
                          readOnly
                        />
                      </div>
                    </div>

                    <div className="action-row" style={{ marginTop: '6px', flexWrap: 'wrap' }}>
                      <button type="submit" className="btn" disabled={submitting}>
                        {submitting ? 'Saving...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleCancel}
                        disabled={submitting}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </>
              )}

              {activeTab === 'security' && (
                <div className="status-panel" style={{ marginBottom: 0 }}>
                  <h3 style={{ marginTop: 0, marginBottom: '8px' }}>Password &amp; Session Security</h3>
                  <p className="subtitle" style={{ marginBottom: '16px' }}>
                    Keep your Electrofine account secure with a strong password. Updating your
                    password automatically signs out all active sessions.
                  </p>
                  <Link to={changePasswordPath} className="btn">
                    Change Password
                  </Link>
                </div>
              )}

              {activeTab === 'preferences' && (
                <div className="status-panel" style={{ marginBottom: 0 }}>
                  <h3 style={{ marginTop: 0, marginBottom: '8px' }}>Account &amp; Notification Summary</h3>
                  <p className="subtitle" style={{ marginBottom: '12px' }}>
                    Your account receives operational status updates for pickup scheduling,
                    collector assignments, and completion notices via in-app notifications and
                    your verified email address ({displayEmail}).
                  </p>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                    Verification status: <strong>Verified</strong>
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </Layout>
  );
}
