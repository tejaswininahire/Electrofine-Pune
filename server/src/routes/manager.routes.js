const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const {
  getDashboard,
  getCollectors,
  listRequests,
  patchRequest,
  resendEmail,
  listFeedback,
  listInquiries,
  patchInquiry,
} = require('../controllers/manager.controller');
const { authenticatedMutationRateLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.use(requireAuth, requireRole(ROLE_GROUPS.MANAGEMENT));

router.get('/dashboard', getDashboard);
router.get('/collectors', getCollectors);
router.get('/requests', listRequests);
router.patch('/requests/:id', patchRequest);
router.post('/requests/:id/resend-email', authenticatedMutationRateLimiter, resendEmail);
router.get('/feedback', listFeedback);
router.get('/inquiries', listInquiries);
router.patch('/inquiries/:id', patchInquiry);

module.exports = router;
