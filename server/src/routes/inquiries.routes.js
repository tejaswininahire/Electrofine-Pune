const express = require('express');
const { inquiryRateLimiter } = require('../middleware/rateLimit.middleware');
const { submitPublicInquiry } = require('../controllers/inquiries.controller');

const router = express.Router();

router.post('/', inquiryRateLimiter, submitPublicInquiry);

module.exports = router;
