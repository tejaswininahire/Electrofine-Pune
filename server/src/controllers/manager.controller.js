const {
  ALLOWED_STATUSES,
  ALLOWED_INQUIRY_STATUSES,
  SORT_MAP,
  getManagerDashboard,
  listActiveCollectors,
  listManagerRequests,
  updateManagerRequest,
  resendManagerScheduleEmail,
  getFeedbackSummary,
  listManagerInquiries,
  updateManagerInquiryStatus,
} = require('../services/manager.service');
const {
  isValidCalendarDate,
  normalizeValidDateTimeInput,
  parseStrictNumber,
} = require('../utils/validators');

async function getDashboard(req, res, next) {
  try {
    const periodRaw = typeof req.query?.period === 'string' ? req.query.period.trim().toLowerCase() : 'day';
    const allowedPeriods = new Set(['day', 'month', 'year']);
    if (!allowedPeriods.has(periodRaw)) {
      return res.status(400).json({
        status: 'error',
        message: "Invalid period. Must be 'day', 'month', or 'year'.",
      });
    }

    const data = await getManagerDashboard({ period: periodRaw });
    return res.status(200).json({
      status: 'success',
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

async function getCollectors(req, res, next) {
  try {
    const collectors = await listActiveCollectors();
    return res.status(200).json({
      status: 'success',
      collectors,
    });
  } catch (err) {
    return next(err);
  }
}

async function listRequests(req, res, next) {
  try {
    const pageRaw = req.query?.page;
    const perPageRaw = req.query?.per_page;

    const page = pageRaw !== undefined ? Number(pageRaw) : 1;
    const perPage = perPageRaw !== undefined ? Number(perPageRaw) : 20;

    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ status: 'error', message: 'Invalid page parameter.' });
    }
    if (!Number.isInteger(perPage) || perPage < 5 || perPage > 100) {
      return res.status(400).json({ status: 'error', message: 'Invalid per_page parameter (5-100).' });
    }

    const status = typeof req.query?.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
    if (status !== 'all' && !ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ status: 'error', message: 'Invalid status filter.' });
    }

    const sort = typeof req.query?.sort === 'string' ? req.query.sort.trim() : 'date_desc';
    if (!Object.prototype.hasOwnProperty.call(SORT_MAP, sort)) {
      return res.status(400).json({ status: 'error', message: 'Invalid sort parameter.' });
    }

    const dateFrom = typeof req.query?.date_from === 'string' ? req.query.date_from.trim() : '';
    const dateTo = typeof req.query?.date_to === 'string' ? req.query.date_to.trim() : '';

    if (dateFrom && !isValidCalendarDate(dateFrom)) {
      return res.status(400).json({ status: 'error', message: 'Invalid date_from format (YYYY-MM-DD).' });
    }
    if (dateTo && !isValidCalendarDate(dateTo)) {
      return res.status(400).json({ status: 'error', message: 'Invalid date_to format (YYYY-MM-DD).' });
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      return res.status(400).json({ status: 'error', message: 'date_from cannot be after date_to.' });
    }

    const search = typeof req.query?.search === 'string' ? req.query.search.slice(0, 100) : '';

    const data = await listManagerRequests({
      page,
      perPage,
      status,
      search,
      dateFrom,
      dateTo,
      sort,
    });

    return res.status(200).json({
      status: 'success',
      requests: data.requests,
      pagination: data.pagination,
    });
  } catch (err) {
    return next(err);
  }
}

async function patchRequest(req, res, next) {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid pickup request ID.' });
    }

    const body = req.body || {};
    const updates = {};

    if (Object.prototype.hasOwnProperty.call(body, 'status')) {
      if (typeof body.status !== 'string' || !body.status.trim()) {
        return res.status(400).json({ status: 'error', message: 'Invalid status value.' });
      }
      updates.status = body.status.trim().toLowerCase();
    }

    if (Object.prototype.hasOwnProperty.call(body, 'scheduled_date')) {
      const normalized = normalizeValidDateTimeInput(body.scheduled_date);
      if (normalized === undefined) {
        return res.status(400).json({
          status: 'error',
          message: 'Invalid scheduled_date format (YYYY-MM-DD HH:MM).',
        });
      }
      updates.scheduled_date = normalized;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'assigned_collector_id')) {
      const rawCollectorId = body.assigned_collector_id;
      if (rawCollectorId !== null && rawCollectorId !== '') {
        const parsedId = parseStrictNumber(rawCollectorId);
        if (!Number.isInteger(parsedId) || parsedId <= 0) {
          return res.status(400).json({ status: 'error', message: 'Invalid collector ID.' });
        }
        updates.assigned_collector_id = parsedId;
      } else {
        updates.assigned_collector_id = null;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'driver_name')) {
      if (body.driver_name !== null && typeof body.driver_name !== 'string') {
        return res.status(400).json({ status: 'error', message: 'Invalid driver_name.' });
      }
      const trimmed = body.driver_name === null ? null : body.driver_name.trim();
      if (trimmed && trimmed.length > 255) {
        return res.status(400).json({ status: 'error', message: 'driver_name max 255 characters.' });
      }
      updates.driver_name = trimmed || null;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'vehicle_number')) {
      if (body.vehicle_number !== null && typeof body.vehicle_number !== 'string') {
        return res.status(400).json({ status: 'error', message: 'Invalid vehicle_number.' });
      }
      const trimmed = body.vehicle_number === null ? null : body.vehicle_number.trim();
      if (trimmed && trimmed.length > 100) {
        return res.status(400).json({ status: 'error', message: 'vehicle_number max 100 characters.' });
      }
      updates.vehicle_number = trimmed || null;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'admin_notes')) {
      if (body.admin_notes !== null && typeof body.admin_notes !== 'string') {
        return res.status(400).json({ status: 'error', message: 'Invalid admin_notes.' });
      }
      const trimmed = body.admin_notes === null ? null : body.admin_notes.trim();
      if (trimmed && trimmed.length > 2000) {
        return res.status(400).json({ status: 'error', message: 'admin_notes max 2000 characters.' });
      }
      updates.admin_notes = trimmed || null;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'At least one updatable field must be provided.',
      });
    }

    const result = await updateManagerRequest(
      req.user,
      requestId,
      updates,
      req.ip,
      req.app.locals.managerDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: `Pickup request #${requestId} updated successfully.`,
      request: result.request,
      email_sent: result.emailSent,
    });
  } catch (err) {
    return next(err);
  }
}

async function resendEmail(req, res, next) {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid pickup request ID.' });
    }

    const body = req.body || {};
    const overrides = {};
    if (
      Object.prototype.hasOwnProperty.call(body, 'scheduled_date') &&
      body.scheduled_date !== null &&
      body.scheduled_date !== ''
    ) {
      const normalized = normalizeValidDateTimeInput(body.scheduled_date);
      if (normalized === undefined) {
        return res.status(400).json({ status: 'error', message: 'Invalid scheduled_date override.' });
      }
      if (normalized) {
        overrides.scheduled_date = normalized;
      }
    }
    for (const key of ['driver_name', 'vehicle_number', 'assigned_to', 'admin_notes']) {
      if (typeof body[key] === 'string' && body[key].trim()) {
        overrides[key] = body[key].trim().slice(0, 1000);
      }
    }

    const result = await resendManagerScheduleEmail(
      req.user,
      requestId,
      overrides,
      req.ip,
      req.app.locals.managerDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: `Schedule email sent for pickup request #${requestId}.`,
    });
  } catch (err) {
    return next(err);
  }
}

async function listFeedback(req, res, next) {
  try {
    const pageRaw = req.query?.page;
    const perPageRaw = req.query?.per_page;

    const page = pageRaw !== undefined ? Number(pageRaw) : 1;
    const perPage = perPageRaw !== undefined ? Number(perPageRaw) : 10;

    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ status: 'error', message: 'Invalid page parameter.' });
    }
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > 50) {
      return res.status(400).json({ status: 'error', message: 'Invalid per_page parameter (1-50).' });
    }

    const data = await getFeedbackSummary({ page, perPage });
    return res.status(200).json({
      status: 'success',
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

async function listInquiries(req, res, next) {
  try {
    const pageRaw = req.query?.page;
    const perPageRaw = req.query?.per_page;
    const inquiryIdRaw = req.query?.inquiry_id;

    const page = pageRaw !== undefined ? Number(pageRaw) : 1;
    const perPage = perPageRaw !== undefined ? Number(perPageRaw) : 20;

    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ status: 'error', message: 'Invalid page parameter.' });
    }
    if (!Number.isInteger(perPage) || perPage < 5 || perPage > 100) {
      return res.status(400).json({ status: 'error', message: 'Invalid per_page parameter (5-100).' });
    }

    let inquiryId = null;
    if (inquiryIdRaw !== undefined && inquiryIdRaw !== '') {
      inquiryId = Number(inquiryIdRaw);
      if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
        return res.status(400).json({ status: 'error', message: 'Invalid inquiry_id parameter.' });
      }
    }

    const status = typeof req.query?.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
    if (status !== 'all' && !ALLOWED_INQUIRY_STATUSES.includes(status)) {
      return res.status(400).json({ status: 'error', message: 'Invalid inquiry status filter.' });
    }

    const search = typeof req.query?.search === 'string' ? req.query.search.slice(0, 100) : '';
    const deps = req.app.locals.managerInquiryDeps || {};

    const data = await listManagerInquiries(
      { page, perPage, status, search, inquiryId },
      deps
    );

    return res.status(200).json({
      status: 'success',
      inquiries: data.inquiries,
      summary: data.summary,
      pagination: data.pagination,
    });
  } catch (err) {
    return next(err);
  }
}

async function patchInquiry(req, res, next) {
  try {
    const inquiryId = Number(req.params.id);
    if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid inquiry ID.' });
    }

    const statusRaw = typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';
    if (!ALLOWED_INQUIRY_STATUSES.includes(statusRaw)) {
      return res.status(400).json({
        status: 'error',
        message: "Invalid inquiry status. Must be 'new', 'contacted', or 'closed'.",
      });
    }

    const deps = req.app.locals.managerInquiryDeps || {};
    const result = await updateManagerInquiryStatus(
      inquiryId,
      statusRaw,
      req.user,
      req.ip,
      deps
    );

    if (!result.ok) {
      return res.status(result.statusCode || 400).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Inquiry status updated.',
      inquiry: result.inquiry,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboard,
  getCollectors,
  listRequests,
  patchRequest,
  resendEmail,
  listFeedback,
  listInquiries,
  patchInquiry,
};
