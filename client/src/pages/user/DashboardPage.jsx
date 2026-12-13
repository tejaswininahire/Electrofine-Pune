import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchUserDashboard } from '../../api/customer.api';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { useAuth } from '../../hooks/useAuth';
import { formatRequestId } from '../../utils/formatters';

function formatStatusLabel(status) {
  return String(status || 'pending')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function DashboardPage() {
  const { user } = useAuth();
  const isBusiness = String(user?.user_type || '').toLowerCase() === 'business';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState(null);
  const [requests, setRequests] = useState([]);

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await fetchUserDashboard();
      if (res.ok && res.data?.status === 'success') {
        setStats(res.data.stats);
        setRequests(Array.isArray(res.data.requests) ? res.data.requests : []);
      } else {
        setError(res.data?.message || 'Unable to load dashboard data.');
      }
    } catch {
      setError('Unable to connect to the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetchUserDashboard()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setStats(res.data.stats);
          setRequests(Array.isArray(res.data.requests) ? res.data.requests : []);
        } else {
          setError(res.data?.message || 'Unable to load dashboard data.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable to connect to the server. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <CustomerLayout
      title={isBusiness ? 'Business Dashboard' : 'Individual Dashboard'}
      subtitle={
        isBusiness
          ? 'Overview of your business e-waste collection requests and environmental impact'
          : 'Overview of your collection requests and environmental impact'
      }
    >
      <section className="customer-section" aria-label="Quick Actions">
        <div className="customer-section-head">
          <h2 className="customer-section-title">Quick Actions</h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadDashboard}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
        <div className="quick-actions-grid">
          <Link to="/request-pickup" className="quick-action-card">
            <span className="quick-action-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
            </span>
            <span className="quick-action-body">
              <strong>Request Pickup</strong>
              <span>Schedule a new e-waste collection</span>
            </span>
          </Link>
          <Link to="/feedback" className="quick-action-card">
            <span className="quick-action-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </span>
            <span className="quick-action-body">
              <strong>Share Feedback</strong>
              <span>Rate your collection experience</span>
            </span>
          </Link>
          <Link to="/my-requests" className="quick-action-card">
            <span className="quick-action-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
              </svg>
            </span>
            <span className="quick-action-body">
              <strong>My Requests</strong>
              <span>Track status and view request details</span>
            </span>
          </Link>
        </div>
      </section>

      {error && (
        <div className="alert-error" role="alert">
          <div className="card-header" style={{ alignItems: 'center' }}>
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={loadDashboard}>
              Retry
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <section className="panel-card" aria-busy="true">
          <p className="subtitle" style={{ margin: 0 }}>
            Loading dashboard statistics...
          </p>
        </section>
      ) : (
        <>
          <section className="kpi-grid" aria-label="Pickup statistics">
            <article className="kpi-card">
              <span className="kpi-label">Total Requests</span>
              <strong className="kpi-value" data-testid="kpi-total">
                {stats?.total_pickups ?? 0}
              </strong>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">Pending Pickups</span>
              <strong className="kpi-value" data-testid="kpi-pending">
                {stats?.pending_pickups ?? 0}
              </strong>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">Completed Pickups</span>
              <strong className="kpi-value" data-testid="kpi-completed">
                {stats?.completed_pickups ?? 0}
              </strong>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">Total Waste Collected</span>
              <strong className="kpi-value" data-testid="kpi-waste">
                {Number(stats?.total_waste ?? 0).toFixed(2)} kg
              </strong>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">Estimated CO2 Saved</span>
              <strong className="kpi-value" data-testid="kpi-co2">
                {Number(stats?.co2_saved ?? 0).toFixed(2)} kg
              </strong>
            </article>
          </section>

          <section className="panel-card" style={{ marginTop: '20px' }}>
            <div className="card-header" style={{ marginBottom: '16px', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Recent Collection Requests</h2>
              <Link to="/my-requests" className="text-link">
                View All
              </Link>
            </div>

            {requests.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: '0 0 12px' }}>
                  You have not submitted any e-waste collection requests yet.
                </p>
                <Link to="/request-pickup" className="btn">
                  Schedule Your First Pickup
                </Link>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Waste Type</th>
                      <th>Quantity</th>
                      <th>Status</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((req) => {
                      const statusKey = String(req.status || 'pending').toLowerCase();
                      return (
                        <tr key={req.request_id}>
                          <td>{formatRequestId(req.request_id)}</td>
                          <td>{req.waste_type || '—'}</td>
                          <td>{Number(req.quantity || 0).toFixed(2)} kg</td>
                          <td>
                            <span className={`status-pill status-${statusKey}`}>
                              {formatStatusLabel(statusKey)}
                            </span>
                          </td>
                          <td>
                            {req.created_at
                              ? new Date(req.created_at).toLocaleDateString()
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </CustomerLayout>
  );
}
