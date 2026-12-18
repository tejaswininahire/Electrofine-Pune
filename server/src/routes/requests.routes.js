const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const { createRequest, getMyRequests } = require('../controllers/requests.controller');
const { authenticatedMutationRateLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.post(
  '/',
  requireAuth,
  requireRole(ROLE_GROUPS.CUSTOMER),
  authenticatedMutationRateLimiter,
  createRequest
);
router.get('/mine', requireAuth, requireRole(ROLE_GROUPS.CUSTOMER), getMyRequests);

module.exports = router;
