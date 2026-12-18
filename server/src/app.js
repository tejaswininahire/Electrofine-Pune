const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { env } = require('./config/env');
const { createSessionMiddleware } = require('./config/session');
const { csrfProtection } = require('./middleware/csrf.middleware');
const apiRoutes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const app = express();

// Trust first reverse proxy in production for secure cookies & client IP
if (env.trustProxy) {
  app.set('trust proxy', env.trustProxy);
}

// Security headers
app.use(helmet());

// CORS: strict origin in development; disabled unless explicitly configured in production
const corsOptions = {
  origin: env.clientOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
};

if (env.nodeEnv !== 'production') {
  app.use(cors(corsOptions));
} else if (process.env.CLIENT_ORIGIN || process.env.FRONTEND_URL) {
  app.use(cors(corsOptions));
}

// Body parsers (allow up to 4mb only on collector completion proof upload)
const defaultJsonParser = express.json({ limit: '1mb' });
const proofJsonParser = express.json({ limit: '4mb' });
app.use((req, res, next) => {
  if (req.method === 'POST' && /^\/api\/collector\/pickups\/\d+\/complete$/.test(req.path)) {
    return proofJsonParser(req, res, next);
  }
  return defaultJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Session middleware (MySQL-backed, express-session + express-mysql-session)
app.use(createSessionMiddleware());

// Synchronizer-token CSRF protection & API routes
app.use('/api', csrfProtection, apiRoutes);

// 404 & centralized error handler
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
