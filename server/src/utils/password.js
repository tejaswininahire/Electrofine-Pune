const bcrypt = require('bcryptjs');

const BCRYPT_TARGET_COST = 12;

/**
 * Normalizes PHP's $2y$ bcrypt prefix to $2b$ for Node.js bcryptjs compatibility.
 */
function normalizeBcryptHash(hash) {
  if (typeof hash !== 'string') return '';
  return hash.startsWith('$2y$') ? `$2b$${hash.slice(4)}` : hash;
}

/**
 * Verifies a plaintext password against a stored PHP ($2y$) or Node ($2a$/$2b$) bcrypt hash.
 */
async function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string' || !storedHash) {
    return false;
  }
  const normalized = normalizeBcryptHash(storedHash);
  return bcrypt.compare(plainPassword, normalized);
}

/**
 * Determines whether an existing hash should be transparently upgraded
 * (e.g., legacy $2y$ prefix or cost factor below BCRYPT_TARGET_COST).
 */
function needsHashUpgrade(storedHash) {
  if (typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('$2y$')) return true;
  const match = storedHash.match(/^\$2[aby]\$(\d{2})\$/);
  if (!match) return true;
  return Number(match[1]) < BCRYPT_TARGET_COST;
}

/**
 * Hashes a plaintext password using bcrypt ($2b$12$).
 */
async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_TARGET_COST);
}

module.exports = {
  BCRYPT_TARGET_COST,
  normalizeBcryptHash,
  verifyPassword,
  needsHashUpgrade,
  hashPassword,
};
