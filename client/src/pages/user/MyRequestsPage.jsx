import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { fetchMyRequests } from '../../api/customer.api';
import { formatRequestId } from '../../utils/formatters';

const STATUS_FILTERS = [
  { key: 'all', label: 'All', countKey: 'all' },
  { key: 'pending', label: 'Pending', countKey: 'pending' },
  { key: 'in_progress', label: 'In Progress', countKey: 'assigned' },
  { key: 'completed', label: 'Completed', countKey: 'completed' },
];

const STATUS_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  scheduled: 'Scheduled',
  assigned: 'Assigned',
  in_transit: 'In Transit',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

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

function formatStatus(status) {
  const key = String(status || '').toLowerCase();
  return STATUS_LABELS[key] || status || 'Unknown';
}

export function MyRequestsPage() {
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [requests, setRequests] = useState([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    assigned: 0,
    completed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRequest, setSelectedRequest] = useState(null);

  useEffect(() => {
    let cancelled = false;

    fetchMyRequests({ status: statusFilter, search: appliedSearch })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setRequests(Array.isArray(res.data?.requests) ? res.data.requests : []);
          setCounts(
            res.data?.counts || {
              all: 0,
              pending: 0,
              assigned: 0,
              completed: 0,
            }
          );
          setError('');
        } else {
          setError(
            res.data?.message || 'Unable to load your collection requests.'
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading your collection requests.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [statusFilter, appliedSearch, refreshTick]);

  useEffect(() => {
    if (!selectedRequest) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setSelectedRequest(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRequest]);

  const handleStatusChange = (nextStatus) => {
    if (nextStatus === statusFilter) return;
    setLoading(true);
    setError('');
    setStatusFilter(nextStatus);
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setAppliedSearch(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    if (appliedSearch) {
      setLoading(true);
      setError('');
      setAppliedSearch('');
    }
  };

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setRefreshTick((prev) => prev + 1);
  };

  return (
    <CustomerLayout
      title="My Collection Requests"
      subtitle="Track and inspect all your e-waste pickup requests"
    >
      <section className="panel-card customer-toolbar-card">
        <div className="portal-toolbar" style={{ marginBottom: 0 }}>
          <div className="filter-tabs" role="tablist" aria-label="Request status">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.key;
              const count = counts[filter.countKey] ?? 0;
              return (
                <button
                  key={filter.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`filter-tab${active ? ' active' : ''}`}
                  onClick={() => handleStatusChange(filter.key)}
                >
                  <span>{filter.label}</span>
                  <span className="filter-count">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="toolbar-controls">
            <form className="search-form" onSubmit={handleSearchSubmit}>
              <input
                type="search"
                aria-label="Search by request ID or waste type"
                placeholder="Search ID or waste type..."
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Search
              </button>
              {(searchInput || appliedSearch) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleClearSearch}
                >
                  Clear
                </button>
              )}
            </form>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleRefresh}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>

            <Link to="/request-pickup" className="btn btn-primary btn-sm">
              + New Request
            </Link>
          </div>
        </div>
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
            <span>Loading your collection requests...</span>
          </div>
        ) : requests.length === 0 ? (
          <div className="empty-state">
            <p>
              {appliedSearch || statusFilter !== 'all'
                ? 'No collection requests match your current filter.'
                : 'You have not submitted any collection requests yet.'}
            </p>
            <Link to="/request-pickup" className="btn btn-primary btn-sm">
              Request a Pickup
            </Link>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Request ID</th>
                  <th>Waste Type</th>
                  <th>Quantity</th>
                  <th>Address</th>
                  <th>Request Date</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((item) => {
                  const statusClass = String(item.status || 'pending')
                    .toLowerCase()
                    .replace(/[^a-z_]/g, '');
                  return (
                    <tr key={item.request_id}>
                      <td>{formatRequestId(item.request_id)}</td>
                      <td>{item.waste_type}</td>
                      <td>{Number(item.quantity).toFixed(2)} kg</td>
                      <td className="cell-truncate" title={item.address}>
                        {item.address}
                      </td>
                      <td>{formatDate(item.created_at)}</td>
                      <td>
                        <span className={`status-pill status-${statusClass}`}>
                          {formatStatus(item.status)}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setSelectedRequest(item)}
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedRequest && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedRequest(null);
            }
          }}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="request-detail-title"
          >
            <div className="modal-header">
              <div>
                <h2 id="request-detail-title">
                  {formatRequestId(selectedRequest.request_id)}
                </h2>
                <span
                  className={`status-pill status-${String(
                    selectedRequest.status || 'pending'
                  )
                    .toLowerCase()
                    .replace(/[^a-z_]/g, '')}`}
                >
                  {formatStatus(selectedRequest.status)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedRequest(null)}
                aria-label="Close request details"
              >
                Close
              </button>
            </div>

            <dl className="detail-grid">
              <div>
                <dt>Waste Type</dt>
                <dd>{selectedRequest.waste_type}</dd>
              </div>
              <div>
                <dt>Quantity</dt>
                <dd>{Number(selectedRequest.quantity).toFixed(2)} kg</dd>
              </div>
              <div>
                <dt>Contact Name</dt>
                <dd>{selectedRequest.name || '—'}</dd>
              </div>
              <div>
                <dt>Contact Email</dt>
                <dd>{selectedRequest.email || '—'}</dd>
              </div>
              <div>
                <dt>Contact Phone</dt>
                <dd>{selectedRequest.phone || '—'}</dd>
              </div>
              <div>
                <dt>Submitted On</dt>
                <dd>{formatDate(selectedRequest.created_at)}</dd>
              </div>
              <div>
                <dt>Last Updated</dt>
                <dd>{formatDate(selectedRequest.updated_at)}</dd>
              </div>
              <div>
                <dt>Scheduled Pickup</dt>
                <dd>{formatDate(selectedRequest.scheduled_date)}</dd>
              </div>
              <div>
                <dt>Completed On</dt>
                <dd>{formatDate(selectedRequest.completed_date)}</dd>
              </div>
              <div>
                <dt>Driver Name</dt>
                <dd>{selectedRequest.driver_name || 'Not assigned yet'}</dd>
              </div>
              <div>
                <dt>Vehicle Number</dt>
                <dd>{selectedRequest.vehicle_number || '—'}</dd>
              </div>
              <div className="detail-full">
                <dt>Pickup Address</dt>
                <dd>{selectedRequest.address}</dd>
              </div>
              <div className="detail-full">
                <dt>Admin / Operations Notes</dt>
                <dd>{selectedRequest.admin_notes || 'No notes provided.'}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </CustomerLayout>
  );
}
