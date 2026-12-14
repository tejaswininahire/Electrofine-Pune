const NOTIFICATION_STATUS_LABELS = Object.freeze({
  pending: 'Pending',
  accepted: 'Accepted',
  scheduled: 'Scheduled',
  assigned: 'Assigned',
  in_transit: 'In Transit',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
});

const MONTH_ABBR = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]);

/**
 * Formats a numeric pickup request ID for display without altering internal numeric IDs.
 * Examples: 1 -> "REQ-0001", "669" -> "REQ-0669", 12345 -> "REQ-12345".
 */
function formatRequestId(id) {
  if (id === null || id === undefined) return '—';
  const str = String(id).trim();
  if (!str) return '—';
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0) return str;
  return `REQ-${String(num).padStart(4, '0')}`;
}

/**
 * Formats a numeric public inquiry ID for display without altering internal numeric IDs.
 * Examples: 1 -> "INQ-0001", 12345 -> "INQ-12345".
 */
function formatInquiryId(id) {
  if (id === null || id === undefined) return '—';
  const str = String(id).trim();
  if (!str) return '—';
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0) return str;
  return `INQ-${String(num).padStart(4, '0')}`;
}

/**
 * Formats a pickup status value for human-readable notification copy with a safe fallback.
 */
function formatNotificationStatus(status) {
  const raw = String(status ?? '').trim();
  if (!raw) return 'Updated';
  const mapped = NOTIFICATION_STATUS_LABELS[raw.toLowerCase()];
  if (mapped) return mapped;
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Formats a date string (YYYY-MM-DD or ISO prefix) or Date for notification copy
 * without timezone-related day shifts.
 */
function formatNotificationDate(dateValue) {
  if (dateValue === null || dateValue === undefined) return '';
  if (dateValue instanceof Date) {
    if (Number.isNaN(dateValue.getTime())) return '';
    const month = MONTH_ABBR[dateValue.getUTCMonth()];
    return `${month} ${dateValue.getUTCDate()}, ${dateValue.getUTCFullYear()}`;
  }

  const raw = String(dateValue).trim();
  if (!raw) return '';

  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return raw;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return raw;
  }

  return `${MONTH_ABBR[month - 1]} ${day}, ${year}`;
}

module.exports = {
  formatRequestId,
  formatInquiryId,
  formatNotificationStatus,
  formatNotificationDate,
};
