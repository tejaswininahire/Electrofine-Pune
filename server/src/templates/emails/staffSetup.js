const { escapeHtml } = require('../../utils/html');
const { buildPasswordResetLink } = require('./resetPassword');

function renderStaffSetupEmail({ firstName, role, setupUrl, expiryHours = 1 }) {
  const safeName = escapeHtml(firstName || 'Team Member');
  const safeRole = escapeHtml(role || 'staff');
  const safeUrl = escapeHtml(setupUrl);

  const subject = 'Electrofine: Set Up Your Staff Account Password';
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.6;max-width:600px;margin:0 auto;">
      <h2 style="color:#2c7a59;margin:0 0 12px;">Welcome to Electrofine</h2>
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>A staff account has been created for you with the role of <strong>${safeRole}</strong>.</p>
      <p>Please set your password using the secure link below before signing in:</p>
      <p style="margin:24px 0;">
        <a href="${safeUrl}" style="background:#2c7a59;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:600;display:inline-block;">
          Set Your Password
        </a>
      </p>
      <p style="font-size:0.9rem;color:#555;">Or copy and paste this link into your browser:<br>${safeUrl}</p>
      <p style="font-size:0.9rem;color:#555;">This link will expire in ${Number(expiryHours)} hour(s). If you need a new link, ask an administrator to resend your setup invitation.</p>
      <p style="color:#2c7a59;font-weight:700;margin-top:24px;">Electrofine Team</p>
    </div>
  `.trim();

  const text = [
    'Welcome to Electrofine',
    `Hello ${firstName || 'Team Member'},`,
    '',
    `A staff account has been created for you with the role of ${role || 'staff'}.`,
    'Set your password by visiting:',
    setupUrl,
    '',
    `This link expires in ${Number(expiryHours)} hour(s).`,
  ].join('\n');

  return { subject, html, text };
}

module.exports = {
  buildStaffSetupLink: buildPasswordResetLink,
  renderStaffSetupEmail,
};
