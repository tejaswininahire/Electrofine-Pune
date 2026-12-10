const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const { createFeedback } = require('../controllers/feedback.controller');

const router = express.Router();

router.post('/', requireAuth, requireRole(ROLE_GROUPS.CUSTOMER), createFeedback);

module.exports = router;
