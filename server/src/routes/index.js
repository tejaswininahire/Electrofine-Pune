const express = require('express');
const { env } = require('../config/env');
const { checkDatabaseConnection } = require('../config/db');
const authRoutes = require('./auth.routes');
const dashboardRoutes = require('./dashboard.routes');
const requestsRoutes = require('./requests.routes');
const notificationsRoutes = require('./notifications.routes');
const feedbackRoutes = require('./feedback.routes');
const profileRoutes = require('./profile.routes');
const collectorRoutes = require('./collector.routes');
const managerRoutes = require('./manager.routes');
const adminRoutes = require('./admin.routes');
const inquiriesRoutes = require('./inquiries.routes');

const router = express.Router();

/**
 * GET /api/health
 * Reports API and MySQL pool connectivity without exposing secrets.
 */
router.get('/health', async (req, res, next) => {
  try {
    const checkDb = req.app.locals.healthCheckDb || checkDatabaseConnection;
    const nodeEnv = req.app.locals.healthNodeEnv || env.nodeEnv;
    const dbStatus = await checkDb();
    const isHealthy = dbStatus.connected === true;

    const payload = {
      status: isHealthy ? 'ok' : 'degraded',
      service: 'electrofine-api',
      environment: nodeEnv,
      database: isHealthy ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    };

    if (!isHealthy) {
      console.error(
        '[Health] Database connectivity degraded:',
        dbStatus.errorCode || 'UNKNOWN',
        dbStatus.missingVars ? `(missing: ${dbStatus.missingVars.join(', ')})` : ''
      );
      if (nodeEnv !== 'production') {
        payload.databaseError = dbStatus.errorCode;
        if (dbStatus.missingVars) {
          payload.missingEnvVars = dbStatus.missingVars;
        }
      }
    }

    res.status(isHealthy ? 200 : 503).json(payload);
  } catch (err) {
    next(err);
  }
});

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/requests', requestsRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/feedback', feedbackRoutes);
router.use('/profile', profileRoutes);
router.use('/collector', collectorRoutes);
router.use('/manager', managerRoutes);
router.use('/admin', adminRoutes);
router.use('/inquiries', inquiriesRoutes);

module.exports = router;
