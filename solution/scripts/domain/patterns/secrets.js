// @ts-check
// The secret patterns that scrub.js removes before anything reaches disk. Data only.
// Examples are written as fragments joined at runtime on purpose: a literal fake key
// in this file would trip the repo's own secret check. Never weaken a pattern here
// to make a test pass; secret safety is not configurable.
'use strict';

/** @typedef {{name: string, re: RegExp, replacement: string, example: string, counterExample: string}} SecretPattern */

const join = (/** @type {string[]} */ ...parts) => parts.join('');

/** @type {SecretPattern[]} */
const SECRET_PATTERNS = [
  {
    name: 'anthropic-or-openai-key',
    re: /sk-(?:ant-)?[\w-]{20,}/g,
    replacement: '[REDACTED]',
    example: join('sk-', 'ant-', 'a'.repeat(24)),
    counterExample: 'sk-short',
  },
  {
    name: 'github-token',
    re: /gh[pousr]_\w{30,}/g,
    replacement: '[REDACTED]',
    example: join('gh', 'p_', 'A1'.repeat(18)),
    counterExample: 'ghp_tooShort',
  },
  {
    name: 'github-fine-grained-token',
    re: /github_pat_\w{30,}/g,
    replacement: '[REDACTED]',
    example: join('github', '_pat_', 'b'.repeat(32)),
    counterExample: 'github_pat_x',
  },
  {
    name: 'npm-token',
    re: /npm_\w{30,}/g,
    replacement: '[REDACTED]',
    example: join('npm', '_', 'c'.repeat(32)),
    counterExample: 'npm_test',
  },
  {
    name: 'aws-access-key',
    re: /AKIA[0-9A-Z]{16}/g,
    replacement: '[REDACTED]',
    example: join('AK', 'IA', 'ABCDEFGHIJKLMNOP'),
    counterExample: 'AKIA-not-a-key',
  },
  {
    name: 'slack-token',
    re: /xox[abprs]-[\w-]{10,}/g,
    replacement: '[REDACTED]',
    example: join('xo', 'xb-', '1234567890-abc'),
    counterExample: 'xoxo hugs',
  },
  {
    name: 'private-key-block',
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END[^\n]*|$)/g,
    replacement: '[REDACTED]',
    example: join('-----BEGIN ', 'RSA PRIVATE', ' KEY-----\nabc\n-----END RSA PRIVATE KEY-----'),
    counterExample: 'BEGIN of the story',
  },
  {
    name: 'url-credentials',
    re: /([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi,
    replacement: '$1[REDACTED]@',
    example: join('https://', 'deploy:hunter2', '@example.com/repo.git'),
    counterExample: 'https://example.com/a:b',
  },
  {
    name: 'bearer-token',
    re: /\b[Bb]earer\s+[\w.~+/-]{20,}=*/g,
    replacement: 'Bearer [REDACTED]',
    example: join('Bear', 'er ', 'abcdefghijklmnopqrstuvwxyz'),
    counterExample: 'bearer of bad news',
  },
  {
    name: 'jwt',
    re: /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g,
    replacement: '[REDACTED]',
    example: join('ey', 'JhbGciOiJIUzI1NiJ9', '.eyJzdWIiOiIxIn0.c2lnbmF0dXJl'),
    counterExample: 'eyJust a word',
  },
  {
    // "token=abc123" or "password: hunter2". The value is replaced, the key name kept,
    // so the sentence still reads. "author: Ana" does not match: "auth" must be followed
    // directly by the separator.
    name: 'assignment',
    re: /\b(api[_-]?key|token|secret|passw(?:or)?d|pwd|auth)\s*[:=]\s*(?!\[REDACTED\])[^\s,;'"`]+/gi,
    replacement: '$1=[REDACTED]',
    example: join('tok', 'en=', 'abc123'),
    counterExample: 'author: Ana',
  },
];

module.exports = { SECRET_PATTERNS };
