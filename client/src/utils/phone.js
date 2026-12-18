export function normalizePhoneToE164(rawValue) {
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

export function maskPhoneNumber(phoneValue) {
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
