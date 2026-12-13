import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CollectorLayout } from '../../components/layout/CollectorLayout';
import {
  fetchCollectorPickups,
  generateCollectorPickupQr,
  revokeCollectorPickupQr,
  updateCollectorPickupStatus,
} from '../../api/collector.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { formatRequestId } from '../../utils/formatters';

const STATUS_FILTERS = [
  { key: 'all', label: 'All', countKey: 'all' },
  { key: 'ready', label: 'Ready for Pickup', countKey: 'ready' },
  { key: 'in_transit', label: 'In Transit', countKey: 'in_transit' },
  { key: 'completed', label: 'Completed', countKey: 'completed' },
];

const NEXT_ACTION_BY_STATUS = {
  assigned: { target: 'in_transit', label: 'Mark In Transit' },
  accepted: { target: 'in_transit', label: 'Mark In Transit' },
  scheduled: { target: 'in_transit', label: 'Mark In Transit' },
  in_transit: { target: 'completed', label: 'Mark Completed' },
};

const STATUS_LABELS = {
  pending: 'Pending',
  assigned: 'Assigned',
  accepted: 'Accepted',
  scheduled: 'Scheduled',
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

export function CollectorPickupsPage() {
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [pickups, setPickups] = useState([]);
  const [counts, setCounts] = useState({
    all: 0,
    ready: 0,
    in_transit: 0,
    completed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const [selectedPickup, setSelectedPickup] = useState(null);
  const [qrState, setQrState] = useState({
    loading: false,
    revoking: false,
    dataUrl: '',
    token: '',
    expiresAt: '',
    error: '',
    notice: '',
  });

  useEffect(() => {
    let cancelled = false;

    fetchCollectorPickups({ status: statusFilter, search: appliedSearch })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setPickups(Array.isArray(res.data.pickups) ? res.data.pickups : []);
          setCounts(
            res.data.counts || {
              all: 0,
              ready: 0,
              in_transit: 0,
              completed: 0,
            }
          );
          setError('');
        } else {
          setError(res.data?.message || 'Unable to load assigned pickups.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading assigned pickups.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [statusFilter, appliedSearch, refreshTick]);

  useEffect(() => {
    if (!selectedPickup) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setSelectedPickup(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPickup]);

  const handleStatusTab = (nextStatus) => {
    if (nextStatus === statusFilter) return;
    setLoading(true);
    setError('');
    setActionError('');
    setActionSuccess('');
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
    setActionError('');
    setRefreshTick((prev) => prev + 1);
  };

  const handleStatusUpdate = async (pickup, targetStatus) => {
    if (updatingId !== null) return;
    setActionError('');
    setActionSuccess('');
    setUpdatingId(pickup.request_id);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await updateCollectorPickupStatus(pickup.request_id, targetStatus);
      if (res.ok && res.data?.status === 'success') {
        setActionSuccess(
          res.data.message ||
            `${formatRequestId(pickup.request_id)} updated to ${formatStatus(targetStatus)}.`
        );
        if (selectedPickup?.request_id === pickup.request_id && res.data.pickup) {
          setSelectedPickup(res.data.pickup);
        }
        setRefreshTick((prev) => prev + 1);
      } else {
        setActionError(res.data?.message || 'Unable to update pickup status.');
      }
    } catch {
      setActionError('Network error while updating pickup status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <CollectorLayout
      title="Assigned Pickups"
      subtitle="Manage e-waste pickups assigned to your route"
    >
      <section className="portal-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="Pickup status">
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
                onClick={() => handleStatusTab(filter.key)}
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
              aria-label="Search assigned pickups"
              placeholder="Search ID, waste, customer, address..."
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

      {actionError && (
        <div className="alert alert-error" role="alert">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="alert alert-success" role="status">
          {actionSuccess}
        </div>
      )}

      <section className="panel-card">
        {loading ? (
          <div className="loading-panel">
            <span className="spinner" aria-hidden="true" />
            <span>Loading assigned pickups...</span>
          </div>
        ) : pickups.length === 0 ? (
          <div className="empty-state">
            <p>
              {appliedSearch || statusFilter !== 'all'
                ? 'No assigned pickups match your current filter.'
                : 'No pickups are currently assigned to you.'}
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Request ID</th>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Waste Type</th>
                  <th>Quantity</th>
                  <th>Pickup Address</th>
                  <th>Scheduled Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pickups.map((item) => {
                  const statusKey = String(item.status || '').toLowerCase();
                  const statusClass = statusKey.replace(/[^a-z_]/g, '') || 'assigned';
                  const nextAction = NEXT_ACTION_BY_STATUS[statusKey];
                  return (
                    <tr key={item.request_id}>
                      <td>{formatRequestId(item.request_id)}</td>
                      <td>{item.name}</td>
                      <td>{item.phone || '—'}</td>
                      <td>{item.waste_type}</td>
                      <td>{Number(item.quantity).toFixed(2)} kg</td>
                      <td className="cell-truncate" title={item.address}>
                        {item.address}
                      </td>
                      <td>{formatDate(item.scheduled_date)}</td>
                      <td>
                        <span className={`status-pill status-${statusClass}`}>
                          {formatStatus(item.status)}
                        </span>
                      </td>
                      <td>
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setQrState({
                                loading: false,
                                revoking: false,
                                dataUrl: '',
                                token: '',
                                expiresAt: '',
                                error: '',
                                notice: '',
                              });
                              setSelectedPickup(item);
                            }}
                          >
                            Details
                          </button>
                          {nextAction && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={updatingId === item.request_id}
                              onClick={() => handleStatusUpdate(item, nextAction.target)}
                            >
                              {updatingId === item.request_id
                                ? 'Updating...'
                                : nextAction.label}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedPickup && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedPickup(null);
            }
          }}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collector-pickup-title"
          >
            <div className="modal-header">
              <div>
                <h2 id="collector-pickup-title">
                  {formatRequestId(selectedPickup.request_id)}
                </h2>
                <span
                  className={`status-pill status-${String(
                    selectedPickup.status || 'assigned'
                  )
                    .toLowerCase()
                    .replace(/[^a-z_]/g, '')}`}
                >
                  {formatStatus(selectedPickup.status)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedPickup(null)}
                aria-label="Close pickup details"
              >
                Close
              </button>
            </div>

            <dl className="detail-grid">
              <div>
                <dt>Customer Name</dt>
                <dd>{selectedPickup.name || '—'}</dd>
              </div>
              <div>
                <dt>Customer Phone</dt>
                <dd>{selectedPickup.phone || '—'}</dd>
              </div>
              <div>
                <dt>Waste Type</dt>
                <dd>{selectedPickup.waste_type}</dd>
              </div>
              <div>
                <dt>Quantity</dt>
                <dd>{Number(selectedPickup.quantity).toFixed(2)} kg</dd>
              </div>
              <div>
                <dt>Scheduled Pickup</dt>
                <dd>{formatDate(selectedPickup.scheduled_date)}</dd>
              </div>
              <div>
                <dt>Completed On</dt>
                <dd>{formatDate(selectedPickup.completed_date)}</dd>
              </div>
              <div>
                <dt>Driver Name</dt>
                <dd>{selectedPickup.driver_name || '—'}</dd>
              </div>
              <div>
                <dt>Vehicle Number</dt>
                <dd>{selectedPickup.vehicle_number || '—'}</dd>
              </div>
              <div className="detail-full">
                <dt>Pickup Address</dt>
                <dd>{selectedPickup.address}</dd>
              </div>
            </dl>

            {NEXT_ACTION_BY_STATUS[String(selectedPickup.status || '').toLowerCase()] && (
              <div className="qr-panel">
                <div className="qr-panel-header">
                  <div>
                    <h3>Pickup Verification QR Code</h3>
                    <p className="subtitle">
                      Valid for 24 hours. Regenerating invalidates any previous QR code.
                    </p>
                  </div>
                  <div className="action-row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={qrState.loading || qrState.revoking}
                      onClick={async () => {
                        setQrState((prev) => ({
                          ...prev,
                          loading: true,
                          error: '',
                          notice: '',
                        }));
                        try {
                          if (!getCsrfToken()) {
                            await fetchCsrfToken();
                          }
                          const res = await generateCollectorPickupQr(
                            selectedPickup.request_id
                          );
                          if (res.ok && res.data?.token) {
                            const scanUrl = `${window.location.origin}/collector/scan?token=${encodeURIComponent(res.data.token)}`;
                            const dataUrl = await QRCode.toDataURL(scanUrl, {
                              width: 220,
                              margin: 2,
                            });
                            setQrState({
                              loading: false,
                              revoking: false,
                              dataUrl,
                              token: res.data.token,
                              expiresAt: res.data.expires_at || '',
                              error: '',
                              notice: '24-hour QR code generated.',
                            });
                          } else {
                            setQrState((prev) => ({
                              ...prev,
                              loading: false,
                              error: res.data?.message || 'Unable to generate QR code.',
                            }));
                          }
                        } catch {
                          setQrState((prev) => ({
                            ...prev,
                            loading: false,
                            error: 'Network error while generating QR code.',
                          }));
                        }
                      }}
                    >
                      {qrState.loading
                        ? 'Generating...'
                        : qrState.dataUrl
                          ? 'Regenerate QR'
                          : 'Generate QR Code'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={qrState.loading || qrState.revoking}
                      onClick={async () => {
                        setQrState((prev) => ({
                          ...prev,
                          revoking: true,
                          error: '',
                          notice: '',
                        }));
                        try {
                          if (!getCsrfToken()) {
                            await fetchCsrfToken();
                          }
                          const res = await revokeCollectorPickupQr(
                            selectedPickup.request_id
                          );
                          if (res.ok) {
                            setQrState({
                              loading: false,
                              revoking: false,
                              dataUrl: '',
                              token: '',
                              expiresAt: '',
                              error: '',
                              notice: 'QR code revoked.',
                            });
                          } else {
                            setQrState((prev) => ({
                              ...prev,
                              revoking: false,
                              error: res.data?.message || 'Unable to revoke QR code.',
                            }));
                          }
                        } catch {
                          setQrState((prev) => ({
                            ...prev,
                            revoking: false,
                            error: 'Network error while revoking QR code.',
                          }));
                        }
                      }}
                    >
                      {qrState.revoking ? 'Revoking...' : 'Revoke QR'}
                    </button>
                  </div>
                </div>

                {qrState.error && (
                  <div className="alert alert-error" role="alert">
                    {qrState.error}
                  </div>
                )}
                {qrState.notice && (
                  <div className="alert alert-success" role="status">
                    {qrState.notice}
                  </div>
                )}
                {qrState.dataUrl && (
                  <div className="qr-preview-box">
                    <img
                      src={qrState.dataUrl}
                      alt={`QR code for ${formatRequestId(selectedPickup.request_id)}`}
                      width={220}
                      height={220}
                    />
                    <div className="qr-meta">
                      <p>
                        <strong>Expires:</strong>{' '}
                        {qrState.expiresAt ? formatDate(qrState.expiresAt) : '24 hours'}
                      </p>
                      <a
                        href={qrState.dataUrl}
                        download={`pickup-${selectedPickup.request_id}-qr.png`}
                        className="btn btn-secondary btn-sm"
                      >
                        Download QR PNG
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {NEXT_ACTION_BY_STATUS[String(selectedPickup.status || '').toLowerCase()] && (
              <div className="modal-footer-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={updatingId === selectedPickup.request_id}
                  onClick={() =>
                    handleStatusUpdate(
                      selectedPickup,
                      NEXT_ACTION_BY_STATUS[
                        String(selectedPickup.status || '').toLowerCase()
                      ].target
                    )
                  }
                >
                  {updatingId === selectedPickup.request_id
                    ? 'Updating...'
                    : NEXT_ACTION_BY_STATUS[
                        String(selectedPickup.status || '').toLowerCase()
                      ].label}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </CollectorLayout>
  );
}
