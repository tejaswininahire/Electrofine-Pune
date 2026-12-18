const { escapeHtml } = require('../../utils/html');

function buildVerificationLink(clientOrigin, token) {
  const base = String(clientOrigin || '').replace(/\/+$/, '');
  return `${base}/verify-email?token=${encodeURIComponent(token)}`;
}

function renderVerificationEmail({ firstName, verificationUrl, expiryHours = 24 }) {
  const safeName = escapeHtml(firstName || 'User');
  const safeUrl = escapeHtml(verificationUrl);
  const safeExpiry = Number(expiryHours) || 24;

  const subject = 'Verify Your Electrofine Account';
  const html = `
<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f7f5;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f7f5;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #d9e5de;">
            <tr>
              <td style="background-color:#1f6e4c;padding:20px 24px;">
                <h1 style="margin:0;font-size:20px;line-height:1.3;color:#ffffff;">Electrofine Recycling Pvt. Ltd.</h1>
                <p style="margin:4px 0 0;font-size:13px;color:#d1fae5;">Authorized E-Waste Management Portal</p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;font-size:15px;line-height:1.6;color:#1e293b;">
                <h2 style="margin:0 0 12px;font-size:18px;color:#1f6e4c;">Welcome to Electrofine!</h2>
                <p style="margin:0 0 12px;">Hi <strong>${safeName}</strong>,</p>
                <p style="margin:0 0 18px;">
                  Thank you for registering with Electrofine. Please verify your email address to activate your account and sign in:
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                  <tr>
                    <td align="center" bgcolor="#1f6e4c" style="border-radius:6px;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:6px;">
                        Verify Email
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 10px;font-size:13px;color:#475569;">
                  If the button above does not work, copy and paste this verification link into your browser:
                </p>
                <p style="margin:0 0 16px;font-size:13px;word-break:break-all;color:#1f6e4c;">
                  ${safeUrl}
                </p>
                <p style="margin:0 0 14px;font-size:13px;color:#475569;">
                  This verification link will expire in <strong>${safeExpiry} hours</strong> and can only be used once.
                </p>
                <hr style="border:none;border-top:1px solid #e2e8f0;margin:18px 0;" />
                <p style="margin:0;font-size:12px;color:#64748b;">
                  Security Notice: If you did not create an Electrofine account using this email address, you can safely ignore this message. Your account will not be activated without verification.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color:#f8fafc;padding:14px 24px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
                Electrofine Recycling Pvt. Ltd. · Authorized E-Waste Management
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
  `.trim();

  const text = [
    'Electrofine Recycling Pvt. Ltd. — Welcome to Electrofine!',
    '',
    `Hi ${firstName || 'User'},`,
    '',
    'Thank you for registering with Electrofine. Please verify your email address by visiting the link below:',
    verificationUrl,
    '',
    `This verification link expires in ${safeExpiry} hours and can only be used once.`,
    '',
    'Security Notice: If you did not create an Electrofine account, you can safely ignore this email.',
  ].join('\n');

  return { subject, html, text };
}

module.exports = {
  buildVerificationLink,
  renderVerificationEmail,
};
