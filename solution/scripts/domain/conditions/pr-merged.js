// @ts-check
// Condition "until PR #123 is merged". Merge and squash commit titles carry the PR
// number, so a commit on the default branch mentioning "#123" means it landed. Pure.
'use strict';

const PHRASE = /#(\d+)[^#]*\b(merged|lands?|landed|is in)\b/i;

/** @param {string} clause */
function parse(clause) {
  const match = PHRASE.exec(clause);
  return match ? { kind: 'pr-merged', arg: match[1], text: `until ${clause}` } : null;
}

/**
 * @param {import('../types').RecordExpiry} expires
 * @param {any} facts
 */
function check(expires, facts) {
  const commits = facts.commitsMentioningPr(String(expires.arg)) || [];
  return commits.length ? { isMet: true, reason: `PR #${expires.arg} landed in commit ${commits[0]}` } : null;
}

module.exports = { kind: 'pr-merged', parse, check };
