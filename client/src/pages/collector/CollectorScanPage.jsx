import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QrScanner from 'qr-scanner';
import { CollectorLayout } from '../../components/layout/CollectorLayout';
import {
  updateCollectorPickupStatus,
  verifyCollectorQr,
} from '../../api/collector.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { formatRequestId } from '../../utils/formatters';

const NEXT_ACTION_BY_STATUS = {
  assigned: { target: 'in_transit', label: 'Mark In Transit' },
  accepted: { target: 'in_transit', label: 'Mark In Transit' },
  scheduled: { target: 'in_transit', label: 'Mark In Transit' },
  in_transit: { target: 'completed', label: 'Mark Completed' },
};

function extractToken(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    const paramToken = parsed.searchParams.get('token');
    if (paramToken) return paramToken.trim();
  } catch {
    // Plain token string
  }
  return value;
}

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

function formatStatusLabel(status) {
  return String(status || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function CollectorScanPage() {
  const [searchParams] = useSearchParams();
  const initialQueryToken = searchParams.get('token') || '';

  const videoRef = useRef(null);
  const scannerRef = useRef(null);

  const [tokenInput, setTokenInput] = useState(initialQueryToken);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifiedPickup, setVerifiedPickup] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop();
        scannerRef.current.destroy();
        scannerRef.current = null;
      }
    };
  }, []);

  const stopCamera = () => {
    if (scannerRef.current) {
      scannerRef.current.stop();
    }
    setCameraActive(false);
  };

  const runVerification = async (rawValue) => {
    if (verifying) return;
    const extracted = extractToken(rawValue);
    setVerifyError('');
    setStatusMessage('');
    setVerifiedPickup(null);

    if (!extracted) {
      setVerifyError('Please scan a QR code or enter a verification token.');
      return;
    }

    setVerifying(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await verifyCollectorQr(extracted);
      if (res.ok && res.data?.status === 'success' && res.data.pickup) {
        setVerifiedPickup(res.data.pickup);
      } else {
        setVerifyError(res.data?.message || 'Unable to verify QR code.');
      }
    } catch {
      setVerifyError('Network error while verifying QR code.');
    } finally {
      setVerifying(false);
    }
  };

  const handleStartCamera = async () => {
    setCameraError('');
    setVerifyError('');

    if (!videoRef.current) return;

    try {
      if (!scannerRef.current) {
        scannerRef.current = new QrScanner(
          videoRef.current,
          (result) => {
            const decoded = typeof result === 'string' ? result : result?.data || '';
            if (decoded) {
              stopCamera();
              const extracted = extractToken(decoded);
              setTokenInput(extracted);
              runVerification(extracted);
            }
          },
          {
            returnDetailedScanResult: true,
            highlightScanRegion: true,
          }
        );
      }
      await scannerRef.current.start();
      setCameraActive(true);
    } catch {
      setCameraActive(false);
      setCameraError(
        'Camera unavailable or permission denied. You can upload a QR image or enter the token manually.'
      );
    }
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setCameraError('');
    setVerifyError('');
    setStatusMessage('');

    try {
      const result = await QrScanner.scanImage(file, {
        returnDetailedScanResult: true,
      });
      const decoded = typeof result === 'string' ? result : result?.data || '';
      const extracted = extractToken(decoded);
      setTokenInput(extracted);
      await runVerification(extracted);
    } catch {
      setVerifyError('Could not decode a valid QR code from the selected image.');
    }
  };

  const handleManualSubmit = async (event) => {
    event.preventDefault();
    await runVerification(tokenInput);
  };

  const handleStatusAction = async (targetStatus) => {
    if (!verifiedPickup || updatingStatus) return;
    setUpdatingStatus(true);
    setVerifyError('');
    setStatusMessage('');

    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await updateCollectorPickupStatus(
        verifiedPickup.request_id,
        targetStatus
      );
      if (res.ok && res.data?.status === 'success' && res.data.pickup) {
        setVerifiedPickup((prev) => ({
          ...prev,
          status: res.data.pickup.status,
        }));
        setStatusMessage(
          res.data.message ||
            `${formatRequestId(verifiedPickup.request_id)} updated to ${formatStatusLabel(targetStatus)}.`
        );
      } else {
        setVerifyError(res.data?.message || 'Unable to update pickup status.');
      }
    } catch {
      setVerifyError('Network error while updating pickup status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const nextAction = verifiedPickup
    ? NEXT_ACTION_BY_STATUS[String(verifiedPickup.status || '').toLowerCase()]
    : null;

  return (
    <CollectorLayout
      title="Scan Pickup QR"
      subtitle="Verify assigned pickup QR codes via camera, image upload, or token"
    >
      <div className="qr-scan-grid">
        <section className="panel-card">
          <h2>QR Scanner</h2>
          <p className="subtitle">
            Scan a pickup QR code with your camera or upload a QR image. Verification
            never changes pickup status automatically.
          </p>

          <div className="scanner-video-wrap">
            <video
              ref={videoRef}
              className="scanner-video"
              muted
              playsInline
              aria-label="QR camera preview"
            />
          </div>

          <div className="scanner-controls">
            {!cameraActive ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleStartCamera}
              >
                Start Camera
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={stopCamera}
              >
                Stop Camera
              </button>
            )}

            <label className="btn btn-secondary btn-sm file-upload-btn">
              Upload QR Image
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>
          </div>

          {cameraError && (
            <div className="alert alert-error" role="alert">
              {cameraError}
            </div>
          )}

          <form className="auth-form qr-manual-form" onSubmit={handleManualSubmit}>
            <div className="form-group">
              <label htmlFor="qr-token-input">Verification Token or Scan URL</label>
              <input
                id="qr-token-input"
                type="text"
                placeholder="Paste QR token or scan URL..."
                value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value)}
                disabled={verifying}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={verifying}
            >
              {verifying ? 'Verifying...' : 'Verify QR Token'}
            </button>
          </form>
        </section>

        <section className="panel-card">
          <h2>Verification Result</h2>

          {verifyError && (
            <div className="alert alert-error" role="alert">
              {verifyError}
            </div>
          )}

          {statusMessage && (
            <div className="alert alert-success" role="status">
              {statusMessage}
            </div>
          )}

          {!verifiedPickup ? (
            <div className="empty-state">
              <p>Scan or submit a QR token to inspect operational pickup details.</p>
            </div>
          ) : (
            <div>
              <div className="modal-header">
                <div>
                  <h3>{formatRequestId(verifiedPickup.request_id)}</h3>
                  <span
                    className={`status-pill status-${String(
                      verifiedPickup.status || 'assigned'
                    )
                      .toLowerCase()
                      .replace(/[^a-z_]/g, '')}`}
                  >
                    {formatStatusLabel(verifiedPickup.status)}
                  </span>
                </div>
              </div>

              <dl className="detail-grid">
                <div>
                  <dt>Waste Type</dt>
                  <dd>{verifiedPickup.waste_type || '—'}</dd>
                </div>
                <div>
                  <dt>Quantity</dt>
                  <dd>
                    {verifiedPickup.quantity !== null
                      ? `${Number(verifiedPickup.quantity).toFixed(2)} kg`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Scheduled Pickup</dt>
                  <dd>{formatDate(verifiedPickup.scheduled_date)}</dd>
                </div>
                <div>
                  <dt>QR Expires</dt>
                  <dd>{formatDate(verifiedPickup.qr_expires_at)}</dd>
                </div>
                <div>
                  <dt>Driver Name</dt>
                  <dd>{verifiedPickup.driver_name || '—'}</dd>
                </div>
                <div>
                  <dt>Vehicle Number</dt>
                  <dd>{verifiedPickup.vehicle_number || '—'}</dd>
                </div>
              </dl>

              {nextAction && (
                <div className="modal-footer-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={updatingStatus}
                    onClick={() => handleStatusAction(nextAction.target)}
                  >
                    {updatingStatus ? 'Updating...' : nextAction.label}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </CollectorLayout>
  );
}
