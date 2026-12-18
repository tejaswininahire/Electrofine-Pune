import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  fetchNotifications,
  fetchNotificationsSummary,
  markAllNotificationsRead,
} from '../../api/customer.api';
import { useAuth } from '../../hooks/useAuth';

export function AdminLayout({ title, subtitle, unreadCountOverride, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [fetchedUnreadCount, setFetchedUnreadCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const bellRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const loadNotifs = () => {
      fetchNotificationsSummary()
        .then((res) => {
          if (!cancelled && res.ok && res.data?.status === 'success') {
            setFetchedUnreadCount(Number(res.data.unread_count || 0));
          }
        })
        .catch(() => {});

      fetchNotifications({ page: 1, perPage: 5 })
        .then((res) => {
          if (!cancelled && res.ok && res.data?.status === 'success') {
            setRecentNotifs(Array.isArray(res.data.notifications) ? res.data.notifications : []);
          }
        })
        .catch(() => {});
    };

    loadNotifs();
    window.addEventListener('electrofine:notifications-updated', loadNotifs);
    return () => {
      cancelled = true;
      window.removeEventListener('electrofine:notifications-updated', loadNotifs);
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const unreadCount =
    typeof unreadCountOverride === 'number' ? unreadCountOverride : fetchedUnreadCount;

  async function handleMarkAllRead() {
    try {
      const res = await markAllNotificationsRead();
      if (res.ok) {
        setFetchedUnreadCount(0);
        setRecentNotifs((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
        window.dispatchEvent(new Event('electrofine:notifications-updated'));
      }
    } catch {
      // Ignore transient errors
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setProfileOpen(false);
    setMobileMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  const initials =
    `${user?.first_name?.[0] || ''}${user?.last_name?.[0] || ''}`.toUpperCase() || 'A';
  const fullName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'Admin';

  const navLinkClass = ({ isActive }) =>
    isActive ? 'portal-nav-link active' : 'portal-nav-link';

  const dropdownItemClass = ({ isActive }) =>
    isActive ? 'pub-profile-item active' : 'pub-profile-item';

  const closeMenus = () => {
    setProfileOpen(false);
    setBellOpen(false);
    setMobileMenuOpen(false);
  };

  return (
    <div className="portal-shell portal-shell-branded">
      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-brand-row">
            <Link
              to="/admin/dashboard"
              className="portal-brand"
              style={{ textDecoration: 'none' }}
              onClick={closeMenus}
            >
              <img src="/assets/lg.png" alt="Electrofine Logo" className="portal-brand-logo" />
              Electrofine Admin
            </Link>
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
            className={`portal-nav customer-nav ${mobileMenuOpen ? 'open' : ''}`}
            aria-label="Admin portal navigation"
          >
            <NavLink to="/admin/dashboard" className={navLinkClass} onClick={closeMenus}>
              Dashboard
            </NavLink>
            <NavLink to="/admin/requests" className={navLinkClass} onClick={closeMenus}>
              Manage Requests
            </NavLink>
            <NavLink to="/admin/inquiries" className={navLinkClass} onClick={closeMenus}>
              Inquiries
            </NavLink>
            <NavLink to="/admin/activity-logs" className={navLinkClass} onClick={closeMenus}>
              Activity Logs
            </NavLink>
            <NavLink to="/admin/staff" className={navLinkClass} onClick={closeMenus}>
              Staff Management
            </NavLink>
            <NavLink to="/admin/feedback" className={navLinkClass} onClick={closeMenus}>
              Feedback
            </NavLink>
          </nav>

          <div className={`portal-user-bar customer-user-bar ${mobileMenuOpen ? 'open' : ''}`}>
            <div className="pub-user-controls">
              <div className="pub-bell-wrap" ref={bellRef}>
                <button
                  type="button"
                  className="pub-bell-btn"
                  onClick={() => {
                    setBellOpen((v) => !v);
                    setProfileOpen(false);
                  }}
                  aria-label="Notifications"
                  aria-expanded={bellOpen}
                >
                  <svg
                    width="18"
                    height="18"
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
                    <span className="pub-bell-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
                  )}
                </button>

                {bellOpen && (
                  <div
                    className="pub-dropdown-panel pub-bell-panel"
                    role="region"
                    aria-label="Recent notifications"
                  >
                    <div className="pub-dropdown-head">
                      <strong>Notifications</strong>
                      {unreadCount > 0 && (
                        <button type="button" className="pub-link-btn" onClick={handleMarkAllRead}>
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="pub-bell-list">
                      {recentNotifs.length === 0 ? (
                        <p className="pub-bell-empty">No notifications yet.</p>
                      ) : (
                        recentNotifs.map((n) => (
                          <Link
                            key={n.id}
                            to={
                              n.related_type === 'public_inquiry'
                                ? `/admin/inquiries${n.related_id ? `?inquiryId=${n.related_id}` : ''}`
                                : '/admin/notifications'
                            }
                            className={`pub-bell-item ${Number(n.is_read) === 0 ? 'unread' : ''}`}
                            onClick={closeMenus}
                          >
                            <div className="pub-bell-item-title">{n.title}</div>
                            <div className="pub-bell-item-msg">{n.message}</div>
                          </Link>
                        ))
                      )}
                    </div>
                    <div className="pub-dropdown-foot">
                      <Link to="/admin/notifications" onClick={closeMenus}>
                        View all notifications
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <div className="pub-profile-wrap" ref={profileRef}>
                <button
                  type="button"
                  className="pub-profile-trigger"
                  onClick={() => {
                    setProfileOpen((v) => !v);
                    setBellOpen(false);
                  }}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                >
                  <span className="pub-profile-avatar" aria-hidden="true">
                    {initials}
                  </span>
                  <span className="pub-profile-meta">
                    <span className="pub-profile-name">{fullName}</span>
                    {user?.email && <span className="pub-profile-email">{user.email}</span>}
                  </span>
                  <span className="pub-profile-caret" aria-hidden="true">
                    ▾
                  </span>
                </button>

                {profileOpen && (
                  <div className="pub-dropdown-panel pub-profile-menu" role="menu">
                    <div className="pub-profile-menu-head">
                      <strong>{fullName}</strong>
                      {user?.email && <span className="pub-profile-email">{user.email}</span>}
                      <span
                        className="badge badge-ok"
                        style={{ textTransform: 'capitalize', alignSelf: 'flex-start', marginTop: '4px' }}
                      >
                        {user?.user_type || 'Admin'} Account
                      </span>
                    </div>

                    <NavLink
                      to="/admin/activity-logs"
                      className={dropdownItemClass}
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                      </svg>
                      <span>Activity Logs</span>
                    </NavLink>

                    <NavLink
                      to="/admin/staff"
                      className={dropdownItemClass}
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                        <circle cx="9" cy="7" r="4" />
                        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                      </svg>
                      <span>Staff Management</span>
                    </NavLink>

                    <NavLink
                      to="/admin/notifications"
                      className={dropdownItemClass}
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                      </svg>
                      <span>Notifications</span>
                      {unreadCount > 0 && (
                        <span className="nav-badge" style={{ marginLeft: 'auto' }}>
                          {unreadCount}
                        </span>
                      )}
                    </NavLink>

                    <NavLink
                      to="/admin/profile"
                      className={dropdownItemClass}
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                      <span>Profile</span>
                    </NavLink>

                    <NavLink
                      to="/admin/change-password"
                      className={dropdownItemClass}
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <rect x="3" y="11" width="18" height="11" rx="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                      <span>Change Password</span>
                    </NavLink>

                    <div className="pub-menu-divider" />

                    <button
                      type="button"
                      className="pub-profile-item pub-profile-logout"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={loggingOut}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                      <span>{loggingOut ? 'Signing Out...' : 'Logout'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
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
