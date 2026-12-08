// @ts-check
// Condition "until we upgrade to react 19". Reads the major version from the
// package.json dependency range. JavaScript projects only; other ecosystems stay
// active until the user ends the rule in chat. Pure.
'use strict';

const PHRASE = /^we\s+(?:upgrade|move|migrate|switch)\s+to\s+([@\w/.-]+?)\s*v?(\d+)\b/i;

/** @param {string} clause */
function parse(clause) {
  const match = PHRASE.exec(clause);
  return match ? { kind: 'version', arg: `${match[1]}@${match[2]}`, text: `until ${clause}` } : null;
}

/**
 * @param {import('../types').RecordExpiry} expires
 * @param {any} facts
 */
function check(expires, facts) {
  const separator = String(expires.arg).lastIndexOf('@');
  const packageName = String(expires.arg).slice(0, separator);
  const wantedMajor = Number(String(expires.arg).slice(separator + 1));
  const currentMajor = facts.packageMajorVersion(packageName);
  if (currentMajor === null || currentMajor < wantedMajor) return null;
  return { isMet: true, reason: `package.json now has ${packageName} ${currentMajor}` };
}

module.exports = { kind: 'version', parse, check };
