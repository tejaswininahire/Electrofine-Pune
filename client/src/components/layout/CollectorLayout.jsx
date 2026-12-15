import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { fetchNotificationsSummary } from '../../api/customer.api';
import { useAuth } from '../../hooks/useAuth';
import { SUPPORTED_LANGUAGES } from '../collector/collectorI18n';
import { useCollector } from '../collector/collectorContextValue';
import { ELECTROFINE_CENTER } from '../collector/collectorMetrics';
import '../../pages/collector/collector.css';

function getGreetingKey(date) {
  const hour = date.getHours();
  if (hour < 12) return 'greeting.morning';
  if (hour < 17) return 'greeting.afternoon';
  return 'greeting.evening';
}

export function CollectorLayout({
  title,
  subtitle,
  unreadCountOverride,
  showGreeting = false,
  children,
}) {
  const { user } = useAuth();
  const {
    language,
    setLanguage,
    t,
    locale,
    preferences,
    isOnline,
    syncQueue,
    syncingQueue,
    syncNotice,
    setSyncNotice,
    syncOfflineQueue,
    emergencyOpen,
    setEmergencyOpen,
    warningSecondsLeft,
    resetInactivityTimer,
    performSecureLogout,
  } = useCollector();

  const [fetchedUnreadCount, setFetchedUnreadCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [copiedCoords, setCopiedCoords] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadUnread = () => {
      fetchNotificationsSummary()
        .then((res) => {
          if (!cancelled && res.ok && res.data?.status === 'success') {
            setFetchedUnreadCount(Number(res.data.unread_count || 0));
          }
        })
        .catch(() => {});
    };

    loadUnread();
    window.addEventListener('electrofine:notifications-updated', loadUnread);
    return () => {
      cancelled = true;
      window.removeEventListener('electrofine:notifications-updated', loadUnread);
    };
  }, []);

  const unreadCount =
    typeof unreadCountOverride === 'number' ? unreadCountOverride : fetchedUnreadCount;

  const fullName =
    `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'Collector';
  const initials = `${(user?.first_name?.[0] || 'C').toUpperCase()}${(
    user?.last_name?.[0] || ''
  ).toUpperCase()}`;

  const handleLogoutClick = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await performSecureLogout();
  };

  const handleCopyLocation = () => {
    if (!navigator.geolocation) {
      const fallback = `${ELECTROFINE_CENTER.lat}, ${ELECTROFINE_CENTER.lng}`;
      navigator.clipboard?.writeText(fallback).catch(() => {});
      setCopiedCoords(fallback);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const text = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        navigator.clipboard?.writeText(text).catch(() => {});
        setCopiedCoords(text);
      },
      () => {
        const fallback = `${ELECTROFINE_CENTER.lat}, ${ELECTROFINE_CENTER.lng}`;
        navigator.clipboard?.writeText(fallback).catch(() => {});
        setCopiedCoords(fallback);
      },
      { timeout: 6000 }
    );
  };

  const navClass = ({ isActive }) =>
    isActive ? 'col-nav-link active' : 'col-nav-link';

  const bottomNavClass = ({ isActive }) =>
    isActive ? 'col-bottom-item active' : 'col-bottom-item';

  const formattedDate = now.toLocaleDateString(locale, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className={`col-shell${preferences.highContrast ? ' col-high-contrast' : ''}`}
    >
      <header className="col-header">
        <div className="col-header-top">
          <div className="col-brand-wrap">
            <Link to="/collector/dashboard" className="col-brand-link">
              <img src="/assets/lg.png" alt="Electrofine Logo" className="col-brand-logo" />
              <div className="col-brand-titles">
                <span className="col-brand-name">{t('brand.title')}</span>
                <span className="col-brand-sub">{t('brand.subtitle')}</span>
              </div>
            </Link>
          </div>

          <div className="col-header-right">
            {/* MahaDBT 2.0 Style Top-Right Language Selector */}
            <div
              className="col-lang-bar"
              role="group"
              aria-label={t('nav.languageLabel')}
            >
              <span className="col-lang-icon" aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M2 12h20" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              </span>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  className={`col-lang-btn${language === lang.code ? ' active' : ''}`}
                  aria-pressed={language === lang.code}
                  onClick={() => setLanguage(lang.code)}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <Link
              to="/collector/notifications"
              className="col-icon-btn"
              aria-label={t('nav.notifications')}
              title={t('nav.notifications')}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadCount > 0 && (
                <span className="col-bell-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
              )}
            </Link>

            <Link
              to="/collector/profile"
              className="col-avatar-link"
              aria-label={t('nav.profile')}
            >
              <span className="col-avatar-circle" aria-hidden="true">
                {preferences.avatarDataUrl ? (
                  <img src={preferences.avatarDataUrl} alt={fullName} />
                ) : (
                  initials
                )}
              </span>
              <span className="col-avatar-name">{fullName}</span>
            </Link>

            <button
              type="button"
              className="col-menu-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={t('nav.menu')}
            >
              {mobileMenuOpen ? t('nav.close') : t('nav.menu')}
            </button>
          </div>

        </div>

        <nav
          className={`col-nav-row${mobileMenuOpen ? ' open' : ''}`}
          aria-label="Collector navigation"
        >
          <div className="col-nav-links">
            <NavLink
              to="/collector/dashboard"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.dashboard')}
            </NavLink>
            <NavLink
              to="/collector/pickups"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.pickups')}
            </NavLink>
            <NavLink
              to="/collector/route"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.route')}
            </NavLink>
            <NavLink
              to="/collector/reports"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.reports')}
            </NavLink>
            <NavLink
              to="/collector/performance"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.performance')}
            </NavLink>
            <NavLink
              to="/collector/notifications"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.notifications')}
              {unreadCount > 0 && <span className="nav-badge">{unreadCount}</span>}
            </NavLink>
            <NavLink
              to="/collector/profile"
              className={navClass}
              onClick={() => setMobileMenuOpen(false)}
            >
              {t('nav.profile')}
            </NavLink>
          </div>

          <div className="col-nav-actions">
            <span className={`col-net-pill ${isOnline ? 'online' : 'offline'}`}>
              <span className="col-net-dot" aria-hidden="true" />
              {isOnline ? t('greeting.online') : t('greeting.offline')}
            </span>

            {syncQueue.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => syncOfflineQueue()}
                disabled={!isOnline || syncingQueue}
              >
                {syncingQueue
                  ? t('greeting.syncing')
                  : `${t('greeting.syncNow')} (${syncQueue.length})`}
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm"
              onClick={handleLogoutClick}
              disabled={loggingOut}
            >
              {loggingOut ? t('nav.signingOut') : t('nav.logout')}
            </button>
          </div>
        </nav>
      </header>

      <main className="col-main">
        {!isOnline && (
          <div className="col-banner col-banner-warn" role="status">
            <span>{t('greeting.offlineNotice')}</span>
            {syncQueue.length > 0 && (
              <strong>{t('greeting.pendingSync', { count: syncQueue.length })}</strong>
            )}
          </div>
        )}

        {syncNotice && (
          <div className="col-banner col-banner-ok" role="status">
            <span>{syncNotice}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSyncNotice('')}
            >
              {t('nav.close')}
            </button>
          </div>
        )}

        {showGreeting ? (
          <section className="col-greeting-hero" aria-label={t('dashboard.title')}>
            <div>
              <span className="col-greeting-kicker">{t('greeting.shiftReady')}</span>
              <h1 className="col-greeting-title">
                {t(getGreetingKey(now))}, {fullName}
              </h1>
              <p className="col-greeting-sub">{subtitle || t('dashboard.subtitle')}</p>
            </div>
            <div className="col-datetime-box">
              <span className="col-datetime-time">{formattedTime}</span>
              <span className="col-datetime-date">{formattedDate}</span>
            </div>
          </section>
        ) : (
          (title || subtitle) && (
            <div className="portal-page-header">
              {title && <h1 className="portal-page-title">{title}</h1>}
              {subtitle && <p className="portal-page-subtitle">{subtitle}</p>}
            </div>
          )
        )}

        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="col-bottom-nav" aria-label="Mobile quick navigation">
        <NavLink to="/collector/dashboard" className={bottomNavClass}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="3" width="7" height="9" rx="1" />
            <rect x="14" y="3" width="7" height="5" rx="1" />
            <rect x="14" y="12" width="7" height="9" rx="1" />
            <rect x="3" y="16" width="7" height="5" rx="1" />
          </svg>
          <span>{t('nav.dashboard')}</span>
        </NavLink>
        <NavLink to="/collector/pickups" className={bottomNavClass}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 7h11v9H3z" />
            <path d="M14 10h4l3 3v3h-7z" />
            <circle cx="7.5" cy="18" r="2" />
            <circle cx="17.5" cy="18" r="2" />
          </svg>
          <span>{t('nav.pickups')}</span>
        </NavLink>
        <NavLink to="/collector/route" className={bottomNavClass}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          <span>{t('nav.route')}</span>
        </NavLink>
        <NavLink to="/collector/reports" className={bottomNavClass}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 3v18h18" />
            <path d="M18 17V9" />
            <path d="M13 17V5" />
            <path d="M8 17v-3" />
          </svg>
          <span>{t('nav.reports')}</span>
        </NavLink>
        <NavLink to="/collector/profile" className={bottomNavClass}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
          </svg>
          <span>{t('nav.profile')}</span>
        </NavLink>
      </nav>

      {/* Emergency Support Modal */}
      {emergencyOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEmergencyOpen(false);
          }}
        >
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="col-em-title">
            <div className="modal-header">
              <div>
                <h2 id="col-em-title">{t('emergency.title')}</h2>
                <p className="subtitle" style={{ margin: 0 }}>
                  {t('emergency.subtitle')}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm col-touch-btn"
                onClick={() => setEmergencyOpen(false)}
              >
                {t('emergency.close')}
              </button>
            </div>

            <div className="auth-form">
              <a
                href={`tel:${ELECTROFINE_CENTER.supportPhonePrimary}`}
                className="btn col-touch-btn"
              >
                {t('emergency.callDispatch')} ({ELECTROFINE_CENTER.supportPhonePrimary})
              </a>
              <a
                href={`tel:${ELECTROFINE_CENTER.supportPhoneSecondary}`}
                className="btn btn-secondary col-touch-btn"
              >
                {t('emergency.callAlt')} ({ELECTROFINE_CENTER.supportPhoneSecondary})
              </a>
              <a
                href="tel:112"
                className="btn col-touch-btn"
                style={{ background: '#dc2626' }}
              >
                {t('emergency.callEmergency')}
              </a>
              <button
                type="button"
                className="btn btn-secondary col-touch-btn"
                onClick={handleCopyLocation}
              >
                {t('emergency.copyLocation')}
              </button>
              {copiedCoords && (
                <div className="alert-success" role="status" style={{ marginBottom: 0 }}>
                  {t('emergency.copied')} ({copiedCoords})
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Inactivity Timeout Warning Modal */}
      {warningSecondsLeft !== null && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="col-timeout-title">
            <div className="modal-header">
              <h2 id="col-timeout-title">{t('security.timeoutWarningTitle')}</h2>
            </div>
            <p style={{ marginTop: 0 }}>
              {t('security.timeoutWarningBody', { seconds: warningSecondsLeft })}
            </p>
            <div className="modal-footer-actions">
              <button
                type="button"
                className="btn btn-secondary col-touch-btn"
                onClick={() => performSecureLogout(t('security.sessionExpiredNotice'))}
              >
                {t('security.logoutNow')}
              </button>
              <button
                type="button"
                className="btn col-touch-btn"
                onClick={resetInactivityTimer}
              >
                {t('security.staySignedIn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
