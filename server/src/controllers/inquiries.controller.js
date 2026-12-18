const { createPublicInquiry } = require('../services/inquiry.service');

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function submitPublicInquiry(req, res, next) {
  try {
    const body = req.body || {};

    // Silent honeypot spam check (bots filling hidden "website" field do not touch DB)
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      return res.status(201).json({
        status: 'success',
        message: 'Thank you. Your inquiry has been received.',
      });
    }

    const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const waste_type = typeof body.waste_type === 'string' ? body.waste_type.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    const errors = [];
    if (!full_name || full_name.length > 120) {
      errors.push('Full name is required (max 120 characters)');
    }
    if (!phone || !PHONE_REGEX.test(phone)) {
      errors.push('Valid phone number is required');
    }
    if (rawEmail && (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 255)) {
      errors.push('Please enter a valid email address');
    }
    if (!address || address.length > 1000) {
      errors.push('Address or location is required (max 1000 characters)');
    }
    if (!waste_type || waste_type.length > 100) {
      errors.push('E-waste type is required (max 100 characters)');
    }
    if (!message || message.length > 2000) {
      errors.push('Message or description is required (max 2000 characters)');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const deps = req.app.locals.inquiryDeps || {};
    const result = await createPublicInquiry(
      {
        full_name,
        phone,
        email: rawEmail || null,
        address,
        waste_type,
        message,
      },
      deps
    );

    return res.status(201).json({
      status: 'success',
      message: 'Your inquiry has been submitted. Our team will contact you shortly.',
      inquiry_id: result.inquiry_id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  submitPublicInquiry,
};
