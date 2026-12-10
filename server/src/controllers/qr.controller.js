const {
  generateCollectorPickupQr,
  revokeCollectorPickupQr,
  verifyCollectorQrToken,
} = require('../services/qr.service');

async function generatePickupQr(req, res, next) {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid pickup request ID.',
      });
    }

    const result = await generateCollectorPickupQr(
      req.user,
      requestId,
      req.ip,
      req.app.locals.qrDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      request_id: result.request_id,
      token: result.token,
      expires_at: result.expires_at,
    });
  } catch (err) {
    return next(err);
  }
}

async function revokePickupQr(req, res, next) {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid pickup request ID.',
      });
    }

    const result = await revokeCollectorPickupQr(
      req.user,
      requestId,
      req.ip,
      req.app.locals.qrDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: `QR token revoked for pickup #${requestId}.`,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyQr(req, res, next) {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const result = await verifyCollectorQrToken(req.user, token);

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      pickup: result.pickup,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generatePickupQr,
  revokePickupQr,
  verifyQr,
};
