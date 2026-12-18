const express = require('express');
const {
  getCsrf,
  register,
  verifyEmail,
  resendVerification,
  getMobileSession,
  requestMobileOtp,
  reportMobileOtpFailure,
  confirmMobileOtp,
  changeMobilePhone,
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
  csrfRateLimiter,
  verifyEmailRateLimiter,
  mobileOtpRequestLimiter,
  mobileOtpConfirmLimiter,
  mobilePhoneChangeLimiter,
} = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.get('/csrf', csrfRateLimiter, getCsrf);
router.post('/register', registerRateLimiter, register);
router.post('/verify-email', verifyEmailRateLimiter, verifyEmail);
router.post(
  '/resend-verification',
  resendIpRateLimiter,
  resendEmailRateLimiter,
  resendVerification
);
router.post('/verify-mobile/session', getMobileSession);
router.post('/verify-mobile/request-otp', mobileOtpRequestLimiter, requestMobileOtp);
router.post('/verify-mobile/failed-attempt', mobileOtpConfirmLimiter, reportMobileOtpFailure);
router.post('/verify-mobile/confirm', mobileOtpConfirmLimiter, confirmMobileOtp);
router.patch('/verify-mobile/phone', mobilePhoneChangeLimiter, changeMobilePhone);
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
