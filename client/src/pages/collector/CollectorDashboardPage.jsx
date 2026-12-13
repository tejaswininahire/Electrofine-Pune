import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CollectorLayout } from '../../components/layout/CollectorLayout';
import { fetchCollectorDashboard } from '../../api/collector.api';
import { formatRequestId } from '../../utils/formatters';

function formatStatusLabel(status) {
  return String(status || 'assigned')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CollectorDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState(null);
  const [recentPickups, setRecentPickups] = useState([]);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    fetchCollectorDashboard()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setStats(res.data.stats);
          setRecentPickups(
            Array.isArray(res.data.recent_pickups) ? res.data.recent_pickups : []
          );
          setError('');
        } else {
          setError(res.data?.message || 'Unable to load collector dashboard.');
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
  }, [refreshTick]);

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setRefreshTick((prev) => prev + 1);
  };

  return (
    <CollectorLayout
      title="Collector Dashboard"
      subtitle="Overview of your assigned e-waste collection pickups"
    >
      <div className="portal-toolbar">
        <div className="action-row">
          <Link to="/collector/pickups" className="btn">
            View Assigned Pickups
          </Link>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleRefresh}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="alert-error" role="alert">
          <div className="card-header" style={{ alignItems: 'center' }}>
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={handleRefresh}>
              Retry
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <section className="panel-card" aria-busy="true">
          <p className="subtitle" style={{ margin: 0 }}>
            Loading collector statistics...
          </p>
        </section>
      ) : (
        <>
          <section className="stats-grid" aria-label="Collector pickup statistics">
            <article className="stat-card">
              <span className="stat-label">Total Assigned</span>
              <strong className="stat-value">{stats?.total_assigned ?? 0}</strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">Ready for Pickup</span>
              <strong className="stat-value">{stats?.pending_action ?? 0}</strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">In Transit</span>
              <strong className="stat-value">{stats?.in_transit ?? 0}</strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">Completed</span>
              <strong className="stat-value">{stats?.completed ?? 0}</strong>
            </article>
          </section>

          <section className="panel-card">
            <div className="card-header">
              <h2>Recent Assigned Pickups</h2>
              <Link to="/collector/pickups" className="text-link">
                Manage All Pickups
              </Link>
            </div>

            {recentPickups.length === 0 ? (
              <div className="empty-state">
                <p>No pickups are currently assigned to you.</p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>Customer</th>
                      <th>Waste Type</th>
                      <th>Quantity</th>
                      <th>Scheduled Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentPickups.map((item) => {
                      const statusClass = String(item.status || 'assigned')
                        .toLowerCase()
                        .replace(/[^a-z_]/g, '');
                      return (
                        <tr key={item.request_id}>
                          <td>{formatRequestId(item.request_id)}</td>
                          <td>{item.name}</td>
                          <td>{item.waste_type}</td>
                          <td>{Number(item.quantity).toFixed(2)} kg</td>
                          <td>{formatDate(item.scheduled_date)}</td>
                          <td>
                            <span className={`status-pill status-${statusClass}`}>
                              {formatStatusLabel(item.status)}
                            </span>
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
    </CollectorLayout>
  );
}
