const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const { createFeedback } = require('../controllers/feedback.controller');
const { authenticatedMutationRateLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.post(
  '/',
  requireAuth,
  requireRole(ROLE_GROUPS.CUSTOMER),
  authenticatedMutationRateLimiter,
  createFeedback
);

module.exports = router;
