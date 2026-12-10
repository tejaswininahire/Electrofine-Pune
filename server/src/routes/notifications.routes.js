const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} = require('../controllers/notifications.controller');

const router = express.Router();

router.get('/', requireAuth, requireRole(ROLE_GROUPS.ALL_AUTHENTICATED), listNotifications);
router.patch('/read-all', requireAuth, requireRole(ROLE_GROUPS.ALL_AUTHENTICATED), markAllNotificationsRead);
router.patch('/:id/read', requireAuth, requireRole(ROLE_GROUPS.ALL_AUTHENTICATED), markNotificationRead);

module.exports = router;
