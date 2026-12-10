import { useEffect, useState } from 'react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import {
  createAdminStaff,
  fetchAdminStaff,
  resendAdminStaffSetup,
} from '../../api/admin.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const INITIAL_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  role: 'collector',
};

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function validateStaffForm(form) {
  const errors = {};
  const firstName = form.first_name.trim();
  const lastName = form.last_name.trim();
  const email = form.email.trim().toLowerCase();
  const phone = form.phone.trim();

  if (!firstName || firstName.length > 100) {
    errors.first_name = 'First name is required (max 100 characters).';
  }
  if (!lastName || lastName.length > 100) {
    errors.last_name = 'Last name is required (max 100 characters).';
  }
  if (!email || email.length > 255 || !EMAIL_REGEX.test(email)) {
    errors.email = 'Valid email address is required.';
  }
  if (!phone || !PHONE_REGEX.test(phone)) {
    errors.phone = 'Valid phone number is required (7–20 characters).';
  }
  if (form.role !== 'collector' && form.role !== 'manager') {
    errors.role = 'Role must be Collector or Manager.';
  }

  return { errors, firstName, lastName, email, phone };
}

export function AdminStaffPage({ LayoutComponent = AdminLayout }) {
  const Layout = LayoutComponent;
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');

  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createNotice, setCreateNotice] = useState(null);

  const [resendingId, setResendingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  useEffect(() => {
    let cancelled = false;

    fetchAdminStaff()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setStaff(Array.isArray(res.data.staff) ? res.data.staff : []);
          setError('');
        } else {
          setError(res.data?.message || 'Unable to load staff accounts.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading staff accounts.');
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

  const handleFieldChange = (field) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    setCreateError('');
  };

  const handleCreateSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setCreateError('');
    setCreateNotice(null);

    const { errors, firstName, lastName, email, phone } = validateStaffForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await createAdminStaff({
        first_name: firstName,
        last_name: lastName,
        email,
        phone,
        role: form.role,
      });

      if (res.ok && res.data?.status === 'success') {
        const emailSent = Boolean(res.data.email_sent);
        setCreateNotice({
          type: emailSent ? 'success' : 'warning',
          text: emailSent
            ? res.data.message || `Password-setup invitation sent to ${email}.`
            : 'Staff account created, but the password-setup email could not be delivered. Use Resend Setup below to retry.',
        });
        setForm(INITIAL_FORM);
        setFieldErrors({});
        setRefreshTick((prev) => prev + 1);
      } else {
        setCreateError(res.data?.message || 'Unable to create staff account.');
      }
    } catch {
      setCreateError('Network error while creating staff account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendInvite = async (member) => {
    if (resendingId !== null) return;
    setActionError('');
    setActionSuccess('');
    setResendingId(member.user_id);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await resendAdminStaffSetup(member.user_id);
      if (res.ok && res.data?.status === 'success') {
        setActionSuccess(
          res.data.message || `Password-setup invitation sent to ${member.email}.`
        );
      } else {
        setActionError(res.data?.message || 'Unable to send setup invitation.');
      }
    } catch {
      setActionError('Network error while sending setup invitation.');
    } finally {
      setResendingId(null);
    }
  };

  const filteredStaff = staff.filter((member) => {
    if (roleFilter !== 'all' && member.user_type !== roleFilter) return false;
    if (statusFilter !== 'all' && member.status !== statusFilter) return false;
    const q = searchInput.trim().toLowerCase();
    if (q) {
      const haystack = `${member.first_name} ${member.last_name} ${member.email} ${member.phone}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return (
    <Layout
      title="Staff Management"
      subtitle="Provision Collector and Manager accounts and resend password-setup invitations"
    >
      <div className="admin-staff-grid">
        <section className="panel-card">
          <h2>Create Staff Account</h2>
          <p className="subtitle">
            New accounts receive a secure password-setup link by email. No plaintext
            passwords are generated or displayed.
          </p>

          {createError && (
            <div className="alert alert-error" role="alert">
              {createError}
            </div>
          )}

          {createNotice && (
            <div
              className={`alert ${
                createNotice.type === 'success' ? 'alert-success' : 'alert-error'
              }`}
              role="status"
            >
              {createNotice.text}
            </div>
          )}

          <form className="auth-form" onSubmit={handleCreateSubmit} noValidate>
            <div className="modal-form-grid">
              <div className="form-group">
                <label htmlFor="staff-first-name">First Name</label>
                <input
                  id="staff-first-name"
                  type="text"
                  maxLength={100}
                  value={form.first_name}
                  onChange={handleFieldChange('first_name')}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.first_name)}
                />
                {fieldErrors.first_name && (
                  <span className="field-error">{fieldErrors.first_name}</span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="staff-last-name">Last Name</label>
                <input
                  id="staff-last-name"
                  type="text"
                  maxLength={100}
                  value={form.last_name}
                  onChange={handleFieldChange('last_name')}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.last_name)}
                />
                {fieldErrors.last_name && (
                  <span className="field-error">{fieldErrors.last_name}</span>
                )}
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="staff-email">Email Address</label>
              <input
                id="staff-email"
                type="email"
                maxLength={255}
                value={form.email}
                onChange={handleFieldChange('email')}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.email)}
              />
              {fieldErrors.email && (
                <span className="field-error">{fieldErrors.email}</span>
              )}
            </div>

            <div className="modal-form-grid">
              <div className="form-group">
                <label htmlFor="staff-phone">Phone Number</label>
                <input
                  id="staff-phone"
                  type="tel"
                  maxLength={20}
                  value={form.phone}
                  onChange={handleFieldChange('phone')}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.phone)}
                />
                {fieldErrors.phone && (
                  <span className="field-error">{fieldErrors.phone}</span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="staff-role">Staff Role</label>
                <select
                  id="staff-role"
                  value={form.role}
                  onChange={handleFieldChange('role')}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.role)}
                >
                  <option value="collector">Collector</option>
                  <option value="manager">Manager</option>
                </select>
                {fieldErrors.role && (
                  <span className="field-error">{fieldErrors.role}</span>
                )}
              </div>
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                {submitting ? 'Creating Account...' : 'Create Staff & Send Setup Link'}
              </button>
            </div>
          </form>
        </section>

        <section className="panel-card">
          <div className="card-header">
            <div>
              <h2>Collector &amp; Manager Directory</h2>
              <p className="subtitle">
                {filteredStaff.length} of {staff.length} staff account
                {staff.length === 1 ? '' : 's'}
              </p>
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

          <div className="manager-filters-row" style={{ marginBottom: '14px' }}>
            <input
              type="search"
              aria-label="Search staff"
              placeholder="Search name, email, phone..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <select
              aria-label="Filter by staff role"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
            >
              <option value="all">All Roles</option>
              <option value="collector">Collector</option>
              <option value="manager">Manager</option>
            </select>
            <select
              aria-label="Filter by staff status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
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

          {loading ? (
            <div className="loading-panel">
              <span className="spinner" aria-hidden="true" />
              <span>Loading staff directory...</span>
            </div>
          ) : filteredStaff.length === 0 ? (
            <div className="empty-state">
              <p>No staff accounts match your filters.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Verified</th>
                    <th>Created</th>
                    <th>Setup Link</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStaff.map((member) => (
                    <tr key={member.user_id}>
                      <td>
                        {member.first_name} {member.last_name}
                      </td>
                      <td>{member.email}</td>
                      <td>{member.phone}</td>
                      <td>
                        <span className="status-pill status-assigned">
                          {member.user_type}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`status-pill ${
                            member.status === 'active'
                              ? 'status-completed'
                              : 'status-rejected'
                          }`}
                        >
                          {member.status}
                        </span>
                      </td>
                      <td>{member.is_verified ? 'Yes' : 'No'}</td>
                      <td>{formatDate(member.created_at)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={
                            resendingId === member.user_id || member.status !== 'active'
                          }
                          onClick={() => handleResendInvite(member)}
                        >
                          {resendingId === member.user_id
                            ? 'Sending...'
                            : 'Resend Setup'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
