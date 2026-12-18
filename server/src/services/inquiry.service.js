const { pool } = require('../config/db');
const { formatInquiryId } = require('../utils/formatters');

async function createPublicInquiry(input, deps = {}) {
  const queryFn = typeof deps.queryFn === 'function' ? deps.queryFn : pool.query.bind(pool);
  const notifyQueryFn =
    typeof deps.notifyQueryFn === 'function'
      ? deps.notifyQueryFn
      : typeof deps.queryFn === 'function'
        ? null
        : pool.query.bind(pool);

  const [result] = await queryFn(
    `INSERT INTO public_inquiries (
       full_name, phone, email, address, waste_type, message, status, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'new', NOW())`,
    [
      input.full_name,
      input.phone,
      input.email || null,
      input.address,
      input.waste_type,
      input.message,
    ]
  );

  const inquiryId = result.insertId;

  if (notifyQueryFn && inquiryId) {
    try {
      await notifyQueryFn(
        `INSERT INTO notifications (
           recipient_user_id, title, message, type, is_read, is_for_admin, related_type, related_id, created_at
         ) VALUES (NULL, ?, ?, 'public_inquiry', 0, 1, 'public_inquiry', ?, NOW())`,
        [
          `New Public Inquiry (${formatInquiryId(inquiryId)})`,
          'A new public e-waste inquiry has been submitted via the contact form.',
          inquiryId,
        ]
      );
    } catch (err) {
      // Preserve public inquiry submission even if notification insert fails
      console.error('[PublicInquiry] Failed to create staff notification:', err.code || err.message);
    }
  }

  return {
    inquiry_id: inquiryId,
  };
}

module.exports = {
  createPublicInquiry,
};
