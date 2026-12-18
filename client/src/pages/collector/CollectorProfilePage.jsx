import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProfile, updateProfile } from '../../api/customer.api';
import { useCollector } from '../../components/collector/collectorContextValue';
import { SUPPORTED_LANGUAGES } from '../../components/collector/collectorI18n';
import { computeCollectorMetrics } from '../../components/collector/collectorMetrics';
import { compressImageFile } from '../../components/collector/collectorStorage';
import { CollectorLayout } from '../../components/layout/CollectorLayout';
import { useAuth } from '../../hooks/useAuth';

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

export function CollectorProfilePage() {
  const { user, updateUser } = useAuth();
  const {
    language,
    setLanguage,
    t,
    formatDate,
    preferences,
    updatePreferences,
    pickups,
    fieldRecords,
    dashboardStats,
    clearCache,
    performSecureLogout,
  } = useCollector();

  const [activeTab, setActiveTab] = useState('edit'); // edit | language | settings
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savedProfile, setSavedProfile] = useState(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [assignedArea, setAssignedArea] = useState(preferences.assignedArea || '');

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const applyProfile = (u) => {
    setSavedProfile(u);
    setFirstName(u.first_name || '');
    setLastName(u.last_name || '');
    setPhone(u.phone || '');
  };

  useEffect(() => {
    let cancelled = false;
    fetchProfile()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.user) {
          applyProfile(res.data.user);
        } else {
          setServerError(res.data?.message || t('dashboard.errorLoad'));
        }
      })
      .catch(() => {
        if (!cancelled) setServerError(t('dashboard.networkError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const metrics = useMemo(
    () => computeCollectorMetrics(pickups, fieldRecords, dashboardStats),
    [pickups, fieldRecords, dashboardStats]
  );

  const performanceScore = useMemo(() => {
    const rate = metrics.completionRate;
    const bonus = Math.min(10, metrics.proofCount * 2);
    return Math.min(100, Math.round(rate * 0.9 + bonus));
  }, [metrics]);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 320, 0.8);
      updatePreferences({ avatarDataUrl: compressed });
    } catch {
      setServerError(t('completion.errFileType'));
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setServerError('');
    setSuccessMessage('');

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = phone.trim();
    const errors = {};

    if (!trimmedFirst || trimmedFirst.length > 100) {
      errors.first_name = t('profile.errFirst');
    }
    if (!trimmedLast || trimmedLast.length > 100) {
      errors.last_name = t('profile.errLast');
    }
    if (!trimmedPhone || !PHONE_REGEX.test(trimmedPhone)) {
      errors.phone = t('profile.errPhone');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      updatePreferences({ assignedArea: assignedArea.trim() || 'Vadgaon Budruk / Pune' });
      const res = await updateProfile({
        first_name: trimmedFirst,
        last_name: trimmedLast,
        phone: trimmedPhone,
      });

      if (res.ok && res.data?.status === 'success' && res.data?.user) {
        applyProfile(res.data.user);
        updateUser(res.data.user);
        setSuccessMessage(t('profile.savedOk'));
      } else {
        setServerError(res.data?.message || t('dashboard.errorLoad'));
      }
    } catch {
      setServerError(t('dashboard.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const profileData = savedProfile || user || {};
  const fullName =
    `${firstName || profileData.first_name || ''} ${lastName || profileData.last_name || ''}`.trim() ||
    'Collector';
  const initials = `${(firstName?.[0] || profileData.first_name?.[0] || 'C').toUpperCase()}${(
    lastName?.[0] ||
    profileData.last_name?.[0] ||
    ''
  ).toUpperCase()}`;
  const employeeId = `EF-COL-${String(profileData.user_id || 0).padStart(4, '0')}`;

  return (
    <CollectorLayout title={t('profile.title')} subtitle={t('profile.subtitle')}>
      {loading ? (
        <section className="col-skeleton-grid" aria-busy="true">
          <div className="col-skeleton-box" />
          <div className="col-skeleton-box" />
        </section>
      ) : (
        <div className="profile-layout-grid">
          {/* Summary Card */}
          <aside className="col-card profile-summary-card" aria-label={t('profile.title')}>
            <div className="profile-avatar-summary" style={{ overflow: 'hidden' }}>
              {preferences.avatarDataUrl ? (
                <img
                  src={preferences.avatarDataUrl}
                  alt={fullName}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                initials
              )}
            </div>

            <label className="btn btn-secondary btn-sm col-touch-btn col-upload-label" style={{ marginBottom: '12px' }}>
              {t('profile.uploadPhoto')}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarUpload}
                className="sr-only"
              />
            </label>

            <h2 className="profile-summary-name">{fullName}</h2>
            <p className="profile-summary-email">{profileData.email || '—'}</p>

            <div className="profile-summary-meta">
              <div className="profile-summary-row">
                <span>{t('profile.employeeId')}</span>
                <strong>{employeeId}</strong>
              </div>
              <div className="profile-summary-row">
                <span>{t('profile.phone')}</span>
                <strong>{phone || profileData.phone || '—'}</strong>
              </div>
              <div className="profile-summary-row">
                <span>{t('profile.assignedArea')}</span>
                <strong>{assignedArea || preferences.assignedArea}</strong>
              </div>
              <div className="profile-summary-row">
                <span>{t('profile.joinedDate')}</span>
                <strong>{formatDate(profileData.created_at, false)}</strong>
              </div>
              <div className="profile-summary-row">
                <span>{t('profile.tripsCompleted')}</span>
                <strong>{metrics.tripsCompleted}</strong>
              </div>
              <div className="profile-summary-row">
                <span>{t('profile.performanceScore')}</span>
                <strong>{performanceScore} / 100</strong>
              </div>
            </div>
          </aside>

          {/* Tabs: Edit Profile | Language | Settings */}
          <section className="col-card profile-settings-card">
            <div className="profile-tabs" role="tablist" aria-label={t('profile.title')}>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'edit'}
                className={`profile-tab-btn${activeTab === 'edit' ? ' active' : ''}`}
                onClick={() => setActiveTab('edit')}
              >
                {t('profile.editProfile')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'language'}
                className={`profile-tab-btn${activeTab === 'language' ? ' active' : ''}`}
                onClick={() => setActiveTab('language')}
              >
                {t('profile.languageSection')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'settings'}
                className={`profile-tab-btn${activeTab === 'settings' ? ' active' : ''}`}
                onClick={() => setActiveTab('settings')}
              >
                {t('profile.settingsSection')}
              </button>
            </div>

            <div className="profile-tab-body">
              {serverError && (
                <div className="col-banner col-banner-err" role="alert">
                  <span>{serverError}</span>
                </div>
              )}
              {successMessage && (
                <div className="col-banner col-banner-ok" role="status">
                  <span>{successMessage}</span>
                </div>
              )}

              {activeTab === 'edit' && (
                <form onSubmit={handleSaveProfile} noValidate className="auth-form">
                  <div className="form-row-2">
                    <div className="form-group">
                      <label htmlFor="col-prof-first">{t('profile.firstName')}</label>
                      <input
                        id="col-prof-first"
                        type="text"
                        value={firstName}
                        onChange={(e) => {
                          setFirstName(e.target.value);
                          setFieldErrors((p) => ({ ...p, first_name: '' }));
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
                      <label htmlFor="col-prof-last">{t('profile.lastName')}</label>
                      <input
                        id="col-prof-last"
                        type="text"
                        value={lastName}
                        onChange={(e) => {
                          setLastName(e.target.value);
                          setFieldErrors((p) => ({ ...p, last_name: '' }));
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

                  <div className="form-row-2">
                    <div className="form-group">
                      <label htmlFor="col-prof-phone">{t('profile.phone')}</label>
                      <input
                        id="col-prof-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          setFieldErrors((p) => ({ ...p, phone: '' }));
                        }}
                        aria-invalid={Boolean(fieldErrors.phone)}
                      />
                      {fieldErrors.phone && (
                        <span className="field-error" role="alert">
                          {fieldErrors.phone}
                        </span>
                      )}
                    </div>
                    <div className="form-group">
                      <label htmlFor="col-prof-area">{t('profile.areaInput')}</label>
                      <input
                        id="col-prof-area"
                        type="text"
                        maxLength={120}
                        value={assignedArea}
                        onChange={(e) => setAssignedArea(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="col-prof-email">{t('profile.email')}</label>
                    <input
                      id="col-prof-email"
                      type="email"
                      value={profileData.email || ''}
                      disabled
                      readOnly
                    />
                  </div>

                  <div className="col-pickup-actions" style={{ borderTop: 0, paddingTop: 0 }}>
                    <button type="submit" className="btn col-touch-btn" disabled={submitting}>
                      {submitting ? t('profile.saving') : t('profile.saveChanges')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary col-touch-btn"
                      onClick={() => {
                        if (savedProfile) applyProfile(savedProfile);
                        setFieldErrors({});
                        setServerError('');
                        setSuccessMessage('');
                      }}
                    >
                      {t('profile.cancel')}
                    </button>
                  </div>
                </form>
              )}

              {activeTab === 'language' && (
                <div className="auth-form">
                  <p className="subtitle" style={{ marginBottom: '4px' }}>
                    {t('nav.languageLabel')}
                  </p>
                  <div className="col-chip-row">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        className={`col-filter-chip${language === lang.code ? ' active' : ''}`}
                        onClick={() => setLanguage(lang.code)}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'settings' && (
                <div className="auth-form">
                  <div className="form-group">
                    <label htmlFor="col-timeout-select">{t('profile.autoLogoutLabel')}</label>
                    <p className="col-field-hint">{t('profile.autoLogoutDesc')}</p>
                    <select
                      id="col-timeout-select"
                      className="col-select"
                      value={preferences.inactivityTimeoutMins}
                      onChange={(e) =>
                        updatePreferences({ inactivityTimeoutMins: Number(e.target.value) })
                      }
                    >
                      {[15, 30, 60].map((mins) => (
                        <option key={mins} value={mins}>
                          {t('profile.minutesOption', { mins })}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="checkbox-group" style={{ minHeight: '48px' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(preferences.highContrast)}
                      onChange={(e) => updatePreferences({ highContrast: e.target.checked })}
                    />
                    <span>
                      <strong>{t('profile.highContrastLabel')}</strong> —{' '}
                      {t('profile.highContrastDesc')}
                    </span>
                  </label>

                  <div className="col-pickup-actions">
                    <Link to="/change-password" className="btn btn-secondary col-touch-btn">
                      {t('profile.securityLink')}
                    </Link>
                    <button
                      type="button"
                      className="btn btn-secondary col-touch-btn"
                      onClick={() => {
                        clearCache();
                        setSuccessMessage(t('profile.cacheCleared'));
                      }}
                    >
                      {t('profile.clearOfflineCache')}
                    </button>
                    <button
                      type="button"
                      className="btn col-touch-btn"
                      style={{ background: '#dc2626' }}
                      onClick={() => performSecureLogout()}
                    >
                      {t('profile.logoutBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </CollectorLayout>
  );
}
