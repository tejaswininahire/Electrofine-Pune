const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const { getProfile, patchProfile } = require('../controllers/profile.controller');
const { authenticatedMutationRateLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.get('/', requireAuth, requireRole(ROLE_GROUPS.ALL_AUTHENTICATED), getProfile);
router.patch(
  '/',
  requireAuth,
  requireRole(ROLE_GROUPS.ALL_AUTHENTICATED),
  authenticatedMutationRateLimiter,
  patchProfile
);

module.exports = router;
