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

const COMPLETION_PROOF_SELECT_COLUMNS = `
  pcp.proof_id AS pcp_proof_id,
  pcp.collector_user_id AS pcp_collector_user_id,
  pcp.collected_weight AS pcp_collected_weight,
  pcp.photo_data_url AS pcp_photo_data_url,
  pcp.signature_data_url AS pcp_signature_data_url,
  pcp.gps_lat AS pcp_gps_lat,
  pcp.gps_lng AS pcp_gps_lng,
  pcp.gps_accuracy AS pcp_gps_accuracy,
  pcp.remarks AS pcp_remarks,
  pcp.captured_at AS pcp_captured_at
`;

function attachCompletionProof(row) {
  if (!row || typeof row !== 'object') return row;
  const {
    pcp_proof_id,
    pcp_collector_user_id,
    pcp_collected_weight,
    pcp_photo_data_url,
    pcp_signature_data_url,
    pcp_gps_lat,
    pcp_gps_lng,
    pcp_gps_accuracy,
    pcp_remarks,
    pcp_captured_at,
    ...rest
  } = row;

  const hasGps =
    pcp_gps_lat !== null &&
    pcp_gps_lat !== undefined &&
    pcp_gps_lng !== null &&
    pcp_gps_lng !== undefined;

  return {
    ...rest,
    completion_proof: pcp_proof_id
      ? {
          proof_id: Number(pcp_proof_id),
          collector_user_id:
            pcp_collector_user_id !== null && pcp_collector_user_id !== undefined
              ? Number(pcp_collector_user_id)
              : null,
          collected_weight: Number(pcp_collected_weight),
          photo_data_url: pcp_photo_data_url,
          signature_data_url: pcp_signature_data_url || null,
          gps: hasGps
            ? {
                lat: Number(pcp_gps_lat),
                lng: Number(pcp_gps_lng),
                accuracy:
                  pcp_gps_accuracy !== null && pcp_gps_accuracy !== undefined
                    ? Number(pcp_gps_accuracy)
                    : null,
              }
            : null,
          remarks: pcp_remarks || '',
          captured_at: pcp_captured_at || null,
        }
      : null,
  };
}

module.exports = {
  formatRequestId,
  formatInquiryId,
  formatNotificationStatus,
  formatNotificationDate,
  COMPLETION_PROOF_SELECT_COLUMNS,
  attachCompletionProof,
};
