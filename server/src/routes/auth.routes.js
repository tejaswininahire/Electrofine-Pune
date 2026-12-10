const express = require('express');
const {
  getCsrf,
  register,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
  login,
  logout,
  getMe,
} = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const {
  loginRateLimiter,
  registerRateLimiter,
  resendIpRateLimiter,
  resendEmailRateLimiter,
  forgotPasswordIpRateLimiter,
  forgotPasswordEmailRateLimiter,
  resetPasswordIpRateLimiter,
  changePasswordRateLimiter,
} = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.get('/csrf', getCsrf);
router.post('/register', registerRateLimiter, register);
router.post('/verify-email', verifyEmail);
router.post(
  '/resend-verification',
  resendIpRateLimiter,
  resendEmailRateLimiter,
  resendVerification
);
router.post(
  '/forgot-password',
  forgotPasswordIpRateLimiter,
  forgotPasswordEmailRateLimiter,
  forgotPassword
);
router.post('/reset-password', resetPasswordIpRateLimiter, resetPassword);
router.post('/change-password', requireAuth, changePasswordRateLimiter, changePassword);
router.post('/login', loginRateLimiter, login);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, getMe);

module.exports = router;
