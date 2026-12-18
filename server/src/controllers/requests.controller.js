const { createPickupRequest, getUserPickupRequests } = require('../services/request.service');
const { parseStrictNumber } = require('../utils/validators');

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const ALLOWED_MINE_STATUSES = new Set([
  'all',
  'assigned',
  'in_progress',
  'pending',
  'accepted',
  'scheduled',
  'in_transit',
  'completed',
  'rejected',
  'cancelled',
]);

async function createRequest(req, res, next) {
  try {
    const body = req.body || {};
    const rawType =
      typeof body.waste_type === 'string'
        ? body.waste_type
        : typeof body.type === 'string'
          ? body.type
          : '';
    const waste_type = rawType.trim();
    const quantityNum = parseStrictNumber(body.quantity);
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';

    const errors = [];
    if (!waste_type || waste_type.length > 100) {
      errors.push('Waste type is required (max 100 characters)');
    }
    if (!Number.isFinite(quantityNum) || quantityNum <= 0 || quantityNum > 100000) {
      errors.push('Quantity must be a positive number');
    }
    if (!address || address.length > 1000) {
      errors.push('Pickup address is required (max 1000 characters)');
    }
    if (!phone || !PHONE_REGEX.test(phone)) {
      errors.push('Valid phone number is required');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const result = await createPickupRequest(
      req.user,
      {
        waste_type,
        quantity: Number(quantityNum.toFixed(2)),
        address,
        phone,
      },
      req.ip,
      req.app.locals.requestDeps || {}
    );

    return res.status(201).json({
      status: 'success',
      message: 'Pickup request submitted successfully.',
      request_id: result.request_id,
      contact_id: result.contact_id,
    });
  } catch (err) {
    return next(err);
  }
}

async function getMyRequests(req, res, next) {
  try {
    const rawStatus = typeof req.query?.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
    const status = rawStatus || 'all';
    if (!ALLOWED_MINE_STATUSES.has(status)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid status filter.',
      });
    }
    const search = typeof req.query?.search === 'string' ? req.query.search.slice(0, 100) : '';

    const data = await getUserPickupRequests(req.user.user_id, { status, search });
    return res.status(200).json({
      status: 'success',
      requests: data.requests,
      counts: data.counts,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createRequest,
  getMyRequests,
};
