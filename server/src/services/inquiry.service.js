const { pool } = require('../config/db');

async function createPublicInquiry(input, deps = {}) {
  const queryFn = typeof deps.queryFn === 'function' ? deps.queryFn : pool.query.bind(pool);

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

  return {
    inquiry_id: result.insertId,
  };
}

module.exports = {
  createPublicInquiry,
};
