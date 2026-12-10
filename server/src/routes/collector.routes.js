const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole, ROLES } = require('../middleware/rbac.middleware');
const {
  getDashboard,
  listPickups,
  patchPickupStatus,
} = require('../controllers/collector.controller');
const {
  generatePickupQr,
  revokePickupQr,
  verifyQr,
} = require('../controllers/qr.controller');

const router = express.Router();

router.use(requireAuth, requireRole([ROLES.COLLECTOR]));

router.get('/dashboard', getDashboard);
router.get('/pickups', listPickups);
router.patch('/pickups/:id/status', patchPickupStatus);
router.post('/pickups/:id/qr', generatePickupQr);
router.delete('/pickups/:id/qr', revokePickupQr);
router.post('/qr/verify', verifyQr);

module.exports = router;
