import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { useAuth } from '../../hooks/useAuth';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/customer.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';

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

function broadcastUnreadCount(count) {
  window.dispatchEvent(
    new CustomEvent('electrofine:notifications-updated', {
      detail: { unreadCount: count },
    })
  );
}

export function NotificationsPage({ LayoutComponent = CustomerLayout }) {
  const Layout = LayoutComponent;
  const { user } = useAuth();
  const userRole = String(user?.user_type || '').toLowerCase();
  const inquiryBasePath =
    userRole === 'manager' || userRole === 'admin' || userRole === 'superadmin'
      ? `/${userRole}/inquiries`
      : null;
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    per_page: PER_PAGE,
    total_pages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [markingId, setMarkingId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchNotifications({ page, perPage: PER_PAGE })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          const list = Array.isArray(res.data?.notifications)
            ? res.data.notifications
            : [];
          const nextUnread = Number(res.data?.unread_count ?? 0);
          setNotifications(list);
          setUnreadCount(nextUnread);
          setPagination(
            res.data?.pagination || {
              total: list.length,
              page,
              per_page: PER_PAGE,
              total_pages: 1,
            }
          );
          setError('');
          broadcastUnreadCount(nextUnread);
        } else {
          setError(res.data?.message || 'Unable to load notifications.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading notifications.');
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
  }, [page, refreshTick]);

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setActionError('');
    setRefreshTick((prev) => prev + 1);
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > pagination.total_pages || nextPage === page) {
      return;
    }
    setLoading(true);
    setError('');
    setActionError('');
    setPage(nextPage);
  };

  const handleMarkOneRead = async (id) => {
    if (markingId !== null || markingAll) return;
    setActionError('');
    setMarkingId(id);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await markNotificationRead(id);
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, is_read: 1 } : item
          )
        );
        setUnreadCount((prev) => {
          const next = Math.max(0, prev - 1);
          broadcastUnreadCount(next);
          return next;
        });
      } else {
        setActionError(
          res.data?.message || 'Unable to mark notification as read.'
        );
      }
    } catch {
      setActionError('Network error while updating notification.');
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || markingId !== null || unreadCount === 0) return;
    setActionError('');
    setMarkingAll(true);

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await markAllNotificationsRead();
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((item) => ({ ...item, is_read: 1 }))
        );
        setUnreadCount(0);
        broadcastUnreadCount(0);
      } else {
        setActionError(
          res.data?.message || 'Unable to mark all notifications as read.'
        );
      }
    } catch {
      setActionError('Network error while marking all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <Layout
      title="Notifications"
      subtitle="Updates on your e-waste pickup requests and account activity"
      unreadCountOverride={unreadCount}
    >
      <section className="portal-toolbar">
        <div className="notification-summary">
          <strong>{pagination.total}</strong> total notification
          {pagination.total === 1 ? '' : 's'} &middot;{' '}
          <strong>{unreadCount}</strong> unread
        </div>
        <div className="action-row">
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
            onClick={handleMarkAllRead}
            disabled={loading || markingAll || unreadCount === 0}
          >
            {markingAll ? 'Marking All...' : 'Mark All as Read'}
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

      <section className="panel-card">
        {loading ? (
          <div className="loading-panel">
            <span className="spinner" aria-hidden="true" />
            <span>Loading notifications...</span>
          </div>
        ) : notifications.length === 0 ? (
          <div className="empty-state">
            <p>You have no notifications yet.</p>
          </div>
        ) : (
          <>
            <ul className="notification-list">
              {notifications.map((item) => {
                const isRead = Boolean(Number(item.is_read));
                return (
                  <li
                    key={item.id}
                    className={`notification-item${isRead ? '' : ' unread'}`}
                  >
                    <div className="notification-content">
                      <div className="notification-title-row">
                        {!isRead && (
                          <span
                            className="unread-dot"
                            aria-label="Unread notification"
                          />
                        )}
                        <h3>{item.title}</h3>
                        <span
                          className={`status-pill ${
                            isRead ? 'status-completed' : 'status-pending'
                          }`}
                        >
                          {isRead ? 'Read' : 'Unread'}
                        </span>
                      </div>
                      <p className="notification-message">{item.message}</p>
                      <span className="notification-date">
                        {formatDate(item.created_at)}
                      </span>
                    </div>

                    <div className="notification-actions">
                      {inquiryBasePath && item.related_type === 'public_inquiry' && (
                        <Link
                          to={`${inquiryBasePath}${item.related_id ? `?inquiryId=${item.related_id}` : ''}`}
                          className="btn btn-sm"
                        >
                          View Inquiry
                        </Link>
                      )}
                      {!isRead && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleMarkOneRead(item.id)}
                          disabled={markingId === item.id || markingAll}
                        >
                          {markingId === item.id
                            ? 'Updating...'
                            : 'Mark as Read'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {pagination.total_pages > 1 && (
              <nav
                className="pagination-bar"
                aria-label="Notifications pagination"
              >
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1 || loading}
                >
                  Previous
                </button>
                <span className="pagination-info">
                  Page {pagination.page} of {pagination.total_pages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page >= pagination.total_pages || loading}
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
