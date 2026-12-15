import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNotificationsSummary } from '../../api/customer.api';
import { AnimatedCounter, ProgressRing } from '../../components/collector/CollectorCharts';
import { CollectorCompletionModal } from '../../components/collector/CollectorCompletionModal';
import { useCollector } from '../../components/collector/collectorContextValue';
import { CollectorIcon } from '../../components/collector/CollectorIcons';
import {
  buildGoogleMapsDirectionsUrl,
  computeCollectorMetrics,
  computePriorityForPickup,
  ELECTROFINE_CENTER,
  resolveWorkflowStage,
} from '../../components/collector/collectorMetrics';
import { CollectorWorkflowTimeline } from '../../components/collector/CollectorWorkflowTimeline';
import { CollectorLayout } from '../../components/layout/CollectorLayout';

export function CollectorDashboardPage() {
  const {
    t,
    formatDate,
    dashboardStats,
    recentPickups,
    pickups,
    loadingData,
    dataError,
    refreshData,
    fieldRecords,
    performPickupAction,
    setEmergencyOpen,
  } = useCollector();

  const [unreadCount, setUnreadCount] = useState(0);
  const [completingPickup, setCompletingPickup] = useState(null);
  const [actionBanner, setActionBanner] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchNotificationsSummary()
      .then((res) => {
        if (!cancelled && res.ok && res.data?.status === 'success') {
          setUnreadCount(Number(res.data.unread_count || 0));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const metrics = useMemo(
    () => computeCollectorMetrics(pickups, fieldRecords, dashboardStats),
    [pickups, fieldRecords, dashboardStats]
  );

  const previewList = useMemo(() => {
    const source = pickups.length > 0 ? pickups : recentPickups;
    const active = source.filter(
      (p) => !['completed', 'cancelled', 'rejected'].includes(String(p.status || '').toLowerCase())
    );
    const done = source.filter(
      (p) => ['completed', 'cancelled', 'rejected'].includes(String(p.status || '').toLowerCase())
    );
    return [...active, ...done].slice(0, 5);
  }, [pickups, recentPickups]);

  const handleQuickStep = async (pickup, actionType) => {
    if (busyId !== null) return;
    setBusyId(pickup.request_id);
    setActionBanner('');
    setActionErr('');
    try {
      const res = await performPickupAction(pickup, actionType);
      if (res.ok) {
        if (res.offline) {
          setActionBanner(t('pickups.offlineSavedNotice', { id: pickup.request_id }));
        } else if (actionType === 'accept') {
          setActionBanner(t('pickups.acceptedNotice', { id: pickup.request_id }));
        } else if (actionType === 'start_travel') {
          setActionBanner(t('pickups.inTransitNotice', { id: pickup.request_id }));
        }
      } else if (!res.duplicate) {
        setActionErr(res.message || t('dashboard.errorLoad'));
      }
    } finally {
      setBusyId(null);
    }
  };

  const kpiCards = [
    {
      key: 'todayAssigned',
      label: t('dashboard.todayAssigned'),
      value: metrics.todayAssigned,
      icon: 'truck',
      tone: 'tone-blue',
      progress: metrics.totalPickups > 0 ? Math.round((metrics.todayAssigned / metrics.totalPickups) * 100) : 0,
    },
    {
      key: 'completedToday',
      label: t('dashboard.completedToday'),
      value: metrics.completedToday,
      icon: 'check',
      tone: 'tone-green',
      progress: metrics.todayAssigned > 0 ? Math.round((metrics.completedToday / metrics.todayAssigned) * 100) : metrics.completedToday > 0 ? 100 : 0,
    },
    {
      key: 'pendingPickups',
      label: t('dashboard.pendingPickups'),
      value: metrics.pendingPickups,
      icon: 'clock',
      tone: 'tone-amber',
      progress: metrics.totalPickups > 0 ? Math.round((metrics.pendingPickups / metrics.totalPickups) * 100) : 0,
    },
    {
      key: 'cancelledPickups',
      label: t('dashboard.cancelledPickups'),
      value: metrics.cancelledPickups,
      icon: 'cancel',
      tone: 'tone-red',
      progress: metrics.totalPickups > 0 ? Math.round((metrics.cancelledPickups / metrics.totalPickups) * 100) : 0,
    },
    {
      key: 'tripsCompleted',
      label: t('dashboard.tripsCompleted'),
      value: metrics.tripsCompleted,
      icon: 'award',
      tone: 'tone-green',
      progress: metrics.completionRate,
    },
    {
      key: 'weightCollected',
      label: t('dashboard.weightCollected'),
      value: metrics.weightCollectedKg,
      decimals: 1,
      suffix: ` ${t('dashboard.kgUnit')}`,
      icon: 'weight',
      tone: 'tone-teal',
      progress: Math.min(100, Math.round((metrics.weightCollectedKg / 100) * 100)),
    },
    {
      key: 'completionRate',
      label: t('dashboard.completionRate'),
      value: metrics.completionRate,
      suffix: '%',
      icon: 'chart',
      tone: 'tone-green',
      ring: true,
      progress: metrics.completionRate,
    },
    {
      key: 'distanceTravelled',
      label: t('dashboard.distanceTravelled'),
      value: metrics.distanceTravelledKm,
      decimals: 1,
      suffix: ` ${t('dashboard.kmUnit')}`,
      icon: 'route',
      tone: 'tone-blue',
      progress: Math.min(100, Math.round((metrics.distanceTravelledKm / 80) * 100)),
    },
  ];

  return (
    <CollectorLayout showGreeting unreadCountOverride={unreadCount}>
      <div className="portal-toolbar">
        <div className="action-row" style={{ flexWrap: 'wrap' }}>
          <Link to="/collector/pickups" className="btn col-touch-btn">
            {t('dashboard.actionPickups')}
          </Link>
          <Link to="/collector/route" className="btn btn-secondary col-touch-btn">
            {t('dashboard.actionRoute')}
          </Link>
        </div>
        <button
          type="button"
          className="btn btn-secondary col-touch-btn"
          onClick={() => refreshData()}
          disabled={loadingData}
        >
          {loadingData ? t('dashboard.refreshing') : t('dashboard.refresh')}
        </button>
      </div>

      {dataError && (
        <div className="col-banner col-banner-err" role="alert">
          <span>{dataError}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm col-touch-btn"
            onClick={() => refreshData()}
          >
            {t('dashboard.retry')}
          </button>
        </div>
      )}

      {actionErr && (
        <div className="col-banner col-banner-err" role="alert">
          <span>{actionErr}</span>
        </div>
      )}

      {actionBanner && (
        <div className="col-banner col-banner-ok" role="status">
          <span>{actionBanner}</span>
        </div>
      )}

      {loadingData && pickups.length === 0 ? (
        <section className="col-skeleton-grid" aria-busy="true" aria-label={t('dashboard.loading')}>
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="col-skeleton-box" />
          ))}
        </section>
      ) : (
        <>
          {/* 8 KPI Summary Cards */}
          <section className="col-kpi-grid" aria-label={t('dashboard.title')}>
            {kpiCards.map((card) => (
              <article key={card.key} className={`col-kpi-card ${card.tone}`}>
                <div className="col-kpi-top">
                  <span className="col-kpi-label">{card.label}</span>
                  <span className="col-kpi-icon">
                    <CollectorIcon name={card.icon} size={20} />
                  </span>
                </div>
                <div className="col-kpi-value-row">
                  <strong className="col-kpi-value">
                    <AnimatedCounter
                      value={card.value}
                      decimals={card.decimals || 0}
                      suffix={card.suffix || ''}
                    />
                  </strong>
                  {card.ring && <ProgressRing percent={card.progress} />}
                </div>
                {!card.ring && (
                  <div className="col-progress-track" aria-hidden="true">
                    <div
                      className="col-progress-fill"
                      style={{ width: `${Math.max(4, Math.min(100, card.progress))}%` }}
                    />
                  </div>
                )}
              </article>
            ))}
          </section>

          {/* Large Touch-Friendly Quick Actions */}
          <section className="col-card" aria-label={t('dashboard.quickActions')}>
            <div className="col-card-head">
              <h2>{t('dashboard.quickActions')}</h2>
              <span className="badge badge-ok">
                {t('dashboard.completedOfTotal', {
                  completed: metrics.tripsCompleted,
                  total: metrics.totalPickups,
                })}
              </span>
            </div>

            <div className="col-quick-grid">
              <Link to="/collector/pickups" className="col-quick-card">
                <span className="col-quick-icon">
                  <CollectorIcon name="truck" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionPickups')}</strong>
                  <span>{t('dashboard.actionPickupsSub')}</span>
                </span>
              </Link>

              <Link to="/collector/route" className="col-quick-card">
                <span className="col-quick-icon">
                  <CollectorIcon name="route" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionRoute')}</strong>
                  <span>{t('dashboard.actionRouteSub')}</span>
                </span>
              </Link>

              <Link to="/collector/reports" className="col-quick-card">
                <span className="col-quick-icon">
                  <CollectorIcon name="chart" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionReports')}</strong>
                  <span>{t('dashboard.actionReportsSub')}</span>
                </span>
              </Link>

              <Link to="/collector/notifications" className="col-quick-card">
                <span className="col-quick-icon">
                  <CollectorIcon name="bell" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionNotifications')}</strong>
                  <span>{t('dashboard.actionNotificationsSub', { count: unreadCount })}</span>
                </span>
              </Link>

              <a href={`tel:${ELECTROFINE_CENTER.supportPhonePrimary}`} className="col-quick-card">
                <span className="col-quick-icon">
                  <CollectorIcon name="phone" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionCallSupport')}</strong>
                  <span>{t('dashboard.actionCallSupportSub')}</span>
                </span>
              </a>

              <button
                type="button"
                className="col-quick-card emergency"
                onClick={() => setEmergencyOpen(true)}
              >
                <span className="col-quick-icon">
                  <CollectorIcon name="alert" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionEmergency')}</strong>
                  <span>{t('dashboard.actionEmergencySub')}</span>
                </span>
              </button>

              <Link to="/collector/profile" className="col-quick-card">
                <span className="col-quick-icon">
                  <CollectorIcon name="user" size={22} />
                </span>
                <span className="col-quick-text">
                  <strong>{t('dashboard.actionProfile')}</strong>
                  <span>{t('dashboard.actionProfileSub')}</span>
                </span>
              </Link>
            </div>
          </section>

          {/* Recent / Priority Assigned Pickups */}
          <section className="col-card">
            <div className="col-card-head">
              <h2>{t('dashboard.recentPickups')}</h2>
              <Link to="/collector/pickups" className="text-link">
                {t('dashboard.manageAll')}
              </Link>
            </div>

            {previewList.length === 0 ? (
              <div className="empty-state">
                <p>{t('dashboard.noPickups')}</p>
              </div>
            ) : (
              <div className="col-pickup-list">
                {previewList.map((item) => {
                  const rec = fieldRecords[String(item.request_id)];
                  const stage = resolveWorkflowStage(item, rec);
                  const priority = computePriorityForPickup(item);
                  const backendStatus = String(item.status || 'assigned').toLowerCase();
                  const isClosed = ['completed', 'cancelled', 'rejected'].includes(backendStatus);

                  return (
                    <article key={item.request_id} className={`col-pickup-card priority-${priority}`}>
                      <div className="col-pickup-top">
                        <div className="col-pickup-title-group">
                          <span className="col-pickup-id">
                            {t('pickups.pickupId', { id: item.request_id })}
                          </span>
                          <h3 className="col-pickup-customer">{item.name}</h3>
                        </div>
                        <div className="col-badge-row">
                          <span className={`col-priority-badge ${priority}`}>
                            {t(
                              `pickups.priority${priority[0].toUpperCase()}${priority.slice(1)}`
                            )}
                          </span>
                          <span className={`status-pill status-${backendStatus}`}>
                            {t(`workflow.${backendStatus}`)}
                          </span>
                        </div>
                      </div>

                      <div className="col-pickup-meta-grid">
                        <div className="col-meta-item">
                          <span className="col-meta-label">{t('pickups.wasteCategory')}</span>
                          <span className="col-meta-val">{item.waste_type || 'ÔÇö'}</span>
                        </div>
                        <div className="col-meta-item">
                          <span className="col-meta-label">{t('pickups.estWeight')}</span>
                          <span className="col-meta-val">
                            {Number(item.quantity || 0).toFixed(2)} {t('dashboard.kgUnit')}
                          </span>
                        </div>
                        <div className="col-meta-item">
                          <span className="col-meta-label">{t('pickups.pickupTime')}</span>
                          <span className="col-meta-val">
                            {formatDate(item.scheduled_date || item.created_at)}
                          </span>
                        </div>
                        <div className="col-meta-item">
                          <span className="col-meta-label">{t('pickups.address')}</span>
                          <span className="col-meta-val">{item.address}</span>
                        </div>
                      </div>

                      <CollectorWorkflowTimeline currentStage={stage} compact />

                      <div className="col-pickup-actions">
                        <Link
                          to={`/collector/pickups/${item.request_id}`}
                          className="btn btn-secondary col-touch-btn"
                        >
                          {t('pickups.viewDetails')}
                        </Link>
                        <a
                          href={buildGoogleMapsDirectionsUrl(item.address, rec?.gps)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary col-touch-btn"
                        >
                          {t('pickups.navigate')}
                        </a>
                        {!isClosed && stage === 'assigned' && (
                          <button
                            type="button"
                            className="btn col-touch-btn"
                            disabled={busyId === item.request_id}
                            onClick={() => handleQuickStep(item, 'accept')}
                          >
                            {t('pickups.acceptPickup')}
                          </button>
                        )}
                        {!isClosed && stage === 'accepted' && (
                          <button
                            type="button"
                            className="btn col-touch-btn"
                            disabled={busyId === item.request_id}
                            onClick={() => handleQuickStep(item, 'start_travel')}
                          >
                            {busyId === item.request_id
                              ? t('pickups.updating')
                              : t('pickups.startTravel')}
                          </button>
                        )}
                        {!isClosed && backendStatus === 'in_transit' && (
                          <button
                            type="button"
                            className="btn col-touch-btn"
                            onClick={() => setCompletingPickup(item)}
                          >
                            {t('pickups.completePickup')}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {completingPickup && (
        <CollectorCompletionModal
          pickup={completingPickup}
          onClose={() => setCompletingPickup(null)}
          onCompleted={(res) => {
            setActionBanner(
              res.offline
                ? t('pickups.offlineSavedNotice', { id: completingPickup.request_id })
                : t('pickups.completedNotice', { id: completingPickup.request_id })
            );
          }}
        />
      )}
    </CollectorLayout>
  );
}
