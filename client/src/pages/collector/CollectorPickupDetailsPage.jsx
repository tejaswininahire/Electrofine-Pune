import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CollectorCompletionModal } from '../../components/collector/CollectorCompletionModal';
import { useCollector } from '../../components/collector/collectorContextValue';
import {
  buildGoogleMapsDirectionsUrl,
  computePriorityForPickup,
  ELECTROFINE_CENTER,
  estimateStopMetrics,
  extractAreaFromAddress,
  resolvePickupProofRecord,
  resolveWorkflowStage,
} from '../../components/collector/collectorMetrics';
import { CollectorWorkflowTimeline } from '../../components/collector/CollectorWorkflowTimeline';
import { CollectorLayout } from '../../components/layout/CollectorLayout';

export function CollectorPickupDetailsPage() {
  const { requestId } = useParams();
  const {
    t,
    formatDate,
    pickups,
    recentPickups,
    fieldRecords,
    isOnline,
    performPickupAction,
  } = useCollector();

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [completionOpen, setCompletionOpen] = useState(false);

  const pickup = useMemo(() => {
    const idNum = Number(requestId);
    return (
      pickups.find((p) => Number(p.request_id) === idNum) ||
      recentPickups.find((p) => Number(p.request_id) === idNum) ||
      null
    );
  }, [pickups, recentPickups, requestId]);

  if (!pickup) {
    return (
      <CollectorLayout title={t('details.notFoundTitle')} subtitle={t('details.notFoundDesc')}>
        <section className="col-card">
          <p>{t('details.notFoundDesc')}</p>
          <Link to="/collector/pickups" className="btn col-touch-btn">
            {t('details.backToPickups')}
          </Link>
        </section>
      </CollectorLayout>
    );
  }

  const rec = resolvePickupProofRecord(pickup, fieldRecords[String(pickup.request_id)]);
  const stage = resolveWorkflowStage(pickup, rec);
  const backendStatus = String(pickup.status || 'assigned').toLowerCase();
  const isClosed = ['completed', 'cancelled', 'rejected'].includes(backendStatus);
  const priority = computePriorityForPickup(pickup);
  const area = extractAreaFromAddress(pickup.address);
  const stopStats = estimateStopMetrics(pickup, rec);
  const cleanPhone = String(pickup.phone || '').replace(/[^\d+]/g, '');

  const handleStageAction = async (actionType) => {
    if (busy) return;
    setBusy(true);
    setBanner('');
    setErrMsg('');
    try {
      const res = await performPickupAction(pickup, actionType);
      if (res.ok) {
        setBanner(
          res.offline
            ? t('pickups.offlineSavedNotice', { id: pickup.request_id })
            : t(`workflow.${actionType === 'start_travel' ? 'travelling' : actionType === 'accept' ? 'accepted' : actionType}`)
        );
      } else if (!res.duplicate) {
        setErrMsg(res.message || t('dashboard.errorLoad'));
      }
    } finally {
      setBusy(false);
    }
  };

  const mapQuery = encodeURIComponent(pickup.address || ELECTROFINE_CENTER.address);

  return (
    <CollectorLayout
      title={`${t('details.title')} #${pickup.request_id}`}
      subtitle={`${pickup.name} · ${area}`}
    >
      <div className="portal-toolbar">
        <Link to="/collector/pickups" className="btn btn-secondary col-touch-btn">
          ← {t('details.backToPickups')}
        </Link>
        <div className="col-badge-row">
          <span className={`col-priority-badge ${priority}`}>
            {t(`pickups.priority${priority[0].toUpperCase()}${priority.slice(1)}`)}
          </span>
          <span className={`status-pill status-${backendStatus}`}>
            {t(`workflow.${backendStatus}`)}
          </span>
        </div>
      </div>

      {errMsg && (
        <div className="col-banner col-banner-err" role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      {banner && (
        <div className="col-banner col-banner-ok" role="status">
          <span>{banner}</span>
        </div>
      )}

      {/* Animated 7-Step Workflow Timeline */}
      <section className="col-card">
        <div className="col-card-head">
          <h2>{t('details.timelineTitle')}</h2>
          <span className="badge badge-ok">{t(`workflow.${stage}`)}</span>
        </div>
        <CollectorWorkflowTimeline currentStage={stage} />

        {!isClosed && (
          <div className="col-pickup-actions" style={{ marginTop: '16px' }}>
            {stage === 'assigned' && (
              <button
                type="button"
                className="btn col-touch-btn"
                disabled={busy}
                onClick={() => handleStageAction('accept')}
              >
                {t('details.acceptPickup')}
              </button>
            )}
            {stage === 'accepted' && (
              <button
                type="button"
                className="btn col-touch-btn"
                disabled={busy}
                onClick={() => handleStageAction('start_travel')}
              >
                {busy ? t('pickups.updating') : t('details.startTravel')}
              </button>
            )}
            {stage === 'travelling' && (
              <button
                type="button"
                className="btn col-touch-btn"
                disabled={busy}
                onClick={() => handleStageAction('reached')}
              >
                {t('details.markArrived')}
              </button>
            )}
            {stage === 'reached' && (
              <button
                type="button"
                className="btn col-touch-btn"
                disabled={busy}
                onClick={() => handleStageAction('collected')}
              >
                {t('details.markCollected')}
              </button>
            )}
            {stage === 'collected' && (
              <button
                type="button"
                className="btn col-touch-btn"
                disabled={busy}
                onClick={() => handleStageAction('delivered')}
              >
                {t('details.markDelivered')}
              </button>
            )}
            <button
              type="button"
              className="btn col-touch-btn"
              onClick={() => setCompletionOpen(true)}
            >
              {t('details.uploadPhotos')}
            </button>
          </div>
        )}
      </section>

      <div className="col-details-grid">
        <section className="col-card">
          <div className="col-card-head">
            <h2>{t('details.customerDetails')}</h2>
          </div>
          <dl className="detail-grid">
            <div>
              <dt>{t('pickups.customerName')}</dt>
              <dd>{pickup.name || '—'}</dd>
            </div>
            <div>
              <dt>{t('pickups.customerPhone')}</dt>
              <dd>{pickup.phone || '—'}</dd>
            </div>
            <div className="detail-full">
              <dt>{t('pickups.address')}</dt>
              <dd>{pickup.address || '—'}</dd>
            </div>
          </dl>
          <div className="col-pickup-actions" style={{ marginTop: '14px' }}>
            {cleanPhone && (
              <a href={`tel:${cleanPhone}`} className="btn col-touch-btn">
                {t('details.callCustomer')}
              </a>
            )}
            <a
              href={buildGoogleMapsDirectionsUrl(pickup.address, rec?.gps)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary col-touch-btn"
            >
              {t('details.openCustomerMaps')}
            </a>
          </div>
        </section>

        <section className="col-card">
          <div className="col-card-head">
            <h2>{t('details.wasteInfo')} &amp; {t('details.pickupDetails')}</h2>
          </div>
          <dl className="detail-grid">
            <div>
              <dt>{t('pickups.wasteCategory')}</dt>
              <dd>{pickup.waste_type || '—'}</dd>
            </div>
            <div>
              <dt>{t('pickups.estWeight')}</dt>
              <dd>
                {Number(pickup.quantity || 0).toFixed(2)} {t('dashboard.kgUnit')}
              </dd>
            </div>
            <div>
              <dt>{t('details.scheduledDate')}</dt>
              <dd>{formatDate(pickup.scheduled_date)}</dd>
            </div>
            <div>
              <dt>{t('details.completedDate')}</dt>
              <dd>{formatDate(pickup.completed_date)}</dd>
            </div>
            <div>
              <dt>{t('details.driverName')}</dt>
              <dd>{pickup.driver_name || '—'}</dd>
            </div>
            <div>
              <dt>{t('details.vehicleNumber')}</dt>
              <dd>{pickup.vehicle_number || '—'}</dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="col-details-grid">
        <section className="col-card">
          <div className="col-card-head">
            <h2>{t('details.mapTitle')}</h2>
          </div>
          <dl className="detail-grid" style={{ marginBottom: '14px' }}>
            <div>
              <dt>{t('details.estimatedDistance')}</dt>
              <dd>
                {stopStats.distanceKm} {t('dashboard.kmUnit')}
              </dd>
            </div>
            <div>
              <dt>{t('details.estimatedTime')}</dt>
              <dd>
                ~{stopStats.etaMins} {t('details.minsUnit')}
              </dd>
            </div>
            <div className="detail-full">
              <dt>{t('details.pickupLocation')}</dt>
              <dd>{pickup.address}</dd>
            </div>
            <div className="detail-full">
              <dt>{t('details.centerLocation')}</dt>
              <dd>{t('brand.centerAddress')}</dd>
            </div>
          </dl>

          {isOnline ? (
            <iframe
              title={t('details.mapTitle')}
              className="col-map-frame"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={`https://maps.google.com/maps?q=${mapQuery}&t=&z=13&ie=UTF8&iwloc=&output=embed`}
            />
          ) : (
            <div className="col-banner col-banner-warn" style={{ marginBottom: '12px' }}>
              <span>{t('route.offlineMapNote')}</span>
            </div>
          )}

          <div className="col-pickup-actions" style={{ marginTop: '14px' }}>
            <a
              href={buildGoogleMapsDirectionsUrl(pickup.address, rec?.gps)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn col-touch-btn"
            >
              {t('details.openCustomerMaps')}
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
              {t('details.openCenterMaps')}
            </a>
          </div>
        </section>

        <section className="col-card">
          <div className="col-card-head">
            <h2>{t('details.specialInstructions')}</h2>
          </div>
          <p className="subtitle" style={{ marginTop: 0 }}>
            {t('details.instructionsDefault')}
          </p>

          {rec?.photoDataUrl ? (
            <div className="auth-form">
              <div className="col-banner col-banner-ok" style={{ marginBottom: 0 }}>
                <span>{t('details.proofRecorded')}</span>
              </div>
              <div className="col-proof-preview">
                <img src={rec.photoDataUrl} alt={t('details.proofPhotoAlt')} />
              </div>
              <dl className="detail-grid">
                <div>
                  <dt>{t('pickups.collectedWeight')}</dt>
                  <dd>
                    {Number(rec.collectedWeight || pickup.quantity || 0).toFixed(2)}{' '}
                    {t('dashboard.kgUnit')}
                  </dd>
                </div>
                <div>
                  <dt>{t('details.timestampRecorded')}</dt>
                  <dd>{formatDate(rec.proofTimestamp || rec.completedAt)}</dd>
                </div>
                {rec.gps && (
                  <div>
                    <dt>{t('details.gpsRecorded')}</dt>
                    <dd>
                      {rec.gps.lat}, {rec.gps.lng}
                    </dd>
                  </div>
                )}
                {rec.remarks && (
                  <div className="detail-full">
                    <dt>{t('details.remarksRecorded')}</dt>
                    <dd>{rec.remarks}</dd>
                  </div>
                )}
              </dl>
              {rec.signatureDataUrl && (
                <div>
                  <span className="col-meta-label">{t('completion.signatureLabel')}</span>
                  <div className="col-proof-preview" style={{ background: '#ffffff' }}>
                    <img
                      src={rec.signatureDataUrl}
                      alt={t('details.signatureAlt')}
                      style={{ objectFit: 'contain', maxHeight: '110px' }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            !isClosed && (
              <button
                type="button"
                className="btn col-touch-btn"
                onClick={() => setCompletionOpen(true)}
              >
                {t('details.completePickup')}
              </button>
            )
          )}
        </section>
      </div>

      {completionOpen && (
        <CollectorCompletionModal
          pickup={pickup}
          onClose={() => setCompletionOpen(false)}
          onCompleted={(res) => {
            setBanner(
              res.offline
                ? t('pickups.offlineSavedNotice', { id: pickup.request_id })
                : t('pickups.completedNotice', { id: pickup.request_id })
            );
          }}
        />
      )}
    </CollectorLayout>
  );
}
