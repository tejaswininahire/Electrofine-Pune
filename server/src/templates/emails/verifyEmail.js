const { escapeHtml } = require('../../utils/html');

function buildVerificationLink(clientOrigin, token) {
  const base = String(clientOrigin || '').replace(/\/+$/, '');
  return `${base}/verify-email?token=${encodeURIComponent(token)}`;
}

function renderVerificationEmail({ firstName, verificationUrl, expiryHours = 24 }) {
  const safeName = escapeHtml(firstName || 'User');
  const safeUrl = escapeHtml(verificationUrl);

  const subject = 'Verify Your Electrofine Account';
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.6;max-width:600px;margin:0 auto;">
      <h2 style="color:#2c7a59;margin:0 0 12px;">Welcome to Electrofine!</h2>
      <p>Hi <strong>${safeName}</strong>,</p>
      <p>Please verify your email address to activate your Electrofine account:</p>
      <p style="margin:24px 0;">
        <a href="${safeUrl}" style="background:#2c7a59;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:600;display:inline-block;">
          Verify Email
        </a>
      </p>
      <p style="font-size:0.9rem;color:#555;">Or copy and paste this link into your browser:<br>${safeUrl}</p>
      <p style="font-size:0.9rem;color:#555;">This link expires in ${Number(expiryHours)} hours.</p>
      <p style="color:#2c7a59;font-weight:700;margin-top:24px;">Electrofine Team</p>
    </div>
  `.trim();

  const text = [
    `Welcome to Electrofine!`,
    `Hi ${firstName || 'User'},`,
    '',
    `Please verify your email address by visiting:`,
    verificationUrl,
    '',
    `This link expires in ${Number(expiryHours)} hours.`,
  ].join('\n');

  return { subject, html, text };
}

module.exports = {
  buildVerificationLink,
  renderVerificationEmail,
};
