const {
  getUserNotifications,
  markUserNotificationRead,
  markAllUserNotificationsRead,
} = require('../services/notification.service');

async function listNotifications(req, res, next) {
  try {
    const pageRaw = req.query?.page;
    const perPageRaw = req.query?.per_page;

    const page = pageRaw !== undefined ? Number(pageRaw) : 1;
    const perPage = perPageRaw !== undefined ? Number(perPageRaw) : 10;

    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ status: 'error', message: 'Invalid page parameter.' });
    }
    if (!Number.isInteger(perPage) || perPage < 5 || perPage > 100) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid per_page parameter (5-100).',
      });
    }

    const data = await getUserNotifications(req.user.user_id, {
      page,
      perPage,
      userRole: req.user.user_type,
    });
    return res.status(200).json({
      status: 'success',
      notifications: data.notifications,
      unread_count: data.unread_count,
      pagination: data.pagination,
    });
  } catch (err) {
    return next(err);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    const notificationId = Number(req.params.id);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid notification ID.',
      });
    }

    const result = await markUserNotificationRead(
      req.user.user_id,
      notificationId,
      req.user.user_type
    );
    if (!result.found) {
      return res.status(404).json({
        status: 'error',
        message: 'Notification not found.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Notification marked as read.',
    });
  } catch (err) {
    return next(err);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    await markAllUserNotificationsRead(req.user.user_id, req.user.user_type);
    return res.status(200).json({
      status: 'success',
      message: 'All notifications marked as read.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
