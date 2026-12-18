import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ROLES } from '../../utils/roles';
import { fetchNotifications, markAllNotificationsRead } from '../../api/customer.api';

function getRolePaths(role) {
  switch (String(role || '').toLowerCase()) {
    case ROLES.SUPERADMIN:
      return {
        dashboard: '/superadmin/dashboard',
        profile: '/superadmin/profile',
        notifications: '/superadmin/notifications',
      };
    case ROLES.ADMIN:
      return {
        dashboard: '/admin/dashboard',
        profile: '/admin/profile',
        notifications: '/admin/notifications',
      };
    case ROLES.MANAGER:
      return {
        dashboard: '/manager/dashboard',
        profile: '/manager/profile',
        notifications: '/manager/notifications',
      };
    case ROLES.COLLECTOR:
      return {
        dashboard: '/collector/dashboard',
        profile: '/collector/profile',
        notifications: '/collector/notifications',
      };
    default:
      return {
        dashboard: '/dashboard',
        profile: '/profile',
        notifications: '/notifications',
      };
  }
}

export function PublicLayout({ children }) {
  const { isLoading, isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState([]);
  const bellRef = useRef(null);
  const profileRef = useRef(null);

  const role = String(user?.user_type || '').toLowerCase();
  const isCustomer = role === ROLES.INDIVIDUAL || role === ROLES.BUSINESS;
  const rolePaths = getRolePaths(role);

  useEffect(() => {
    if (!isAuthenticated || !user) return undefined;
    let cancelled = false;

    const loadNotifs = () => {
      fetchNotifications({ page: 1, perPage: 5 })
        .then((res) => {
          if (cancelled || !res.ok || res.data?.status !== 'success') return;
          setUnreadCount(Number(res.data.unread_count || 0));
          setRecentNotifs(Array.isArray(res.data.notifications) ? res.data.notifications : []);
        })
        .catch(() => {});
    };

    loadNotifs();
    window.addEventListener('electrofine:notifications-updated', loadNotifs);
    return () => {
      cancelled = true;
      window.removeEventListener('electrofine:notifications-updated', loadNotifs);
    };
  }, [isAuthenticated, user]);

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

  async function handleMarkAllRead() {
    try {
      const res = await markAllNotificationsRead();
      if (res.ok) {
        setUnreadCount(0);
        setRecentNotifs((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
        window.dispatchEvent(new Event('electrofine:notifications-updated'));
      }
    } catch {
      // Ignore transient errors
    }
  }

  async function handleLogout() {
    setProfileOpen(false);
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  const initials = `${user?.first_name?.[0] || ''}${user?.last_name?.[0] || ''}`.toUpperCase() || 'U';
  const fullName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'User';

  const navClass = ({ isActive }) =>
    isActive ? 'pub-nav-link active' : 'pub-nav-link';

  return (
    <div className="pub-shell">
      <header className="pub-header">
        <div className="pub-header-inner">
          <Link to="/" className="pub-brand" onClick={() => setMenuOpen(false)}>
            <img src="/assets/lg.png" alt="Electrofine Logo" className="pub-brand-logo" />
            <div className="pub-brand-text">
              <span className="pub-brand-name">Electrofine</span>
              <span className="pub-brand-sub">Smart E-Waste Management</span>
            </div>
          </Link>

          <button
            type="button"
            className="portal-menu-toggle"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? 'Close' : 'Menu'}
          </button>

          <nav
            className={`pub-nav ${menuOpen ? 'open' : ''}`}
            aria-label="Primary navigation"
          >
            <NavLink to="/" end className={navClass} onClick={() => setMenuOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/about" className={navClass} onClick={() => setMenuOpen(false)}>
              About
            </NavLink>
            <NavLink to="/services" className={navClass} onClick={() => setMenuOpen(false)}>
              Services
            </NavLink>
            <NavLink to="/gallery" className={navClass} onClick={() => setMenuOpen(false)}>
              Gallery
            </NavLink>
            <NavLink to="/contact" className={navClass} onClick={() => setMenuOpen(false)}>
              Contact
            </NavLink>
          </nav>

          <div className={`pub-auth-actions ${menuOpen ? 'open' : ''}`}>
            {isLoading ? (
              <span className="badge badge-warn">Checking...</span>
            ) : isAuthenticated && user ? (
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
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {unreadCount > 0 && (
                      <span className="pub-bell-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
                    )}
                  </button>

                  {bellOpen && (
                    <div className="pub-dropdown-panel pub-bell-panel" role="region" aria-label="Recent notifications">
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
                              to={rolePaths.notifications}
                              className={`pub-bell-item ${Number(n.is_read) === 0 ? 'unread' : ''}`}
                              onClick={() => {
                                setBellOpen(false);
                                setMenuOpen(false);
                              }}
                            >
                              <div className="pub-bell-item-title">{n.title}</div>
                              <div className="pub-bell-item-msg">{n.message}</div>
                            </Link>
                          ))
                        )}
                      </div>
                      <div className="pub-dropdown-foot">
                        <Link
                          to={rolePaths.notifications}
                          onClick={() => {
                            setBellOpen(false);
                            setMenuOpen(false);
                          }}
                        >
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
                      <span className="pub-profile-email">{user.email}</span>
                    </span>
                    <span className="pub-profile-caret" aria-hidden="true">
                      ▾
                    </span>
                  </button>

                  {profileOpen && (
                    <div className="pub-dropdown-panel pub-profile-menu" role="menu">
                      <div className="pub-profile-menu-head">
                        <strong>{fullName}</strong>
                        <span className="pub-profile-email">{user.email}</span>
                        <span className="badge badge-ok" style={{ textTransform: 'capitalize', alignSelf: 'flex-start', marginTop: '4px' }}>
                          {user.user_type} Account
                        </span>
                      </div>

                      <Link
                        to={rolePaths.dashboard}
                        className="pub-profile-item"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          setMenuOpen(false);
                        }}
                      >
                        Dashboard
                      </Link>
                      {isCustomer && (
                        <Link
                          to="/my-requests"
                          className="pub-profile-item"
                          role="menuitem"
                          onClick={() => {
                            setProfileOpen(false);
                            setMenuOpen(false);
                          }}
                        >
                          My Requests
                        </Link>
                      )}
                      <Link
                        to={rolePaths.profile}
                        className="pub-profile-item"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          setMenuOpen(false);
                        }}
                      >
                        Profile Settings
                      </Link>
                      <Link
                        to={rolePaths.notifications}
                        className="pub-profile-item"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          setMenuOpen(false);
                        }}
                      >
                        Notifications
                      </Link>
                      <div className="pub-menu-divider" />
                      <button
                        type="button"
                        className="pub-profile-item pub-profile-logout"
                        role="menuitem"
                        onClick={handleLogout}
                      >
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <Link
                  to="/login"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setMenuOpen(false)}
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="btn btn-sm"
                  onClick={() => setMenuOpen(false)}
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="pub-main">{children}</main>

      <footer
        className="pub-footer"
        style={{ backgroundImage: "url('/assets/footer_bg.jpg')" }}
      >
        <div className="pub-footer-overlay" />
        <div className="pub-footer-grid">
          <div className="pub-footer-col">
            <img
              src="/assets/lg.png"
              alt="Electrofine"
              className="pub-footer-logo"
            />
            <div className="pub-social-row">
              <a
                href="https://www.instagram.com/electrofine.recycling"
                target="_blank"
                rel="noreferrer"
                aria-label="Electrofine Instagram"
                className="pub-social-btn"
              >
                <img src="/assets/instagram.png" alt="Instagram" />
              </a>
              <a
                href="https://facebook.com/Electrofine.Recycling"
                target="_blank"
                rel="noreferrer"
                aria-label="Electrofine Facebook"
                className="pub-social-btn"
              >
                <img src="/assets/facebook.png" alt="Facebook" />
              </a>
              <a
                href="https://www.youtube.com/@electrofinerecycling"
                target="_blank"
                rel="noreferrer"
                aria-label="Electrofine YouTube"
                className="pub-social-btn"
              >
                <img src="/assets/youtube.png" alt="YouTube" />
              </a>
              <a
                href="https://www.linkedin.com"
                target="_blank"
                rel="noreferrer"
                aria-label="Electrofine LinkedIn"
                className="pub-social-btn"
              >
                <img src="/assets/linkedin.png" alt="LinkedIn" />
              </a>
            </div>
          </div>

          <div className="pub-footer-col">
            <h4 className="pub-footer-heading">Quick Links</h4>
            <ul className="pub-footer-links">
              <li>
                <Link to="/">Home</Link>
              </li>
              <li>
                <Link to="/about">About Us</Link>
              </li>
              <li>
                <Link to="/services">Services</Link>
              </li>
              <li>
                <Link to="/contact">Give Feedback</Link>
              </li>
              <li>
                <Link to="/contact">Contact Us</Link>
              </li>
            </ul>
          </div>

          <div className="pub-footer-col">
            <h4 className="pub-footer-heading">Reach Us</h4>
            <ul className="pub-footer-contact">
              <li>
                JRRH+583, Khande Wasti, Pimpri Chinchwad New Twp Development Authority, Gavalinagar, Bhosari, Pimpri-Chinchwad, Maharashtra 411026
              </li>
              <li>
                electrofinerecycling@gmail.com
                <br />
                disposal@electrofine.co.in
              </li>
              <li>
                +91-7588864013
                <br />
                +91-7715056819
              </li>
            </ul>
          </div>

          <div className="pub-footer-col">
            <h4 className="pub-footer-heading">Location</h4>
            <iframe
              title="PCMC E-waste Recycling & Hobby Center Location"
              src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d967019.4349010258!2d72.73011142778121!3d18.77944176880901!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bc2b90049f6ed4f%3A0x8edadd1018485f31!2sPCMC%20E-waste%20recycling%20and%20plastic%20Recyling%20%26%20Hobby%20Center!5e0!3m2!1sen!2sin!4v1796921862833!5m2!1sen!2sin"
              className="pub-footer-map"
              style={{ border: 0 }}
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        </div>
        <div className="pub-footer-bottom">
          <p>Copyright &copy; 2026 Electrofine Recycling Pvt. Ltd.</p>
        </div>
      </footer>

      <a
        href="https://wa.me/+917588864013"
        target="_blank"
        rel="noreferrer"
        aria-label="Chat on WhatsApp"
        className="pub-whatsapp-btn"
      >
        <img src="/assets/whatsapp-icon.png" alt="WhatsApp" />
      </a>
    </div>
  );
}
