import { useEffect, useState } from 'react';
import { ManagerLayout } from '../../components/layout/ManagerLayout';
import {
  fetchManagerCollectors,
  fetchManagerRequests,
  resendManagerRequestEmail,
  updateManagerRequest,
} from '../../api/manager.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { formatRequestId } from '../../utils/formatters';

const PER_PAGE = 10;

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

const SORT_OPTIONS = [
  { value: 'date_desc', label: 'Newest First' },
  { value: 'date_asc', label: 'Oldest First' },
  { value: 'scheduled_asc', label: 'Scheduled (Soonest)' },
  { value: 'scheduled_desc', label: 'Scheduled (Latest)' },
  { value: 'qty_desc', label: 'Quantity (High to Low)' },
  { value: 'qty_asc', label: 'Quantity (Low to High)' },
  { value: 'name_asc', label: 'Customer Name (A-Z)' },
];

const TERMINAL_STATUSES = new Set(['completed', 'rejected', 'cancelled']);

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

function toDateTimeLocal(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatStatus(status) {
  return String(status || 'pending')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function csvSafeCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function ManagerRequestsPage({ LayoutComponent = ManagerLayout }) {
  const Layout = LayoutComponent;
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('date_desc');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [requests, setRequests] = useState([]);
  const [collectors, setCollectors] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    per_page: PER_PAGE,
    total_pages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [modalForm, setModalForm] = useState({
    status: 'pending',
    scheduled_date: '',
    assigned_collector_id: '',
    driver_name: '',
    vehicle_number: '',
    admin_notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetchManagerCollectors()
      .then((res) => {
        if (!cancelled && res.ok && Array.isArray(res.data?.collectors)) {
          setCollectors(res.data.collectors);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetchManagerRequests({
      page,
      perPage: PER_PAGE,
      status: statusFilter,
      search: appliedSearch,
      dateFrom,
      dateTo,
      sort,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setRequests(Array.isArray(res.data.requests) ? res.data.requests : []);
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
          setError(res.data?.message || 'Unable to load pickup requests.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading pickup requests.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, statusFilter, appliedSearch, dateFrom, dateTo, sort, refreshTick]);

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

  const openManageModal = (item) => {
    setSelectedRequest(item);
    setModalForm({
      status: String(item.status || 'pending').toLowerCase(),
      scheduled_date: toDateTimeLocal(item.scheduled_date),
      assigned_collector_id: item.assigned_collector_id
        ? String(item.assigned_collector_id)
        : '',
      driver_name: item.driver_name || '',
      vehicle_number: item.vehicle_number || '',
      admin_notes: item.admin_notes || '',
    });
    setModalError('');
    setModalSuccess('');
  };

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setRefreshTick((prev) => prev + 1);
  };

  const handleFilterChange = (setter) => (event) => {
    setLoading(true);
    setError('');
    setPage(1);
    setter(event.target.value);
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleClearFilters = () => {
    setLoading(true);
    setError('');
    setPage(1);
    setStatusFilter('all');
    setSort('date_desc');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setAppliedSearch('');
  };

  const handleExportCsv = () => {
    if (requests.length === 0) return;
    const headers = [
      'Request ID',
      'Customer',
      'Email',
      'Phone',
      'Waste Type',
      'Quantity (kg)',
      'Address',
      'Status',
      'Scheduled Date',
      'Assigned Collector',
      'Driver Name',
      'Vehicle Number',
      'Created Date',
    ];
    const lines = [
      headers.map(csvSafeCell).join(','),
      ...requests.map((r) =>
        [
          formatRequestId(r.request_id),
          r.name,
          r.email,
          r.phone,
          r.waste_type,
          r.quantity,
          r.address,
          r.status,
          r.scheduled_date || '',
          r.assigned_to || '',
          r.driver_name || '',
          r.vehicle_number || '',
          r.created_at || '',
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'electrofine-pickup-requests.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveRequest = async (event) => {
    event.preventDefault();
    if (!selectedRequest || saving || resending) return;

    setModalError('');
    setModalSuccess('');
    setSaving(true);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const payload = {
        status: modalForm.status,
        scheduled_date: modalForm.scheduled_date || null,
        assigned_collector_id: modalForm.assigned_collector_id
          ? Number(modalForm.assigned_collector_id)
          : null,
        driver_name: modalForm.driver_name.trim() || null,
        vehicle_number: modalForm.vehicle_number.trim() || null,
        admin_notes: modalForm.admin_notes.trim() || null,
      };

      const res = await updateManagerRequest(selectedRequest.request_id, payload);
      if (res.ok && res.data?.status === 'success') {
        setSelectedRequest(res.data.request);
        setModalSuccess(
          `${res.data.message || 'Request updated.'}${
            res.data.email_sent ? ' Customer notified by email.' : ''
          }`
        );
        setRefreshTick((prev) => prev + 1);
      } else {
        setModalError(res.data?.message || 'Unable to update pickup request.');
      }
    } catch {
      setModalError('Network error while updating pickup request.');
    } finally {
      setSaving(false);
    }
  };

  const handleResendEmail = async () => {
    if (!selectedRequest || saving || resending) return;

    setModalError('');
    setModalSuccess('');
    setResending(true);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const res = await resendManagerRequestEmail(selectedRequest.request_id, {
        scheduled_date: modalForm.scheduled_date || undefined,
        driver_name: modalForm.driver_name.trim() || undefined,
        vehicle_number: modalForm.vehicle_number.trim() || undefined,
        admin_notes: modalForm.admin_notes.trim() || undefined,
      });

      if (res.ok && res.data?.status === 'success') {
        setModalSuccess(res.data.message || 'Schedule email sent.');
      } else {
        setModalError(res.data?.message || 'Unable to send schedule email.');
      }
    } catch {
      setModalError('Network error while sending schedule email.');
    } finally {
      setResending(false);
    }
  };

  const currentModalStatus = String(selectedRequest?.status || 'pending').toLowerCase();
  const isTerminal = TERMINAL_STATUSES.has(currentModalStatus);

  return (
    <Layout
      title="Manage Pickup Requests"
      subtitle="Review, schedule, assign collectors, and export pickup requests"
    >
      <section className="panel-card manager-filter-panel">
        <div className="manager-filters-row">
          <form className="search-form" onSubmit={handleSearchSubmit}>
            <input
              type="search"
              aria-label="Search requests by ID, customer, waste type, or address"
              placeholder="Search ID, customer, waste, address..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <button type="submit" className="btn btn-secondary btn-sm">
              Search
            </button>
          </form>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={handleFilterChange(setStatusFilter)}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort pickup requests"
            value={sort}
            onChange={handleFilterChange(setSort)}
          >
            {SORT_OPTIONS.map((opt) => (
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
              onChange={handleFilterChange(setDateFrom)}
            />
            <span>to</span>
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={handleFilterChange(setDateTo)}
            />
          </div>

          <div className="action-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleClearFilters}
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
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleExportCsv}
              disabled={requests.length === 0}
            >
              Export CSV
            </button>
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
            <span>Loading pickup requests...</span>
          </div>
        ) : requests.length === 0 ? (
          <div className="empty-state">
            <p>No pickup requests match your current filters.</p>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Customer</th>
                    <th>Waste Type</th>
                    <th>Quantity</th>
                    <th>Status</th>
                    <th>Scheduled Date</th>
                    <th>Assigned Collector</th>
                    <th>Created</th>
                    <th>Action</th>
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
                        <td>{item.name}</td>
                        <td>{item.waste_type}</td>
                        <td>{Number(item.quantity).toFixed(2)} kg</td>
                        <td>
                          <span className={`status-pill status-${statusClass}`}>
                            {formatStatus(item.status)}
                          </span>
                        </td>
                        <td>{formatDate(item.scheduled_date)}</td>
                        <td>{item.assigned_to || 'Unassigned'}</td>
                        <td>{formatDate(item.created_at)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openManageModal(item)}
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination.total_pages > 1 && (
              <nav className="pagination-bar" aria-label="Requests pagination">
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
            className="modal-card modal-card-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="manager-request-title"
          >
            <div className="modal-header">
              <div>
                <h2 id="manager-request-title">
                  Manage {formatRequestId(selectedRequest.request_id)}
                </h2>
                <span
                  className={`status-pill status-${currentModalStatus.replace(/[^a-z_]/g, '')}`}
                >
                  {formatStatus(selectedRequest.status)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedRequest(null)}
                aria-label="Close request modal"
              >
                Close
              </button>
            </div>

            <dl className="detail-grid" style={{ marginBottom: '18px' }}>
              <div>
                <dt>Customer</dt>
                <dd>{selectedRequest.name || '—'}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{selectedRequest.email || '—'}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{selectedRequest.phone || '—'}</dd>
              </div>
              <div>
                <dt>Waste &amp; Quantity</dt>
                <dd>
                  {selectedRequest.waste_type} ({Number(selectedRequest.quantity).toFixed(2)} kg)
                </dd>
              </div>
              <div className="detail-full">
                <dt>Pickup Address</dt>
                <dd>{selectedRequest.address}</dd>
              </div>
            </dl>

            {modalError && (
              <div className="alert alert-error" role="alert">
                {modalError}
              </div>
            )}
            {modalSuccess && (
              <div className="alert alert-success" role="status">
                {modalSuccess}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSaveRequest}>
              <div className="modal-form-grid">
                <div className="form-group">
                  <label htmlFor="mgr-status">Status</label>
                  <select
                    id="mgr-status"
                    value={modalForm.status}
                    disabled={saving || resending || isTerminal}
                    onChange={(event) =>
                      setModalForm((prev) => ({ ...prev, status: event.target.value }))
                    }
                  >
                    {STATUS_OPTIONS.filter((o) => o.value !== 'all').map((opt) => {
                      const disabledOption =
                        currentModalStatus === 'in_transit' && opt.value === 'pending';
                      return (
                        <option key={opt.value} value={opt.value} disabled={disabledOption}>
                          {opt.label}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="mgr-scheduled">Scheduled Date/Time</label>
                  <input
                    id="mgr-scheduled"
                    type="datetime-local"
                    value={modalForm.scheduled_date}
                    disabled={saving || resending || isTerminal}
                    onChange={(event) =>
                      setModalForm((prev) => ({
                        ...prev,
                        scheduled_date: event.target.value,
                      }))
                    }
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="mgr-collector">Assign Collector</label>
                  <select
                    id="mgr-collector"
                    value={modalForm.assigned_collector_id}
                    disabled={saving || resending || isTerminal}
                    onChange={(event) =>
                      setModalForm((prev) => ({
                        ...prev,
                        assigned_collector_id: event.target.value,
                      }))
                    }
                  >
                    <option value="">Unassigned</option>
                    {collectors.map((col) => (
                      <option key={col.user_id} value={String(col.user_id)}>
                        {col.full_name} ({col.active_pickups} active)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="mgr-driver">Driver Name</label>
                  <input
                    id="mgr-driver"
                    type="text"
                    maxLength={255}
                    value={modalForm.driver_name}
                    disabled={saving || resending || isTerminal}
                    onChange={(event) =>
                      setModalForm((prev) => ({ ...prev, driver_name: event.target.value }))
                    }
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="mgr-vehicle">Vehicle Number</label>
                  <input
                    id="mgr-vehicle"
                    type="text"
                    maxLength={100}
                    value={modalForm.vehicle_number}
                    disabled={saving || resending || isTerminal}
                    onChange={(event) =>
                      setModalForm((prev) => ({
                        ...prev,
                        vehicle_number: event.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="mgr-notes">Admin / Operational Notes</label>
                <textarea
                  id="mgr-notes"
                  rows={3}
                  maxLength={2000}
                  value={modalForm.admin_notes}
                  disabled={saving || resending || isTerminal}
                  onChange={(event) =>
                    setModalForm((prev) => ({ ...prev, admin_notes: event.target.value }))
                  }
                />
              </div>

              {selectedRequest.completion_proof && (
                <div className="portal-card" style={{ marginTop: '12px', padding: '14px' }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem' }}>
                    Collector Completion Proof
                  </h3>
                  <dl className="detail-grid" style={{ marginBottom: '10px' }}>
                    <div>
                      <dt>Collected Weight</dt>
                      <dd>
                        {Number(selectedRequest.completion_proof.collected_weight || 0).toFixed(2)}{' '}
                        kg
                      </dd>
                    </div>
                    <div>
                      <dt>Captured At</dt>
                      <dd>{formatDate(selectedRequest.completion_proof.captured_at)}</dd>
                    </div>
                    {selectedRequest.completion_proof.gps && (
                      <div>
                        <dt>GPS Coordinates</dt>
                        <dd>
                          {selectedRequest.completion_proof.gps.lat},{' '}
                          {selectedRequest.completion_proof.gps.lng}
                        </dd>
                      </div>
                    )}
                    {selectedRequest.completion_proof.remarks && (
                      <div className="detail-full">
                        <dt>Collector Remarks</dt>
                        <dd>{selectedRequest.completion_proof.remarks}</dd>
                      </div>
                    )}
                  </dl>
                  {selectedRequest.completion_proof.photo_data_url && (
                    <div style={{ marginBottom: '10px' }}>
                      <img
                        src={selectedRequest.completion_proof.photo_data_url}
                        alt="Collector completion proof photo"
                        style={{
                          maxHeight: '180px',
                          width: '100%',
                          objectFit: 'contain',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}
                      />
                    </div>
                  )}
                  {selectedRequest.completion_proof.signature_data_url && (
                    <div>
                      <img
                        src={selectedRequest.completion_proof.signature_data_url}
                        alt="Customer signature"
                        style={{
                          maxHeight: '90px',
                          objectFit: 'contain',
                          background: '#ffffff',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {isTerminal && (
                <div className="alert alert-success" role="note" style={{ marginTop: '10px' }}>
                  This pickup request is in terminal status &ldquo;{currentModalStatus}&rdquo; and is
                  locked from further editing.
                </div>
              )}

              <div className="modal-footer-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving || resending || isTerminal}
                  onClick={handleResendEmail}
                >
                  {resending ? 'Sending Email...' : 'Resend Schedule Email'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving || resending || isTerminal}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
