const {
  ALLOWED_PICKUP_FILTERS,
  getCollectorDashboard,
  getCollectorPickups,
  updateCollectorPickupStatus,
  completeCollectorPickupWithProof,
} = require('../services/collector.service');
const { parseStrictNumber } = require('../utils/validators');

const PHOTO_DATA_URL_REGEX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const SIGNATURE_DATA_URL_REGEX = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/i;
const MAX_PHOTO_DATA_URL_BYTES = 2 * 1024 * 1024;
const MAX_SIGNATURE_DATA_URL_BYTES = 512 * 1024;

function toMysqlUtcDatetime(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) return undefined;
  const yr = parsed.getUTCFullYear();
  if (yr < 2020 || yr > 2100) return undefined;
  const pad = (n) => String(n).padStart(2, '0');
  return `${yr}-${pad(parsed.getUTCMonth() + 1)}-${pad(parsed.getUTCDate())} ${pad(
    parsed.getUTCHours()
  )}:${pad(parsed.getUTCMinutes())}:${pad(parsed.getUTCSeconds())}`;
}

async function getDashboard(req, res, next) {
  try {
    const data = await getCollectorDashboard(req.user.user_id);
    return res.status(200).json({
      status: 'success',
      stats: data.stats,
      recent_pickups: data.recent_pickups,
    });
  } catch (err) {
    return next(err);
  }
}

async function listPickups(req, res, next) {
  try {
    const rawStatus =
      typeof req.query?.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
    const status = rawStatus || 'all';
    if (!ALLOWED_PICKUP_FILTERS.includes(status)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid pickup status filter.',
      });
    }

    const search =
      typeof req.query?.search === 'string' ? req.query.search.slice(0, 100) : '';

    const data = await getCollectorPickups(req.user.user_id, { status, search });
    return res.status(200).json({
      status: 'success',
      pickups: data.pickups,
      counts: data.counts,
    });
  } catch (err) {
    return next(err);
  }
}

async function patchPickupStatus(req, res, next) {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid pickup request ID.',
      });
    }

    const nextStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!nextStatus) {
      return res.status(400).json({
        status: 'error',
        message: 'Target status is required.',
      });
    }

    const result = await updateCollectorPickupStatus(
      req.user,
      requestId,
      nextStatus,
      req.ip,
      req.app.locals.collectorDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: `Pickup #${requestId} updated to '${result.pickup.status}'.`,
      pickup: result.pickup,
    });
  } catch (err) {
    return next(err);
  }
}

async function completePickup(req, res, next) {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid pickup request ID.',
      });
    }

    const body = req.body || {};
    const parsedWeight = parseStrictNumber(body.collectedWeight ?? body.collected_weight);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || parsedWeight > 50000) {
      return res.status(400).json({
        status: 'error',
        message: 'Collected weight must be greater than 0 and at most 50,000 kg.',
      });
    }
    const collectedWeight = Number(parsedWeight.toFixed(2));

    const rawPhoto = body.photoDataUrl ?? body.photo_data_url;
    const photoDataUrl = typeof rawPhoto === 'string' ? rawPhoto.trim() : '';
    if (!photoDataUrl || !PHOTO_DATA_URL_REGEX.test(photoDataUrl)) {
      return res.status(400).json({
        status: 'error',
        message: 'Valid pickup completion photo (JPEG, PNG, or WebP) is required.',
      });
    }
    if (photoDataUrl.length > MAX_PHOTO_DATA_URL_BYTES) {
      return res.status(400).json({
        status: 'error',
        message: 'Pickup completion photo exceeds the 2 MB size limit.',
      });
    }

    const rawSignature = body.signatureDataUrl ?? body.signature_data_url ?? null;
    let signatureDataUrl = null;
    if (rawSignature !== null && rawSignature !== undefined && rawSignature !== '') {
      if (typeof rawSignature !== 'string' || !SIGNATURE_DATA_URL_REGEX.test(rawSignature.trim())) {
        return res.status(400).json({
          status: 'error',
          message: 'Signature must be a valid PNG image data URL.',
        });
      }
      const trimmedSig = rawSignature.trim();
      if (trimmedSig.length > MAX_SIGNATURE_DATA_URL_BYTES) {
        return res.status(400).json({
          status: 'error',
          message: 'Signature image exceeds the 512 KB size limit.',
        });
      }
      signatureDataUrl = trimmedSig;
    }

    let gps = null;
    if (body.gps !== null && body.gps !== undefined) {
      if (typeof body.gps !== 'object' || Array.isArray(body.gps)) {
        return res.status(400).json({ status: 'error', message: 'Invalid GPS payload.' });
      }
      const lat = parseStrictNumber(body.gps.lat);
      const lng = parseStrictNumber(body.gps.lng);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
        return res.status(400).json({ status: 'error', message: 'Invalid GPS latitude or longitude.' });
      }
      let accuracy = null;
      if (body.gps.accuracy !== null && body.gps.accuracy !== undefined && body.gps.accuracy !== '') {
        const parsedAcc = parseStrictNumber(body.gps.accuracy);
        if (!Number.isFinite(parsedAcc) || parsedAcc < 0 || parsedAcc > 100000) {
          return res.status(400).json({ status: 'error', message: 'Invalid GPS accuracy.' });
        }
        accuracy = Math.round(parsedAcc);
      }
      gps = {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        accuracy,
      };
    }

    const rawRemarks = body.remarks;
    if (rawRemarks !== undefined && rawRemarks !== null && typeof rawRemarks !== 'string') {
      return res.status(400).json({ status: 'error', message: 'Invalid remarks value.' });
    }
    const remarks = typeof rawRemarks === 'string' ? rawRemarks.trim() : '';
    if (remarks.length > 500) {
      return res.status(400).json({ status: 'error', message: 'Remarks must not exceed 500 characters.' });
    }

    const capturedAt = toMysqlUtcDatetime(
      body.proofTimestamp ?? body.captured_at ?? body.capturedAt ?? null
    );
    if (capturedAt === undefined) {
      return res.status(400).json({ status: 'error', message: 'Invalid proof capture timestamp.' });
    }

    const result = await completeCollectorPickupWithProof(
      req.user,
      requestId,
      {
        collectedWeight,
        photoDataUrl,
        signatureDataUrl,
        gps,
        remarks,
        capturedAt,
      },
      req.ip,
      req.app.locals.collectorDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: `Pickup #${requestId} completed with proof.`,
      pickup: result.pickup,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboard,
  listPickups,
  patchPickupStatus,
  completePickup,
};
