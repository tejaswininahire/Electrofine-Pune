import { useEffect, useState } from 'react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { fetchAdminActivityLogs } from '../../api/admin.api';

const PER_PAGE = 20;

const ROLE_OPTIONS = [
  { value: '', label: 'All Roles' },
  { value: 'individual', label: 'Individual' },
  { value: 'business', label: 'Business' },
  { value: 'collector', label: 'Collector' },
  { value: 'manager', label: 'Manager' },
  { value: 'admin', label: 'Admin' },
  { value: 'superadmin', label: 'Superadmin' },
  { value: 'guest', label: 'Guest' },
];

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
    second: '2-digit',
  });
}

export function AdminActivityLogsPage({ LayoutComponent = AdminLayout }) {
  const Layout = LayoutComponent;
  const [page, setPage] = useState(1);
  const [userRole, setUserRole] = useState('');
  const [activityTypeInput, setActivityTypeInput] = useState('');
  const [appliedActivityType, setAppliedActivityType] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    per_page: PER_PAGE,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    fetchAdminActivityLogs({
      page,
      perPage: PER_PAGE,
      activityType: appliedActivityType,
      userRole,
      search: appliedSearch,
      dateFrom,
      dateTo,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setLogs(Array.isArray(res.data.logs) ? res.data.logs : []);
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
          setError(res.data?.message || 'Unable to load activity logs.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading activity logs.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    page,
    userRole,
    appliedActivityType,
    appliedSearch,
    dateFrom,
    dateTo,
    refreshTick,
  ]);

  const handleApplyFilters = (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setPage(1);
    setAppliedSearch(searchInput.trim());
    setAppliedActivityType(activityTypeInput.trim());
    setRefreshTick((prev) => prev + 1);
  };

  const handleReset = () => {
    setLoading(true);
    setError('');
    setPage(1);
    setUserRole('');
    setActivityTypeInput('');
    setAppliedActivityType('');
    setSearchInput('');
    setAppliedSearch('');
    setDateFrom('');
    setDateTo('');
    setRefreshTick((prev) => prev + 1);
  };

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setRefreshTick((prev) => prev + 1);
  };

  return (
    <Layout
      title="System Activity Logs"
      subtitle="Read-only audit trail of authentication, collection, and administrative events"
    >
      <section className="panel-card manager-filter-panel">
        <form className="manager-filters-row" onSubmit={handleApplyFilters}>
          <input
            type="search"
            aria-label="Search activity logs"
            placeholder="Search user, description, activity..."
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />

          <input
            type="text"
            aria-label="Filter by activity type"
            placeholder="Activity type (e.g. login)"
            value={activityTypeInput}
            onChange={(event) => setActivityTypeInput(event.target.value)}
          />

          <select
            aria-label="Filter by user role"
            value={userRole}
            onChange={(event) => {
              setLoading(true);
              setError('');
              setPage(1);
              setUserRole(event.target.value);
            }}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="date-range-group">
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(event) => {
                setLoading(true);
                setError('');
                setPage(1);
                setDateFrom(event.target.value);
              }}
            />
            <span>to</span>
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(event) => {
                setLoading(true);
                setError('');
                setPage(1);
                setDateTo(event.target.value);
              }}
            />
          </div>

          <div className="action-row">
            <button type="submit" className="btn btn-primary btn-sm">
              Apply
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleReset}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleRefresh}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </form>
      </section>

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

      <section className="panel-card">
        {loading ? (
          <div className="loading-panel">
            <span className="spinner" aria-hidden="true" />
            <span>Loading activity logs...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <p>No activity logs match your current filters.</p>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Role</th>
                    <th>Activity Type</th>
                    <th>Description</th>
                    <th>IP Address</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((item) => (
                    <tr key={item.log_id}>
                      <td>{item.username || 'Guest'}</td>
                      <td>
                        <span className="status-pill status-assigned">
                          {item.user_role || 'guest'}
                        </span>
                      </td>
                      <td>
                        <code>{item.activity_type}</code>
                      </td>
                      <td>{item.description || '—'}</td>
                      <td>{item.ip_address || '—'}</td>
                      <td>{formatDate(item.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.total_pages > 1 && (
              <nav className="pagination-bar" aria-label="Activity logs pagination">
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
                  Page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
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
