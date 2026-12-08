// @ts-check
// Condition "until src/new/router.ts exists". Ends once the path is there. Pure.
'use strict';

const PHRASE = /^`?([\w.@/-]*[/.][\w.@/-]*)`?\s+(?:exists|is added|is created|lands)\b/i;

/** @param {string} clause */
function parse(clause) {
  const match = PHRASE.exec(clause);
  return match ? { kind: 'path-exists', arg: match[1].replace(/\/+$/, ''), text: `until ${clause}` } : null;
}

/**
 * @param {import('../types').RecordExpiry} expires
 * @param {any} facts
 */
function check(expires, facts) {
  return facts.pathExists(String(expires.arg)) ? { isMet: true, reason: `${expires.arg} now exists` } : null;
}

module.exports = { kind: 'path-exists', parse, check };
