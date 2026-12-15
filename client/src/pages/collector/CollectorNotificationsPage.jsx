import { useEffect, useMemo, useState } from 'react';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/customer.api';
import { useCollector } from '../../components/collector/collectorContextValue';
import { CollectorLayout } from '../../components/layout/CollectorLayout';

const PER_PAGE = 15;

function inferNotificationCategory(item) {
  const title = String(item?.title || '').toLowerCase();
  const msg = String(item?.message || '').toLowerCase();
  const type = String(item?.type || '').toLowerCase();
  const text = `${title} ${msg} ${type}`;

  if (text.includes('cancel') || text.includes('reject')) return 'pickup_cancelled';
  if (text.includes('complet') || text.includes('deliver')) return 'delivery_completed';
  if (text.includes('report')) return 'report_ready';
  if (text.includes('assign') || text.includes('route') || text.includes('new pickup')) {
    return 'new_assignment';
  }
  if (type === 'pickup_request') return 'pickup_updated';
  return 'admin_message';
}

function getDateBucket(createdAt) {
  if (!createdAt) return 'older';
  const dt = new Date(createdAt);
  if (Number.isNaN(dt.getTime())) return 'older';

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startYesterday = new Date(startToday);
  startYesterday.setDate(startYesterday.getDate() - 1);

  if (dt >= startToday) return 'today';
  if (dt >= startYesterday) return 'yesterday';
  return 'older';
}

export function CollectorNotificationsPage() {
  const { t, formatDate } = useCollector();

  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);
  const [typeFilter, setTypeFilter] = useState('all');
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

  const broadcastUnreadCount = (count) => {
    window.dispatchEvent(
      new CustomEvent('electrofine:notifications-updated', {
        detail: { unreadCount: count },
      })
    );
  };

  useEffect(() => {
    let cancelled = false;

    fetchNotifications({ page, perPage: PER_PAGE })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          const list = Array.isArray(res.data?.notifications) ? res.data.notifications : [];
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
          setError(res.data?.message || t('dashboard.errorLoad'));
        }
      })
      .catch(() => {
        if (!cancelled) setError(t('dashboard.networkError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, refreshTick, t]);

  const handleMarkOneRead = async (id) => {
    if (markingId !== null || markingAll) return;
    setActionError('');
    setMarkingId(id);
    try {
      if (!getCsrfToken()) await fetchCsrfToken();
      const res = await markNotificationRead(id);
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? { ...item, is_read: 1 } : item))
        );
        setUnreadCount((prev) => {
          const next = Math.max(0, prev - 1);
          broadcastUnreadCount(next);
          return next;
        });
      } else {
        setActionError(res.data?.message || t('dashboard.errorLoad'));
      }
    } catch {
      setActionError(t('dashboard.networkError'));
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || markingId !== null || unreadCount === 0) return;
    setActionError('');
    setMarkingAll(true);
    try {
      if (!getCsrfToken()) await fetchCsrfToken();
      const res = await markAllNotificationsRead();
      if (res.ok) {
        setNotifications((prev) => prev.map((item) => ({ ...item, is_read: 1 })));
        setUnreadCount(0);
        broadcastUnreadCount(0);
      } else {
        setActionError(res.data?.message || t('dashboard.errorLoad'));
      }
    } catch {
      setActionError(t('dashboard.networkError'));
    } finally {
      setMarkingAll(false);
    }
  };

  const filteredList = useMemo(() => {
    if (typeFilter === 'all') return notifications;
    return notifications.filter((n) => inferNotificationCategory(n) === typeFilter);
  }, [notifications, typeFilter]);

  const grouped = useMemo(() => {
    const groups = { today: [], yesterday: [], older: [] };
    filteredList.forEach((n) => {
      groups[getDateBucket(n.created_at)].push(n);
    });
    return groups;
  }, [filteredList]);

  const typeFilters = [
    { key: 'all', label: t('notifications.typeAll') },
    { key: 'new_assignment', label: t('notifications.typeNewAssignment') },
    { key: 'pickup_updated', label: t('notifications.typePickupUpdated') },
    { key: 'delivery_completed', label: t('notifications.typeDeliveryCompleted') },
    { key: 'pickup_cancelled', label: t('notifications.typePickupCancelled') },
    { key: 'admin_message', label: t('notifications.typeAdminMessage') },
    { key: 'report_ready', label: t('notifications.typeReportReady') },
  ];

  const categoryLabels = {
    new_assignment: t('notifications.typeNewAssignment'),
    pickup_cancelled: t('notifications.typePickupCancelled'),
    pickup_updated: t('notifications.typePickupUpdated'),
    delivery_completed: t('notifications.typeDeliveryCompleted'),
    admin_message: t('notifications.typeAdminMessage'),
    report_ready: t('notifications.typeReportReady'),
  };

  return (
    <CollectorLayout
      title={t('notifications.title')}
      subtitle={t('notifications.subtitle')}
      unreadCountOverride={unreadCount}
    >
      <section className="col-card col-filter-panel">
        <div className="portal-toolbar" style={{ marginBottom: 0 }}>
          <div className="notification-summary">
            {t('notifications.totalSummary', {
              total: pagination.total,
              unread: unreadCount,
            })}
          </div>
          <div className="action-row" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary col-touch-btn"
              onClick={() => {
                setLoading(true);
                setRefreshTick((v) => v + 1);
              }}
              disabled={loading}
            >
              {loading ? t('dashboard.refreshing') : t('dashboard.refresh')}
            </button>
            <button
              type="button"
              className="btn col-touch-btn"
              onClick={handleMarkAllRead}
              disabled={loading || markingAll || unreadCount === 0}
            >
              {markingAll ? t('notifications.markingAll') : t('notifications.markAllRead')}
            </button>
          </div>
        </div>

        <div className="col-chip-row" role="tablist" aria-label={t('notifications.title')}>
          {typeFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={typeFilter === f.key}
              className={`col-filter-chip${typeFilter === f.key ? ' active' : ''}`}
              onClick={() => setTypeFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="col-banner col-banner-err" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm col-touch-btn"
            onClick={() => {
              setLoading(true);
              setRefreshTick((v) => v + 1);
            }}
          >
            {t('dashboard.retry')}
          </button>
        </div>
      )}

      {actionError && (
        <div className="col-banner col-banner-err" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      <section className="col-card">
        {loading ? (
          <div className="col-skeleton-grid" aria-busy="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="col-skeleton-box" />
            ))}
          </div>
        ) : filteredList.length === 0 ? (
          <div className="empty-state">
            <p>{t('notifications.empty')}</p>
          </div>
        ) : (
          <>
            {[
              { key: 'today', label: t('notifications.catToday'), items: grouped.today },
              { key: 'yesterday', label: t('notifications.catYesterday'), items: grouped.yesterday },
              { key: 'older', label: t('notifications.catOlder'), items: grouped.older },
            ]
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <div key={group.key} className="col-notif-group">
                  <h2 className="col-notif-group-title">{group.label}</h2>
                  <ul className="notification-list">
                    {group.items.map((item) => {
                      const isRead = Boolean(Number(item.is_read));
                      const cat = inferNotificationCategory(item);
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
                                  aria-label={t('notifications.unread')}
                                />
                              )}
                              <h3>{item.title}</h3>
                              <span className="badge badge-ok">{categoryLabels[cat]}</span>
                              <span
                                className={`status-pill ${
                                  isRead ? 'status-completed' : 'status-pending'
                                }`}
                              >
                                {isRead ? t('notifications.read') : t('notifications.unread')}
                              </span>
                            </div>
                            <p className="notification-message">{item.message}</p>
                            <span className="notification-date">
                              {formatDate(item.created_at)}
                            </span>
                          </div>

                          {!isRead && (
                            <div className="notification-actions">
                              <button
                                type="button"
                                className="btn btn-secondary col-touch-btn"
                                onClick={() => handleMarkOneRead(item.id)}
                                disabled={markingId === item.id || markingAll}
                              >
                                {markingId === item.id
                                  ? t('notifications.marking')
                                  : t('notifications.markRead')}
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

            {pagination.total_pages > 1 && (
              <nav className="pagination-bar" aria-label={t('notifications.title')}>
                <button
                  type="button"
                  className="btn btn-secondary col-touch-btn"
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                  disabled={page <= 1 || loading}
                >
                  {t('pickups.prevPage')}
                </button>
                <span className="pagination-info">
                  {t('pickups.pageOf', { page: pagination.page, total: pagination.total_pages })}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary col-touch-btn"
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.min(pagination.total_pages, p + 1));
                  }}
                  disabled={page >= pagination.total_pages || loading}
                >
                  {t('pickups.nextPage')}
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </CollectorLayout>
  );
}
