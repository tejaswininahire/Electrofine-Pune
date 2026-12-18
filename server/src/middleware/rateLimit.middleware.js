const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many failed login attempts. Please wait 15 minutes and try again.',
    });
  },
});

const registerRateLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, // 30 minutes
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many registration attempts. Please try again later.',
    });
  },
});

const resendIpRateLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, // 30 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many verification requests. Please try again later.',
    });
  },
});

const resendEmailRateLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, // 30 minutes
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `resend:${email}` : `ip:${ipKeyGenerator(req.ip)}`;
  },
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many verification requests for this email. Please try again later.',
    });
  },
});

const forgotPasswordIpRateLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, // 30 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many password reset requests. Please try again later.',
    });
  },
});

const forgotPasswordEmailRateLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, // 30 minutes
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `forgot:${email}` : `ip:${ipKeyGenerator(req.ip)}`;
  },
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many password reset requests for this email. Please try again later.',
    });
  },
});

const resetPasswordIpRateLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, // 30 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many password reset attempts. Please try again later.',
    });
  },
});

const changePasswordRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.user?.user_id ? `pwchg:${req.user.user_id}` : `ip:${ipKeyGenerator(req.ip)}`,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many password change attempts. Please try again later.',
    });
  },
});

const csrfRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many session initialization requests. Please try again later.',
    });
  },
});

const verifyEmailRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many verification attempts. Please try again later.',
    });
  },
});

const authenticatedMutationRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.user?.user_id ? `usr:${req.user.user_id}` : `ip:${ipKeyGenerator(req.ip)}`,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many requests submitted. Please try again later.',
    });
  },
});

const adminStaffRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many staff management requests. Please try again later.',
    });
  },
});

const inquiryRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many inquiries submitted. Please try again later.',
    });
  },
});

const mobileOtpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many OTP requests. Please wait before trying again.',
    });
  },
});

const mobileOtpConfirmLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many OTP verification attempts. Please try again later.',
    });
  },
});

const mobilePhoneChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many mobile number update attempts. Please try again later.',
    });
  },
});

module.exports = {
  loginRateLimiter,
  registerRateLimiter,
  resendIpRateLimiter,
  resendEmailRateLimiter,
  forgotPasswordIpRateLimiter,
  forgotPasswordEmailRateLimiter,
  resetPasswordIpRateLimiter,
  changePasswordRateLimiter,
  adminStaffRateLimiter,
  inquiryRateLimiter,
  csrfRateLimiter,
  verifyEmailRateLimiter,
  authenticatedMutationRateLimiter,
  mobileOtpRequestLimiter,
  mobileOtpConfirmLimiter,
  mobilePhoneChangeLimiter,
};
