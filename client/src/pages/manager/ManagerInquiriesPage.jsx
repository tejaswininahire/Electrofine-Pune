import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ManagerLayout } from '../../components/layout/ManagerLayout';
import {
  fetchManagerInquiries,
  updateManagerInquiryStatus,
} from '../../api/manager.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { formatInquiryId } from '../../utils/formatters';
import './ManagerInquiriesPage.css';

const PER_PAGE = 10;

const INQUIRY_STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'closed', label: 'Closed' },
];

function formatDateTime(value) {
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

function formatInquiryStatus(status) {
  const value = String(status || 'new').toLowerCase();
  if (value === 'new') return 'New';
  if (value === 'contacted') return 'Contacted';
  if (value === 'closed') return 'Closed';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function getStatusPillClass(status) {
  const value = String(status || 'new').toLowerCase();
  if (value === 'new') return 'inq-status-new';
  if (value === 'contacted') return 'inq-status-contacted';
  if (value === 'closed') return 'inq-status-closed';
  return 'inq-status-new';
}

export function ManagerInquiriesPage({ LayoutComponent = ManagerLayout }) {
  const Layout = LayoutComponent;
  const [searchParams, setSearchParams] = useSearchParams();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [inquiries, setInquiries] = useState([]);
  const [summary, setSummary] = useState({
    all: 0,
    new: 0,
    contacted: 0,
    closed: 0,
  });
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    per_page: PER_PAGE,
    total_pages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedInquiry, setSelectedInquiry] = useState(null);
  const [modalStatus, setModalStatus] = useState('new');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');

  const deepLinkInquiryId = searchParams.get('inquiryId');

  useEffect(() => {
    let cancelled = false;

    fetchManagerInquiries({
      page,
      perPage: PER_PAGE,
      status: statusFilter,
      search: appliedSearch,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          const rows = Array.isArray(res.data.inquiries) ? res.data.inquiries : [];
          setInquiries(rows);
          if (res.data.summary) {
            setSummary(res.data.summary);
          }
          setPagination(
            res.data.pagination || {
              total: rows.length,
              page,
              per_page: PER_PAGE,
              total_pages: 1,
            }
          );
        } else {
          setError(res.data?.message || 'Unable to load public inquiries.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading public inquiries.');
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
  }, [page, statusFilter, appliedSearch, refreshTick]);

  useEffect(() => {
    if (!deepLinkInquiryId) return;
    const targetId = Number(deepLinkInquiryId);
    if (!Number.isInteger(targetId) || targetId <= 0) return;

    let cancelled = false;
    fetchManagerInquiries({ page: 1, perPage: 5, inquiryId: targetId })
      .then((res) => {
        if (cancelled) return;
        const row = res.ok && res.data?.inquiries?.[0];
        if (row) {
          setSelectedInquiry(row);
          setModalStatus(row.status || 'new');
          setModalError('');
          setModalSuccess('');
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [deepLinkInquiryId]);

  const openModal = (inquiry) => {
    setSelectedInquiry(inquiry);
    setModalStatus(inquiry.status || 'new');
    setModalError('');
    setModalSuccess('');
  };

  const closeModal = () => {
    setSelectedInquiry(null);
    setModalError('');
    setModalSuccess('');
    if (searchParams.has('inquiryId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('inquiryId');
      setSearchParams(next, { replace: true });
    }
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleResetFilters = () => {
    setLoading(true);
    setError('');
    setStatusFilter('all');
    setSearchInput('');
    setAppliedSearch('');
    setPage(1);
  };

  const handleSaveStatus = async (event) => {
    event.preventDefault();
    if (!selectedInquiry || saving) return;

    setSaving(true);
    setModalError('');
    setModalSuccess('');

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await updateManagerInquiryStatus(selectedInquiry.inquiry_id, modalStatus);
      if (res.ok && res.data?.status === 'success') {
        const updated = res.data.inquiry;
        setSelectedInquiry(updated);
        setModalStatus(updated.status || modalStatus);
        setModalSuccess('Inquiry status updated.');
        setInquiries((prev) =>
          prev.map((item) =>
            Number(item.inquiry_id) === Number(updated.inquiry_id) ? updated : item
          )
        );
        setRefreshTick((prev) => prev + 1);
      } else {
        setModalError(res.data?.message || 'Unable to update inquiry status.');
      }
    } catch {
      setModalError('Network error while updating inquiry status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="inq-page">
        <header className="inq-header">
          <h1 className="inq-header-title">Public Inquiries</h1>
          <p className="inq-header-subtitle">
            Review and follow up on visitor inquiries submitted from the public Contact page
          </p>
        </header>

        <section className="inq-kpi-grid" aria-label="Inquiry summary">
          <article className="inq-kpi-card">
            <span className="inq-kpi-label">
              <span className="inq-kpi-dot inq-kpi-dot-total" aria-hidden="true" />
              Total Inquiries
            </span>
            <strong className="inq-kpi-value">{summary.all}</strong>
          </article>
          <article className="inq-kpi-card">
            <span className="inq-kpi-label">
              <span className="inq-kpi-dot inq-kpi-dot-new" aria-hidden="true" />
              New
            </span>
            <strong className="inq-kpi-value">{summary.new}</strong>
          </article>
          <article className="inq-kpi-card">
            <span className="inq-kpi-label">
              <span className="inq-kpi-dot inq-kpi-dot-contacted" aria-hidden="true" />
              Contacted
            </span>
            <strong className="inq-kpi-value">{summary.contacted}</strong>
          </article>
          <article className="inq-kpi-card">
            <span className="inq-kpi-label">
              <span className="inq-kpi-dot inq-kpi-dot-closed" aria-hidden="true" />
              Closed
            </span>
            <strong className="inq-kpi-value">{summary.closed}</strong>
          </article>
        </section>

        <section className="inq-surface-card">
          <form className="inq-toolbar" onSubmit={handleSearchSubmit}>
            <div className="inq-field">
              <label htmlFor="inq-search">Search Inquiries</label>
              <input
                id="inq-search"
                type="search"
                placeholder="Search by name, phone, email, waste type, or message..."
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>

            <div className="inq-field">
              <label htmlFor="inq-status">Status</label>
              <select
                id="inq-status"
                value={statusFilter}
                onChange={(event) => {
                  setLoading(true);
                  setError('');
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
              >
                {INQUIRY_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="inq-toolbar-actions">
              <button type="submit" className="inq-btn inq-btn-primary">
                Apply
              </button>
              <button
                type="button"
                className="inq-btn inq-btn-secondary"
                onClick={handleResetFilters}
              >
                Reset
              </button>
            </div>
          </form>

          {error && (
            <div className="alert alert-error error-banner" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="inq-btn inq-btn-secondary inq-btn-sm"
                onClick={() => {
                  setLoading(true);
                  setError('');
                  setRefreshTick((prev) => prev + 1);
                }}
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="loading-panel">
              <span className="spinner" aria-hidden="true" />
              <span>Loading public inquiries...</span>
            </div>
          ) : inquiries.length === 0 ? (
            <div className="empty-state">
              <p>No public inquiries match the current filters.</p>
            </div>
          ) : (
            <>
              <div className="inq-table-wrap">
                <table className="inq-table">
                  <thead>
                    <tr>
                      <th>Inquiry ID</th>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Waste Type</th>
                      <th>Status</th>
                      <th>Submitted</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inquiries.map((inq) => (
                      <tr key={inq.inquiry_id}>
                        <td>
                          <span className="inq-id-badge">{formatInquiryId(inq.inquiry_id)}</span>
                        </td>
                        <td>{inq.full_name}</td>
                        <td>{inq.phone}</td>
                        <td className="inq-email-cell" title={inq.email || ''}>
                          {inq.email || '—'}
                        </td>
                        <td>{inq.waste_type}</td>
                        <td>
                          <span className={`inq-status-pill ${getStatusPillClass(inq.status)}`}>
                            {formatInquiryStatus(inq.status)}
                          </span>
                        </td>
                        <td className="inq-date-cell">{formatDateTime(inq.created_at)}</td>
                        <td>
                          <button
                            type="button"
                            className="inq-btn inq-btn-secondary inq-btn-sm"
                            onClick={() => openModal(inq)}
                          >
                            View / Update
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="inq-pagination">
                <span className="inq-pagination-info">
                  Page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
                </span>
                <div className="inq-pagination-actions">
                  <button
                    type="button"
                    className="inq-btn inq-btn-secondary inq-btn-sm"
                    disabled={page <= 1}
                    onClick={() => {
                      setLoading(true);
                      setPage((p) => Math.max(1, p - 1));
                    }}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="inq-btn inq-btn-secondary inq-btn-sm"
                    disabled={page >= pagination.total_pages}
                    onClick={() => {
                      setLoading(true);
                      setPage((p) => Math.min(pagination.total_pages, p + 1));
                    }}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>

        {selectedInquiry && (
          <div
            className="inq-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="manager-inquiry-title"
          >
            <div className="inq-modal-card">
              <div className="inq-modal-header">
                <div className="inq-modal-title-row">
                  <h2 id="manager-inquiry-title" className="inq-modal-title">
                    Inquiry {formatInquiryId(selectedInquiry.inquiry_id)}
                  </h2>
                  <span
                    className={`inq-status-pill ${getStatusPillClass(selectedInquiry.status)}`}
                  >
                    {formatInquiryStatus(selectedInquiry.status)}
                  </span>
                </div>
                <button
                  type="button"
                  className="inq-btn inq-btn-secondary inq-btn-sm"
                  onClick={closeModal}
                  aria-label="Close inquiry modal"
                >
                  Close
                </button>
              </div>

              <div className="inq-modal-section">
                <h3 className="inq-modal-section-title">Visitor &amp; Pickup Details</h3>
                <dl className="inq-detail-grid">
                  <div className="inq-detail-item">
                    <dt>Visitor Name</dt>
                    <dd>{selectedInquiry.full_name}</dd>
                  </div>
                  <div className="inq-detail-item">
                    <dt>Phone</dt>
                    <dd>{selectedInquiry.phone}</dd>
                  </div>
                  <div className="inq-detail-item">
                    <dt>Email</dt>
                    <dd>{selectedInquiry.email || '—'}</dd>
                  </div>
                  <div className="inq-detail-item">
                    <dt>Waste Type</dt>
                    <dd>{selectedInquiry.waste_type}</dd>
                  </div>
                  <div className="inq-detail-item inq-detail-full">
                    <dt>Address / Location</dt>
                    <dd>{selectedInquiry.address}</dd>
                  </div>
                </dl>
              </div>

              <div className="inq-modal-section">
                <h3 className="inq-modal-section-title">Inquiry Message</h3>
                <div className="inq-message-box">{selectedInquiry.message}</div>
              </div>

              <div className="inq-modal-section">
                <h3 className="inq-modal-section-title">Timeline &amp; Audit</h3>
                <dl className="inq-detail-grid">
                  <div className="inq-detail-item">
                    <dt>Submitted At</dt>
                    <dd>{formatDateTime(selectedInquiry.created_at)}</dd>
                  </div>
                  <div className="inq-detail-item">
                    <dt>Last Updated</dt>
                    <dd>
                      {selectedInquiry.updated_at
                        ? `${formatDateTime(selectedInquiry.updated_at)}${
                            selectedInquiry.updated_by_name
                              ? ` by ${selectedInquiry.updated_by_name}`
                              : ''
                          }`
                        : 'Not yet updated'}
                    </dd>
                  </div>
                </dl>
              </div>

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

              <form className="inq-status-form" onSubmit={handleSaveStatus}>
                <div className="inq-status-form-row">
                  <div className="inq-field inq-status-select-wrap">
                    <label htmlFor="inq-modal-status">Update Inquiry Status</label>
                    <select
                      id="inq-modal-status"
                      value={modalStatus}
                      disabled={saving}
                      onChange={(event) => setModalStatus(event.target.value)}
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>

                  <div className="inq-modal-actions">
                    <button type="submit" className="inq-btn inq-btn-primary" disabled={saving}>
                      {saving ? 'Saving...' : 'Save Status'}
                    </button>
                    <button
                      type="button"
                      className="inq-btn inq-btn-secondary"
                      onClick={closeModal}
                      disabled={saving}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
