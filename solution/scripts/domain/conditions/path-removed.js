// @ts-check
// Condition "until src/old is removed". Ends once the path is gone. Pure.
'use strict';

const PHRASE = /^`?([\w.@/-]*[/.][\w.@/-]*)`?\s+(?:is|gets|has been|was)\s+(?:removed|deleted|gone)\b/i;

/** @param {string} clause */
function parse(clause) {
  const match = PHRASE.exec(clause);
  return match ? { kind: 'path-removed', arg: match[1].replace(/\/+$/, ''), text: `until ${clause}` } : null;
}

/**
 * @param {import('../types').RecordExpiry} expires
 * @param {any} facts
 */
function check(expires, facts) {
  return facts.pathExists(String(expires.arg)) ? null : { isMet: true, reason: `${expires.arg} no longer exists` };
}

module.exports = { kind: 'path-removed', parse, check };
