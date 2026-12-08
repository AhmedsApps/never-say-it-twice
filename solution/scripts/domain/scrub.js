// @ts-check
// Removes secrets from text and from whole records. The store calls this on every
// write, which makes it the plugin's single choke point for secret safety.
// Pure: no I/O. It must never return text that still matches a secret pattern.
'use strict';

const { SECRET_PATTERNS } = require('./patterns/secrets');

// A long run of key-like characters that mixes upper case, lower case and digits is
// probably a generated secret even when no known prefix matches. A 40-char hex git
// sha is the common false positive, so plain lowercase hex is let through.
// Matches: "Zx9aQ...32+ chars". Does not match: "9f8e7d6c..." (hex sha), "src/legacy/Cart.tsx".
const HIGH_ENTROPY_TOKEN = /[A-Za-z0-9+/=_-]{32,}/g;

/** @param {string} token */
function looksGenerated(token) {
  if (/^[0-9a-f]+$/.test(token)) return false;
  const hasUpper = /[A-Z]/.test(token);
  const hasLower = /[a-z]/.test(token);
  const hasDigit = /[0-9]/.test(token);
  return hasUpper && hasLower && hasDigit;
}

/**
 * Replaces every secret-looking part of the text.
 * @param {string} text
 * @returns {string}
 */
function scrubText(text) {
  let cleaned = String(text);
  for (const pattern of SECRET_PATTERNS) {
    cleaned = cleaned.replace(pattern.re, pattern.replacement);
  }
  return cleaned.replace(HIGH_ENTROPY_TOKEN, (token) => (looksGenerated(token) ? '[REDACTED]' : token));
}

/**
 * True when the text still holds something that looks like a secret.
 * Used after scrubbing as a second line of defence.
 * @param {string} text
 */
function containsSecret(text) {
  const value = String(text);
  for (const pattern of SECRET_PATTERNS) {
    pattern.re.lastIndex = 0;
    const found = pattern.re.test(value);
    pattern.re.lastIndex = 0;
    if (found) return true;
  }
  const tokens = value.match(HIGH_ENTROPY_TOKEN) || [];
  return tokens.some(looksGenerated);
}

/**
 * Returns a deep copy with every string scrubbed. Keys are kept as they are.
 * @template T
 * @param {T} value
 * @returns {T}
 */
function scrubDeep(value) {
  if (typeof value === 'string') return /** @type {any} */ (scrubText(value));
  if (Array.isArray(value)) return /** @type {any} */ (value.map(scrubDeep));
  if (value && typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const copy = {};
    for (const [key, inner] of Object.entries(value)) copy[key] = scrubDeep(inner);
    return /** @type {any} */ (copy);
  }
  return value;
}

/**
 * True when any string inside the value still looks like a secret.
 * @param {unknown} value
 * @returns {boolean}
 */
function deepContainsSecret(value) {
  if (typeof value === 'string') return containsSecret(value);
  if (Array.isArray(value)) return value.some(deepContainsSecret);
  if (value && typeof value === 'object') return Object.values(value).some(deepContainsSecret);
  return false;
}

module.exports = { scrubText, containsSecret, scrubDeep, deepContainsSecret };
