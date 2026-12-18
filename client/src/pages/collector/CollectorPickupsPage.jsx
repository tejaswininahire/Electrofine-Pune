import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CollectorCompletionModal } from '../../components/collector/CollectorCompletionModal';
import { useCollector } from '../../components/collector/collectorContextValue';
import { CollectorIcon } from '../../components/collector/CollectorIcons';
import {
  buildGoogleMapsDirectionsUrl,
  computePriorityForPickup,
  extractAreaFromAddress,
  filterPickupsByPeriod,
  resolvePickupProofRecord,
  resolveWorkflowStage,
} from '../../components/collector/collectorMetrics';
import { CollectorWorkflowTimeline } from '../../components/collector/CollectorWorkflowTimeline';
import { CollectorLayout } from '../../components/layout/CollectorLayout';



const PER_PAGE = 8;

export function CollectorPickupsPage() {
  const {
    t,
    formatDate,
    pickups,
    loadingData,
    dataError,
    refreshData,
    fieldRecords,
    performPickupAction,
  } = useCollector();

  const [tabFilter, setTabFilter] = useState('all'); // all | pending | assigned | completed | today | weekly | monthly
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('all');
  const [wasteFilter, setWasteFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState({});
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState(null);
  const [actionBanner, setActionBanner] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [completingPickup, setCompletingPickup] = useState(null);

  const areaOptions = useMemo(() => {
    const set = new Set();
    pickups.forEach((p) => set.add(extractAreaFromAddress(p.address)));
    return Array.from(set).sort();
  }, [pickups]);

  const wasteOptions = useMemo(() => {
    const set = new Set();
    pickups.forEach((p) => {
      if (p.waste_type) set.add(String(p.waste_type).trim());
    });
    return Array.from(set).sort();
  }, [pickups]);

  const filteredPickups = useMemo(() => {
    let base = pickups;
    if (tabFilter === 'today' || tabFilter === 'weekly' || tabFilter === 'monthly') {
      base = filterPickupsByPeriod(base, tabFilter);
    }

    const query = searchTerm.trim().toLowerCase();

    return base.filter((p) => {
      const status = String(p.status || 'assigned').toLowerCase();
      const area = extractAreaFromAddress(p.address);
      const priority = computePriorityForPickup(p);
      const waste = String(p.waste_type || '').trim();

      if (tabFilter === 'pending') {
        if (!['pending', 'assigned', 'accepted', 'scheduled', 'in_transit'].includes(status)) {
          return false;
        }
      } else if (tabFilter === 'assigned') {
        if (!['assigned', 'accepted', 'scheduled'].includes(status)) return false;
      } else if (tabFilter === 'completed') {
        if (status !== 'completed') return false;
      }

      if (priorityFilter !== 'all' && priority !== priorityFilter) return false;
      if (areaFilter !== 'all' && area !== areaFilter) return false;
      if (wasteFilter !== 'all' && waste !== wasteFilter) return false;

      if (query) {
        const haystack = [
          String(p.request_id),
          `#${p.request_id}`,
          p.name,
          p.phone,
          p.address,
          p.waste_type,
          p.status,
          area,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [pickups, tabFilter, searchTerm, priorityFilter, areaFilter, wasteFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPickups.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pagedPickups = useMemo(() => {
    const start = (safePage - 1) * PER_PAGE;
    return filteredPickups.slice(start, start + PER_PAGE);
  }, [filteredPickups, safePage]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAction = async (pickup, actionType) => {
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

  const tabOptions = [
    { key: 'all', label: t('pickups.filterAll') },
    { key: 'pending', label: t('pickups.filterPending') },
    { key: 'assigned', label: t('pickups.filterAssigned') },
    { key: 'completed', label: t('pickups.filterCompleted') },
    { key: 'today', label: t('pickups.filterToday') },
    { key: 'weekly', label: t('pickups.filterWeekly') },
    { key: 'monthly', label: t('pickups.filterMonthly') },
  ];

  return (
    <CollectorLayout title={t('pickups.title')} subtitle={t('pickups.subtitle')}>
      {/* Search & Filters */}
      <section className="col-card col-filter-panel" aria-label={t('pickups.searchAria')}>
        <div className="col-search-row">
          <div className="col-search-input-wrap">
            <span className="col-search-icon">
              <CollectorIcon name="search" size={18} />
            </span>
            <input
              type="search"
              className="col-search-input"
              aria-label={t('pickups.searchAria')}
              placeholder={t('pickups.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {(searchTerm ||
            tabFilter !== 'all' ||
            priorityFilter !== 'all' ||
            areaFilter !== 'all' ||
            wasteFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-secondary col-touch-btn"
              onClick={() => {
                setSearchTerm('');
                setTabFilter('all');
                setPriorityFilter('all');
                setAreaFilter('all');
                setWasteFilter('all');
                setPage(1);
              }}
            >
              {t('pickups.clear')}
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary col-touch-btn"
            onClick={() => refreshData()}
            disabled={loadingData}
          >
            {loadingData ? t('dashboard.refreshing') : t('dashboard.refresh')}
          </button>
        </div>

        <div className="col-chip-row" role="tablist" aria-label={t('pickups.title')}>
          {tabOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={tabFilter === opt.key}
              className={`col-filter-chip${tabFilter === opt.key ? ' active' : ''}`}
              onClick={() => {
                setTabFilter(opt.key);
                setPage(1);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="col-select-row">
          <select
            className="col-select"
            aria-label={t('pickups.priority')}
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t('pickups.priorityAll')}</option>
            <option value="high">{t('pickups.priorityHigh')}</option>
            <option value="medium">{t('pickups.priorityMedium')}</option>
            <option value="normal">{t('pickups.priorityNormal')}</option>
          </select>

          <select
            className="col-select"
            aria-label={t('pickups.area')}
            value={areaFilter}
            onChange={(e) => {
              setAreaFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t('pickups.areaAll')}</option>
            {areaOptions.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>

          <select
            className="col-select"
            aria-label={t('pickups.wasteCategory')}
            value={wasteFilter}
            onChange={(e) => {
              setWasteFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t('pickups.wasteAll')}</option>
            {wasteOptions.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>

        <div className="col-meta-label" aria-live="polite">
          {t('pickups.showingCount', {
            shown: filteredPickups.length,
            total: pickups.length,
          })}
        </div>
      </section>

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
        <section className="col-skeleton-grid" aria-busy="true">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="col-skeleton-box" />
          ))}
        </section>
      ) : pagedPickups.length === 0 ? (
        <section className="col-card">
          <div className="empty-state">
            <p>{pickups.length === 0 ? t('pickups.noAssigned') : t('pickups.noMatch')}</p>
          </div>
        </section>
      ) : (
        <>
          <div className="col-pickup-list">
            {pagedPickups.map((item) => {
              const rec = resolvePickupProofRecord(item, fieldRecords[String(item.request_id)]);
              const stage = resolveWorkflowStage(item, rec);
              const priority = computePriorityForPickup(item);
              const area = extractAreaFromAddress(item.address);
              const backendStatus = String(item.status || 'assigned').toLowerCase();
              const isClosed = ['completed', 'cancelled', 'rejected'].includes(backendStatus);
              const isExpanded = Boolean(expandedIds[item.request_id]);
              const cleanPhone = String(item.phone || '').replace(/[^\d+]/g, '');

              return (
                <article key={item.request_id} className={`col-pickup-card priority-${priority}`}>
                  <div className="col-pickup-top">
                    <div className="col-pickup-title-group">
                      <span className="col-pickup-id">
                        {t('pickups.pickupId', { id: item.request_id })} · {area}
                      </span>
                      <h2 className="col-pickup-customer">{item.name}</h2>
                    </div>

                    <div className="col-badge-row">
                      <span className={`col-priority-badge ${priority}`}>
                        {t(`pickups.priority${priority[0].toUpperCase()}${priority.slice(1)}`)}
                      </span>
                      <span className={`status-pill status-${backendStatus}`}>
                        {t(`workflow.${backendStatus}`)}
                      </span>
                    </div>
                  </div>

                  <div className="col-pickup-meta-grid">
                    <div className="col-meta-item">
                      <span className="col-meta-label">{t('pickups.customerPhone')}</span>
                      <span className="col-meta-val">{item.phone || '—'}</span>
                    </div>
                    <div className="col-meta-item">
                      <span className="col-meta-label">{t('pickups.wasteCategory')}</span>
                      <span className="col-meta-val">{item.waste_type || '—'}</span>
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
                  </div>

                  <div className="col-meta-item" style={{ marginBottom: '10px' }}>
                    <span className="col-meta-label">{t('pickups.address')}</span>
                    <span className="col-meta-val">{item.address}</span>
                  </div>

                  <CollectorWorkflowTimeline currentStage={stage} compact />

                  {/* Smooth Accordion Expansion */}
                  <div
                    className={`col-expand-panel${isExpanded ? ' open' : ''}`}
                    aria-hidden={!isExpanded}
                  >
                    <div className="col-expand-inner">
                      <div className="col-expand-body">
                        <div className="col-pickup-meta-grid">
                          <div className="col-meta-item">
                            <span className="col-meta-label">{t('details.driverName')}</span>
                            <span className="col-meta-val">{item.driver_name || '—'}</span>
                          </div>
                          <div className="col-meta-item">
                            <span className="col-meta-label">{t('details.vehicleNumber')}</span>
                            <span className="col-meta-val">{item.vehicle_number || '—'}</span>
                          </div>
                          <div className="col-meta-item">
                            <span className="col-meta-label">{t('details.createdDate')}</span>
                            <span className="col-meta-val">{formatDate(item.created_at)}</span>
                          </div>
                          <div className="col-meta-item">
                            <span className="col-meta-label">{t('details.completedDate')}</span>
                            <span className="col-meta-val">{formatDate(item.completed_date)}</span>
                          </div>
                        </div>
                        {rec?.collectedWeight && (
                          <div className="col-meta-item">
                            <span className="col-meta-label">{t('pickups.collectedWeight')}</span>
                            <span className="col-meta-val">
                              {Number(rec.collectedWeight).toFixed(2)} {t('dashboard.kgUnit')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="col-pickup-actions">
                    {!isClosed && stage === 'assigned' && (
                      <button
                        type="button"
                        className="btn col-touch-btn"
                        disabled={busyId === item.request_id}
                        onClick={() => handleAction(item, 'accept')}
                      >
                        {t('pickups.acceptPickup')}
                      </button>
                    )}

                    {!isClosed && stage === 'accepted' && (
                      <button
                        type="button"
                        className="btn col-touch-btn"
                        disabled={busyId === item.request_id}
                        onClick={() => handleAction(item, 'start_travel')}
                      >
                        {busyId === item.request_id
                          ? t('pickups.updating')
                          : t('pickups.startTravel')}
                      </button>
                    )}

                    {!isClosed && (
                      <button
                        type="button"
                        className="btn col-touch-btn"
                        onClick={() => setCompletingPickup(item)}
                      >
                        {t('pickups.completePickup')}
                      </button>
                    )}

                    <a
                      href={buildGoogleMapsDirectionsUrl(item.address, rec?.gps)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary col-touch-btn"
                    >
                      {t('pickups.navigate')}
                    </a>

                    {cleanPhone && (
                      <a href={`tel:${cleanPhone}`} className="btn btn-secondary col-touch-btn">
                        {t('pickups.callCustomer')}
                      </a>
                    )}

                    <Link
                      to={`/collector/pickups/${item.request_id}`}
                      className="btn btn-secondary col-touch-btn"
                    >
                      {t('pickups.viewDetails')}
                    </Link>

                    <button
                      type="button"
                      className="btn btn-secondary col-touch-btn"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(item.request_id)}
                    >
                      {isExpanded ? t('pickups.collapse') : t('pickups.expand')}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <nav className="pagination-bar" aria-label={t('pickups.title')}>
              <button
                type="button"
                className="btn btn-secondary col-touch-btn"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('pickups.prevPage')}
              </button>
              <span className="pagination-info">
                {t('pickups.pageOf', { page: safePage, total: totalPages })}
              </span>
              <button
                type="button"
                className="btn btn-secondary col-touch-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                {t('pickups.nextPage')}
              </button>
            </nav>
          )}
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
