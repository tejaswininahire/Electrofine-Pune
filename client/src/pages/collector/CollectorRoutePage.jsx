import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCollector } from '../../components/collector/collectorContextValue';
import {
  buildGoogleMapsDirectionsUrl,
  buildMultiStopRouteUrl,
  computePriorityForPickup,
  ELECTROFINE_CENTER,
  estimateStopMetrics,
  extractAreaFromAddress,
} from '../../components/collector/collectorMetrics';
import { CollectorLayout } from '../../components/layout/CollectorLayout';

export function CollectorRoutePage() {
  const { t, formatDate, pickups, fieldRecords, isOnline } = useCollector();

  const activeStops = useMemo(() => {
    const priorityRank = { high: 0, medium: 1, normal: 2 };
    return pickups
      .filter((p) => {
        const st = String(p.status || '').toLowerCase();
        return !['completed', 'cancelled', 'rejected'].includes(st);
      })
      .map((p) => {
        const rec = fieldRecords[String(p.request_id)];
        const priority = computePriorityForPickup(p);
        const est = estimateStopMetrics(p, rec);
        return { pickup: p, rec, priority, est };
      })
      .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);
  }, [pickups, fieldRecords]);

  const totalDistance = useMemo(
    () =>
      Number(activeStops.reduce((sum, s) => sum + s.est.distanceKm, 0).toFixed(1)),
    [activeStops]
  );

  const totalEta = useMemo(
    () => activeStops.reduce((sum, s) => sum + s.est.etaMins, 0),
    [activeStops]
  );

  const fullRouteUrl = useMemo(
    () => buildMultiStopRouteUrl(activeStops.map((s) => s.pickup)),
    [activeStops]
  );

  return (
    <CollectorLayout title={t('route.title')} subtitle={t('route.subtitle')}>
      <section className="col-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <article className="col-kpi-card tone-blue">
          <span className="col-kpi-label">{t('route.activeStops')}</span>
          <strong className="col-kpi-value">{activeStops.length}</strong>
        </article>
        <article className="col-kpi-card tone-teal">
          <span className="col-kpi-label">{t('route.totalDistance')}</span>
          <strong className="col-kpi-value">
            {totalDistance} {t('dashboard.kmUnit')}
          </strong>
        </article>
        <article className="col-kpi-card tone-green">
          <span className="col-kpi-label">{t('route.totalEta')}</span>
          <strong className="col-kpi-value">
            ~{totalEta} {t('details.minsUnit')}
          </strong>
        </article>
      </section>

      {/* Electrofine Center Destination & Map Preview */}
      <section className="col-card">
        <div className="col-card-head">
          <div>
            <h2>{t('route.centerCardTitle')}</h2>
            <p className="subtitle" style={{ margin: '4px 0 0' }}>
              {t('brand.centerAddress')}
            </p>
          </div>
          <div className="action-row" style={{ flexWrap: 'wrap' }}>
            <a
              href={fullRouteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn col-touch-btn"
            >
              {t('route.openFullRoute')}
            </a>
            <a
              href={buildGoogleMapsDirectionsUrl(ELECTROFINE_CENTER.address, {
                lat: ELECTROFINE_CENTER.lat,
                lng: ELECTROFINE_CENTER.lng,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary col-touch-btn"
            >
              {t('route.navigateToCenter')}
            </a>
          </div>
        </div>

        {isOnline ? (
          <iframe
            title={t('route.centerCardTitle')}
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3784.5150035520455!2d73.82153940939307!3d18.460317182549034!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bc29538471a1005%3A0xa94e4852c482e2ce!2sElectrofine%20Recycling%20Pvt%20Ltd.!5e0!3m2!1sen!2sin!4v1771091724797!5m2!1sen!2sin"
            className="col-map-frame"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        ) : (
          <div className="col-banner col-banner-warn" style={{ marginBottom: 0 }}>
            <span>{t('route.offlineMapNote')}</span>
          </div>
        )}
      </section>

      <section className="col-card">
        <div className="col-card-head">
          <h2>{t('route.activeStops')}</h2>
          <span className="badge badge-ok">{t('route.totalStops', { count: activeStops.length })}</span>
        </div>

        {activeStops.length === 0 ? (
          <div className="empty-state">
            <p>{t('route.noActiveStops')}</p>
          </div>
        ) : (
          <div className="col-pickup-list">
            {activeStops.map(({ pickup, rec, priority, est }, idx) => {
              const area = extractAreaFromAddress(pickup.address);
              const cleanPhone = String(pickup.phone || '').replace(/[^\d+]/g, '');
              return (
                <article key={pickup.request_id} className={`col-pickup-card priority-${priority}`}>
                  <div className="col-pickup-top">
                    <div className="col-pickup-title-group">
                      <span className="col-pickup-id">
                        {t('route.stopNumber', { num: idx + 1 })} · #{pickup.request_id} · {area}
                      </span>
                      <h3 className="col-pickup-customer">{pickup.name}</h3>
                    </div>
                    <div className="col-badge-row">
                      <span className={`col-priority-badge ${priority}`}>
                        {t(`pickups.priority${priority[0].toUpperCase()}${priority.slice(1)}`)}
                      </span>
                      <span className="badge badge-ok">
                        {est.distanceKm} {t('dashboard.kmUnit')} · ~{est.etaMins}{' '}
                        {t('details.minsUnit')}
                      </span>
                    </div>
                  </div>

                  <div className="col-pickup-meta-grid">
                    <div className="col-meta-item">
                      <span className="col-meta-label">{t('pickups.address')}</span>
                      <span className="col-meta-val">{pickup.address}</span>
                    </div>
                    <div className="col-meta-item">
                      <span className="col-meta-label">{t('pickups.wasteCategory')}</span>
                      <span className="col-meta-val">
                        {pickup.waste_type} ({Number(pickup.quantity || 0).toFixed(2)}{' '}
                        {t('dashboard.kgUnit')})
                      </span>
                    </div>
                    <div className="col-meta-item">
                      <span className="col-meta-label">{t('pickups.pickupTime')}</span>
                      <span className="col-meta-val">
                        {formatDate(pickup.scheduled_date || pickup.created_at)}
                      </span>
                    </div>
                    <div className="col-meta-item">
                      <span className="col-meta-label">{t('pickups.customerPhone')}</span>
                      <span className="col-meta-val">{pickup.phone || '—'}</span>
                    </div>
                  </div>

                  <div className="col-pickup-actions">
                    <a
                      href={buildGoogleMapsDirectionsUrl(pickup.address, rec?.gps)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn col-touch-btn"
                    >
                      {t('route.navigateStop')}
                    </a>
                    {cleanPhone && (
                      <a href={`tel:${cleanPhone}`} className="btn btn-secondary col-touch-btn">
                        {t('pickups.callCustomer')}
                      </a>
                    )}
                    <Link
                      to={`/collector/pickups/${pickup.request_id}`}
                      className="btn btn-secondary col-touch-btn"
                    >
                      {t('route.viewStop')}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </CollectorLayout>
  );
}
