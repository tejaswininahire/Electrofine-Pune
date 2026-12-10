const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLE_GROUPS } = require('../middleware/rbac.middleware');
const { getUserDashboard } = require('../controllers/dashboard.controller');

const router = express.Router();

router.get('/user', requireAuth, requireRole(ROLE_GROUPS.CUSTOMER), getUserDashboard);

module.exports = router;
