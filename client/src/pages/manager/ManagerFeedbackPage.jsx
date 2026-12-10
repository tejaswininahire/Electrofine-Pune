import { useEffect, useState } from 'react';
import { ManagerLayout } from '../../components/layout/ManagerLayout';
import { fetchManagerFeedback } from '../../api/manager.api';

const PER_PAGE = 10;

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

export function ManagerFeedbackPage({ LayoutComponent = ManagerLayout }) {
  const Layout = LayoutComponent;
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState([]);
  const [avgRating, setAvgRating] = useState(0);
  const [breakdown, setBreakdown] = useState({ 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    per_page: PER_PAGE,
    total_pages: 1,
  });

  useEffect(() => {
    let cancelled = false;

    fetchManagerFeedback({ page, perPage: PER_PAGE })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setFeedback(Array.isArray(res.data.feedback) ? res.data.feedback : []);
          setAvgRating(Number(res.data.avg_rating || 0));
          setBreakdown(
            res.data.breakdown || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
          );
          setPagination(
            res.data.pagination || {
              total: 0,
              page,
              per_page: PER_PAGE,
              total_pages: 1,
            }
          );
          setError('');
        } else {
          setError(res.data?.message || 'Unable to load customer feedback.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading customer feedback.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, refreshTick]);

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setRefreshTick((prev) => prev + 1);
  };

  return (
    <Layout
      title="Customer Feedback"
      subtitle="Read-only view of customer ratings and service comments"
    >
      <div className="portal-toolbar">
        <div className="notification-summary">
          Average Rating: <strong>{avgRating.toFixed(2)} / 5</strong> &middot;{' '}
          <strong>{pagination.total}</strong> total review
          {pagination.total === 1 ? '' : 's'}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="alert alert-error error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRefresh}
          >
            Retry
          </button>
        </div>
      )}

      <section className="panel-card" style={{ marginBottom: '20px' }}>
        <h2>Rating Distribution</h2>
        <div className="star-breakdown">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = Number(breakdown[star] || 0);
            const pct =
              pagination.total > 0 ? Math.round((count / pagination.total) * 100) : 0;
            return (
              <div key={star} className="star-row">
                <span className="star-label">{star} ★</span>
                <div className="chart-bar-track">
                  <div className="chart-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                <span className="star-count">{count}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel-card">
        {loading ? (
          <div className="loading-panel">
            <span className="spinner" aria-hidden="true" />
            <span>Loading feedback...</span>
          </div>
        ) : feedback.length === 0 ? (
          <div className="empty-state">
            <p>No customer feedback has been submitted yet.</p>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Rating</th>
                    <th>Comments</th>
                    <th>Submitted On</th>
                  </tr>
                </thead>
                <tbody>
                  {feedback.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name || 'Customer'}</td>
                      <td>
                        <span className="status-pill status-completed">
                          {item.rating} / 5 ★
                        </span>
                      </td>
                      <td>{item.comments}</td>
                      <td>{formatDate(item.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.total_pages > 1 && (
              <nav className="pagination-bar" aria-label="Feedback pagination">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  Previous
                </button>
                <span className="pagination-info">
                  Page {pagination.page} of {pagination.total_pages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page >= pagination.total_pages || loading}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.min(pagination.total_pages, p + 1));
                  }}
                >
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </Layout>
  );
}
