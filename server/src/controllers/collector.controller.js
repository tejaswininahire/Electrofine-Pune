const {
  getCollectorDashboard,
  getCollectorPickups,
  updateCollectorPickupStatus,
} = require('../services/collector.service');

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
    const status = typeof req.query?.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query?.search === 'string' ? req.query.search : '';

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

module.exports = {
  getDashboard,
  listPickups,
  patchPickupStatus,
};
