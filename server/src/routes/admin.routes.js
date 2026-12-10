const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const { adminStaffRateLimiter } = require('../middleware/rateLimit.middleware');
const {
  getActivityLogs,
  getStaff,
  postStaff,
  postResendStaffSetup,
} = require('../controllers/admin.controller');

const router = express.Router();

router.use(requireAuth, requireRole(ROLE_GROUPS.ADMIN));

router.get('/activity-logs', getActivityLogs);
router.get('/staff', getStaff);
router.post('/staff', adminStaffRateLimiter, postStaff);
router.post('/staff/:id/resend-setup', adminStaffRateLimiter, postResendStaffSetup);

module.exports = router;
