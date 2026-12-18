import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useCollector } from './collectorContextValue';
import { compressImageFile } from './collectorStorage';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/jpg']);

export function CollectorCompletionModal({ pickup, onClose, onCompleted }) {
  const { user } = useAuth();
  const { t, formatDate, performPickupAction } = useCollector();

  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [weight, setWeight] = useState(() =>
    pickup?.quantity !== null && pickup?.quantity !== undefined ? String(pickup.quantity) : ''
  );
  const [remarks, setRemarks] = useState('');
  const [gps, setGps] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [hasSignature, setHasSignature] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const submittedLockRef = useRef(false);
  const [capturedTimestamp] = useState(() => new Date().toISOString());

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setErrorMsg(t('completion.errFileType'));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(t('completion.errFileSize'));
      return;
    }

    try {
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed);
    } catch {
      setErrorMsg(t('completion.errFileType'));
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation || gpsLoading) {
      setGpsError(t('completion.gpsUnavailable'));
      return;
    }
    setGpsLoading(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsError(t('completion.gpsUnavailable'));
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  };

  const getPointerCoords = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const { x, y } = getPointerCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
    setHasSignature(true);
  };

  const moveDraw = (e) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || submittedLockRef.current) return;
    setErrorMsg('');

    if (!photoDataUrl) {
      setErrorMsg(t('completion.errPhoto'));
      return;
    }

    const numericWeight = Number(weight);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0 || numericWeight > 50000) {
      setErrorMsg(t('completion.errWeight'));
      return;
    }

    const trimmedRemarks = remarks.trim();
    if (trimmedRemarks.length > 500) {
      setErrorMsg(t('completion.errRemarks'));
      return;
    }

    submittedLockRef.current = true;
    setSubmitting(true);

    const signatureDataUrl =
      hasSignature && canvasRef.current ? canvasRef.current.toDataURL('image/png') : '';

    try {
      const result = await performPickupAction(pickup, 'complete', {
        photoDataUrl,
        collectedWeight: numericWeight,
        remarks: trimmedRemarks,
        signatureDataUrl,
        gps,
        proofTimestamp: capturedTimestamp,
        collectorId: user?.user_id,
      });

      if (result.ok) {
        onCompleted?.(result);
        onClose();
      } else {
        setErrorMsg(result.message || t('pickups.updating'));
        submittedLockRef.current = false;
      }
    } catch {
      setErrorMsg(t('dashboard.networkError'));
      submittedLockRef.current = false;
    } finally {
      setSubmitting(false);
    }
  };

  const dateObj = new Date(capturedTimestamp);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="modal-card col-completion-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="col-complete-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="col-complete-title">{t('completion.title', { id: pickup.request_id })}</h2>
            <p className="subtitle" style={{ margin: 0 }}>
              {t('completion.subtitle')}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm col-touch-btn"
            onClick={onClose}
            disabled={submitting}
          >
            {t('completion.cancel')}
          </button>
        </div>

        {errorMsg && (
          <div className="alert-error" role="alert">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="form-group">
            <span className="form-label-text">{t('completion.photoLabel')}</span>
            <p className="col-field-hint">{t('completion.photoHint')}</p>
            <div className="col-photo-upload-row">
              <label className="btn btn-secondary col-touch-btn col-upload-label">
                {photoDataUrl ? t('completion.changePhoto') : t('completion.takePhoto')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
              </label>
            </div>
            {photoDataUrl && (
              <div className="col-proof-preview">
                <img src={photoDataUrl} alt={t('details.proofPhotoAlt')} />
              </div>
            )}
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="col-complete-weight">{t('completion.weightLabel')}</label>
              <input
                id="col-complete-weight"
                type="number"
                min="0.01"
                step="0.01"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder={t('completion.weightPlaceholder')}
                required
              />
            </div>

            <div className="form-group">
              <span className="form-label-text">{t('completion.gpsLabel')}</span>
              <div className="col-gps-row">
                <button
                  type="button"
                  className="btn btn-secondary col-touch-btn"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                >
                  {gpsLoading ? t('completion.capturingGps') : t('completion.captureGps')}
                </button>
                {gps && (
                  <span className="col-gps-chip">
                    {gps.lat}, {gps.lng}
                  </span>
                )}
              </div>
              {gpsError && <span className="col-field-hint">{gpsError}</span>}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="col-complete-remarks">{t('completion.remarksLabel')}</label>
            <textarea
              id="col-complete-remarks"
              rows={2}
              maxLength={500}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={t('completion.remarksPlaceholder')}
            />
          </div>

          <div className="form-group">
            <div className="label-counter-row">
              <span className="form-label-text">{t('completion.signatureLabel')}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={clearSignature}
              >
                {t('completion.clearSignature')}
              </button>
            </div>
            <canvas
              ref={canvasRef}
              width={480}
              height={130}
              className="col-signature-pad"
              onMouseDown={startDraw}
              onMouseMove={moveDraw}
              onMouseUp={endDraw}
              onMouseLeave={endDraw}
              onTouchStart={startDraw}
              onTouchMove={moveDraw}
              onTouchEnd={endDraw}
              aria-label={t('completion.signatureLabel')}
            />
          </div>

          <div className="col-auto-meta-box">
            <strong>{t('completion.autoMetadata')}</strong>
            <div className="col-auto-meta-grid">
              <span>
                {t('completion.collectorId')}: <strong>#{user?.user_id || '—'}</strong>
              </span>
              <span>
                {t('completion.pickupIdLabel')}: <strong>#{pickup.request_id}</strong>
              </span>
              <span>
                {t('completion.dateLabel')}: <strong>{formatDate(dateObj, false)}</strong>
              </span>
              <span>
                {t('completion.timeLabel')}:{' '}
                <strong>{dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong>
              </span>
            </div>
          </div>

          <div className="modal-footer-actions">
            <button
              type="button"
              className="btn btn-secondary col-touch-btn"
              onClick={onClose}
              disabled={submitting}
            >
              {t('completion.cancel')}
            </button>
            <button type="submit" className="btn col-touch-btn" disabled={submitting}>
              {submitting ? t('completion.submitting') : t('completion.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
