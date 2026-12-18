import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { fetchNotificationsSummary } from '../../api/customer.api';
import { useAuth } from '../../hooks/useAuth';

export function SuperadminLayout({ title, subtitle, unreadCountOverride, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [fetchedUnreadCount, setFetchedUnreadCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await logout();
    navigate('/login', { replace: true });
  }

  const navLinkClass = ({ isActive }) =>
    isActive ? 'portal-nav-link active' : 'portal-nav-link';

  return (
    <div className="portal-shell portal-shell-branded">
      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-brand-row">
            <span className="portal-brand">
              <img src="/assets/lg.png" alt="Electrofine Logo" className="portal-brand-logo" />
              Electrofine Superadmin
            </span>
            <button
              type="button"
              className="portal-menu-toggle"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? 'Close' : 'Menu'}
            </button>
          </div>

          <nav
            className={`portal-nav ${mobileMenuOpen ? 'open' : ''}`}
            aria-label="Superadmin portal navigation"
          >
            <NavLink to="/superadmin/dashboard" className={navLinkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/superadmin/requests" className={navLinkClass}>
              Manage Requests
            </NavLink>
            <NavLink to="/superadmin/inquiries" className={navLinkClass}>
              Inquiries
            </NavLink>
            <NavLink to="/superadmin/feedback" className={navLinkClass}>
              Feedback
            </NavLink>
            <NavLink to="/superadmin/activity-logs" className={navLinkClass}>
              Activity Logs
            </NavLink>
            <NavLink to="/superadmin/staff" className={navLinkClass}>
              Staff Management
            </NavLink>
            <NavLink to="/superadmin/notifications" className={navLinkClass}>
              Notifications
              {unreadCount > 0 && (
                <span className="nav-badge" aria-label={`${unreadCount} unread notifications`}>
                  {unreadCount}
                </span>
              )}
            </NavLink>
            <NavLink to="/superadmin/profile" className={navLinkClass}>
              Profile
            </NavLink>
            <NavLink to="/superadmin/change-password" className={navLinkClass}>
              Change Password
            </NavLink>
          </nav>

          <div className={`portal-user-bar ${mobileMenuOpen ? 'open' : ''}`}>
            <span className="portal-user-label">
              {user?.first_name} {user?.last_name}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Signing Out...' : 'Logout'}
            </button>
          </div>
        </div>
      </header>

      <main className="portal-main">
        <div className="portal-container">
          {(title || subtitle) && (
            <div className="portal-page-header">
              {title && <h1 className="portal-page-title">{title}</h1>}
              {subtitle && <p className="portal-page-subtitle">{subtitle}</p>}
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
