const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_REGEX = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/**
 * Validates that a YYYY-MM-DD string represents an actual calendar date.
 */
function isValidCalendarDate(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!DATE_REGEX.test(trimmed)) return false;
  const [year, month, day] = trimmed.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Normalizes a date or datetime string to MySQL 'YYYY-MM-DD HH:MM:SS'.
 * Returns null for empty/null values, or undefined for invalid input.
 */
function normalizeValidDateTimeInput(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const match = trimmed.match(DATETIME_REGEX);
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;

  if (hour > 23 || minute > 59 || second > 59) return undefined;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return undefined;
  }

  const pad = (n) => String(n).padStart(2, '0');
  return `${match[1]}-${match[2]}-${match[3]} ${pad(hour)}:${pad(minute)}:${pad(second)}`;
}

/**
 * Escapes MySQL LIKE wildcard characters (\, %, _).
 */
function escapeLikePattern(value) {
  return String(value ?? '').replace(/[\\%_]/g, '\\$&');
}

/**
 * Parses a numeric input while rejecting booleans, null, arrays, and blank strings.
 */
function parseStrictNumber(value) {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'object'
  ) {
    return NaN;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return NaN;
  }
  return Number(value);
}

/**
 * Normalizes Indian 10-digit or international E.164 mobile numbers to E.164 ('+...').
 * Returns null if the phone string is not a valid mobile number.
 */
function normalizePhoneToE164(rawValue) {
  if (typeof rawValue !== 'string') return null;
  const cleaned = rawValue.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return null;

  if (cleaned.startsWith('+')) {
    return /^\+[1-9]\d{6,14}$/.test(cleaned) ? cleaned : null;
  }

  const indianMatch = cleaned.match(/^0?([6-9]\d{9})$/);
  if (indianMatch) {
    return `+91${indianMatch[1]}`;
  }

  return null;
}

/**
 * Masks a phone number while keeping only country code prefix and last 4 digits.
 */
function maskPhoneNumber(phoneValue) {
  const cleaned = String(phoneValue || '').trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '****';
  if (cleaned.length <= 4) return '*'.repeat(cleaned.length);
  const last4 = cleaned.slice(-4);
  if (cleaned.startsWith('+91') && cleaned.length === 13) {
    return `+91 ******${last4}`;
  }
  if (cleaned.startsWith('+1') && cleaned.length === 12) {
    return `+1 ******${last4}`;
  }
  if (cleaned.startsWith('+') && cleaned.length >= 11) {
    const ccLen = Math.min(4, cleaned.length - 10);
    if (ccLen >= 2) {
      return `${cleaned.slice(0, ccLen)} ******${last4}`;
    }
  }
  return `******${last4}`;
}

module.exports = {
  isValidCalendarDate,
  normalizeValidDateTimeInput,
  escapeLikePattern,
  parseStrictNumber,
  normalizePhoneToE164,
  maskPhoneNumber,
};
