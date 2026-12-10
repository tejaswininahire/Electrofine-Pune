const { escapeHtml } = require('../../utils/html');

function renderPickupScheduleEmail({ request, overrides = {} }) {
  const requestId = request.request_id;
  const name = request.name || 'Customer';
  const wasteType = request.waste_type || 'e-waste';
  const quantity = request.quantity !== null && request.quantity !== undefined ? String(request.quantity) : '0';
  const status = overrides.status || request.status || 'scheduled';
  const scheduledDate = overrides.scheduled_date ?? request.scheduled_date ?? '';
  const driverName = overrides.driver_name ?? request.driver_name ?? '';
  const vehicleNumber = overrides.vehicle_number ?? request.vehicle_number ?? '';
  const assignedTo = overrides.assigned_to ?? request.assigned_to ?? '';
  const adminNotes = overrides.admin_notes ?? request.admin_notes ?? '';
  const address = request.address || '';

  const safeName = escapeHtml(name);
  const safeWaste = escapeHtml(wasteType);
  const safeQty = escapeHtml(quantity);
  const safeStatus = escapeHtml(status);
  const safeAddress = escapeHtml(address).replace(/\n/g, '<br>');

  const subject = `Electrofine: Pickup request (#${requestId}) update - ${status}`;

  const optionalHtml = [
    scheduledDate
      ? `<p><strong>Scheduled Date/Time:</strong> ${escapeHtml(String(scheduledDate))}</p>`
      : '',
    driverName
      ? `<p><strong>Driver:</strong> ${escapeHtml(String(driverName))}</p>`
      : '',
    vehicleNumber
      ? `<p><strong>Vehicle:</strong> ${escapeHtml(String(vehicleNumber))}</p>`
      : '',
    assignedTo
      ? `<p><strong>Assigned Collector:</strong> ${escapeHtml(String(assignedTo))}</p>`
      : '',
    adminNotes
      ? `<p><strong>Notes:</strong><br>${escapeHtml(String(adminNotes)).replace(/\n/g, '<br>')}</p>`
      : '',
  ]
    .filter(Boolean)
    .join('\n      ');

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.6;max-width:600px;margin:0 auto;">
      <h2 style="color:#2c7a59;margin:0 0 12px;">Electrofine — Pickup Update</h2>
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>Your pickup request (ID: <strong>#${escapeHtml(String(requestId))}</strong>) for <strong>${safeWaste}</strong> (${safeQty} kg) has been updated to <strong>${safeStatus}</strong>.</p>
      ${optionalHtml}
      ${address ? `<p><strong>Pickup Address:</strong><br>${safeAddress}</p>` : ''}
      <hr style="border:none;height:1px;background:#eee;margin:18px 0;" />
      <p style="font-size:0.9rem;color:#555;">If you need to reschedule or have questions, please contact our support team.</p>
      <p style="color:#2c7a59;font-weight:700;margin-top:20px;">Thank you,<br>Electrofine Team</p>
    </div>
  `.trim();

  const text = [
    `Electrofine - Pickup Update`,
    `Hello ${name},`,
    '',
    `Your pickup request (#${requestId}) for ${wasteType} (${quantity} kg) is now '${status}'.`,
    scheduledDate ? `Scheduled Date/Time: ${scheduledDate}` : null,
    driverName ? `Driver: ${driverName}` : null,
    vehicleNumber ? `Vehicle: ${vehicleNumber}` : null,
    assignedTo ? `Assigned Collector: ${assignedTo}` : null,
    adminNotes ? `Notes: ${adminNotes}` : null,
    address ? `Pickup Address: ${address}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return { subject, html, text };
}

module.exports = {
  renderPickupScheduleEmail,
};
