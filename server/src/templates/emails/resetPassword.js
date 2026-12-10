const { escapeHtml } = require('../../utils/html');

function buildPasswordResetLink(clientOrigin, token) {
  const base = String(clientOrigin || '').replace(/\/+$/, '');
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

function renderPasswordResetEmail({ firstName, resetUrl, expiryHours = 1 }) {
  const safeName = escapeHtml(firstName || 'User');
  const safeUrl = escapeHtml(resetUrl);

  const subject = 'Electrofine: Password Reset Request';
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.6;max-width:600px;margin:0 auto;">
      <h2 style="color:#2c7a59;margin:0 0 12px;">Electrofine - Password Reset</h2>
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>We received a request to reset your password. Click the button below to choose a new password:</p>
      <p style="margin:24px 0;">
        <a href="${safeUrl}" style="background:#2c7a59;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:600;display:inline-block;">
          Reset Password
        </a>
      </p>
      <p style="font-size:0.9rem;color:#555;">Or copy and paste this link into your browser:<br>${safeUrl}</p>
      <p style="font-size:0.9rem;color:#555;">This link will expire in ${Number(expiryHours)} hour(s). If you did not request this, you can safely ignore this email.</p>
      <p style="color:#2c7a59;font-weight:700;margin-top:24px;">Electrofine Team</p>
    </div>
  `.trim();

  const text = [
    `Electrofine - Password Reset`,
    `Hello ${firstName || 'User'},`,
    '',
    `Reset your password by visiting:`,
    resetUrl,
    '',
    `This link expires in ${Number(expiryHours)} hour(s). If you did not request this, ignore this email.`,
  ].join('\n');

  return { subject, html, text };
}

module.exports = {
  buildPasswordResetLink,
  renderPasswordResetEmail,
};
