const {
  ASSIGNABLE_STAFF_ROLES,
  ALLOWED_LOG_ROLES,
  listActivityLogs,
  listStaffAccounts,
  createStaffAccount,
  resendStaffSetupInvite,
} = require('../services/admin.service');
const { isValidCalendarDate } = require('../utils/validators');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

async function getActivityLogs(req, res, next) {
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

    const activityType =
      typeof req.query?.activity_type === 'string'
        ? req.query.activity_type.trim().slice(0, 50)
        : '';

    const userRole =
      typeof req.query?.user_role === 'string' ? req.query.user_role.trim().toLowerCase() : '';
    if (userRole && !ALLOWED_LOG_ROLES.includes(userRole)) {
      return res.status(400).json({ status: 'error', message: 'Invalid user_role filter.' });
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

    const data = await listActivityLogs({
      page,
      perPage,
      activityType,
      userRole,
      search,
      dateFrom,
      dateTo,
    });

    return res.status(200).json({
      status: 'success',
      logs: data.logs,
      pagination: data.pagination,
    });
  } catch (err) {
    return next(err);
  }
}

async function getStaff(req, res, next) {
  try {
    const staff = await listStaffAccounts();
    return res.status(200).json({
      status: 'success',
      staff,
    });
  } catch (err) {
    return next(err);
  }
}

async function postStaff(req, res, next) {
  try {
    const body = req.body || {};
    const first_name = typeof body.first_name === 'string' ? body.first_name.trim() : '';
    const last_name = typeof body.last_name === 'string' ? body.last_name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';

    const errors = [];
    if (!first_name || first_name.length > 100) {
      errors.push('First name is required (max 100 characters)');
    }
    if (!last_name || last_name.length > 100) {
      errors.push('Last name is required (max 100 characters)');
    }
    if (!email || email.length > 255 || !EMAIL_REGEX.test(email)) {
      errors.push('Valid email address is required (max 255 characters)');
    }
    if (!phone || !PHONE_REGEX.test(phone)) {
      errors.push('Valid phone number is required (7-20 characters)');
    }
    if (!ASSIGNABLE_STAFF_ROLES.includes(role)) {
      errors.push("Role must be either 'collector' or 'manager'");
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const result = await createStaffAccount(
      req.user,
      { first_name, last_name, email, phone, role },
      req.ip,
      req.app.locals.adminDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(201).json({
      status: 'success',
      message: result.message,
      email_sent: result.emailSent,
      staff: result.staff,
    });
  } catch (err) {
    return next(err);
  }
}

async function postResendStaffSetup(req, res, next) {
  try {
    const staffId = Number(req.params.id);
    if (!Number.isInteger(staffId) || staffId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid staff user ID.' });
    }

    const result = await resendStaffSetupInvite(
      req.user,
      staffId,
      req.ip,
      req.app.locals.adminDeps || {}
    );

    if (!result.ok) {
      return res.status(result.statusCode).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getActivityLogs,
  getStaff,
  postStaff,
  postResendStaffSetup,
};
