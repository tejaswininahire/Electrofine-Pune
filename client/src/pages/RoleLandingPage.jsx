import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function RoleLandingPage({ title }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <main className="app-shell">
      <section className="card">
        <div className="card-header">
          <div>
            <h1 className="brand-title">{title}</h1>
            <p className="subtitle" style={{ marginBottom: 0 }}>
              Authenticated Session Shell (Phase 2B)
            </p>
          </div>
          <div className="action-row">
            <Link to="/change-password" className="btn btn-secondary">
              Change Password
            </Link>
            <button
              type="button"
              className="btn"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Signing Out...' : 'Logout'}
            </button>
          </div>
        </div>

        <div className="status-panel" style={{ marginTop: '20px' }}>
          <div className="status-row">
            <span>Name</span>
            <strong>
              {user?.first_name} {user?.last_name}
            </strong>
          </div>
          <div className="status-row">
            <span>Email</span>
            <span>{user?.email}</span>
          </div>
          <div className="status-row">
            <span>Role</span>
            <span className="badge badge-ok">{user?.user_type}</span>
          </div>
        </div>

        <p className="meta-note">
          <Link to="/" className="text-link">
            Back to Home
          </Link>
        </p>
      </section>
    </main>
  );
}
