/**
 * Formats a numeric pickup request ID for display without altering internal numeric IDs.
 * Examples: 1 -> "REQ-0001", "669" -> "REQ-0669", 12345 -> "REQ-12345".
 */
export function formatRequestId(id) {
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
export function formatInquiryId(id) {
  if (id === null || id === undefined) return '—';
  const str = String(id).trim();
  if (!str) return '—';
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0) return str;
  return `INQ-${String(num).padStart(4, '0')}`;
}
