// @ts-check
// Job 2 decisions: read the "until ..." condition when a rule is captured, and later
// decide which rules have ended, from git and file facts or from the user saying so
// in chat. Pure: facts arrive as functions, the result is a list of status changes
// for the service to apply. Unknown facts never end a rule.
'use strict';

const { CONDITION_KINDS } = require('./conditions');
const { splitSentences } = require('./extract');
const { meaningfulWords } = require('./similarity');
const { CUES } = require('./patterns/cues');

// The clause that says when a rule ends. "before" is left out on purpose: "run lint
// before committing" is a moment, not an end date.
const CONDITION_CLAUSE = /\b(?:until|till|unless|as long as|while)\b\s+(.+?)\s*$/i;

/**
 * @typedef {{id: string, status: import('./types').RecordStatus, reason: string}} StatusChange
 */

/**
 * The expiry part of a new rule. Anything we cannot check is kept as "manual" so the
 * condition is still shown and Claude can judge it.
 * @param {string} text
 * @param {Date} now
 * @returns {import('./types').RecordExpiry}
 */
function parseExpiry(text, now) {
  const match = CONDITION_CLAUSE.exec(text);
  if (!match) return { kind: 'none', arg: null, text: null };
  const clause = match[1].replace(/[.!;]+$/, '');
  for (const condition of CONDITION_KINDS) {
    const parsed = condition.parse(clause, now);
    if (parsed) return parsed;
  }
  return { kind: 'manual', arg: clause, text: `until ${clause}` };
}

/**
 * Rules whose condition is now met according to the facts.
 * @param {import('./types').MemoryRecord[]} records
 * @param {any} facts
 * @param {(kind: string) => boolean} [shouldCheckKind]
 * @returns {StatusChange[]}
 */
function findEndedRules(records, facts, shouldCheckKind = () => true) {
  const changes = [];
  for (const record of records) {
    if (record.status !== 'active' || !shouldCheckKind(record.expires.kind)) continue;
    const condition = CONDITION_KINDS.find((candidate) => candidate.kind === record.expires.kind);
    const result = condition ? condition.check(/** @type {any} */ (record.expires), facts) : null;
    if (result && result.isMet) changes.push({ id: record.id, status: 'expired', reason: result.reason });
  }
  return changes;
}

/** @param {import('./types').RecordExpiry} expires */
function subjectWords(expires) {
  const subject = ['manual', 'date'].includes(expires.kind) ? String(expires.text).replace(/^until\s+/i, '') : String(expires.arg);
  const words = [...meaningfulWords(subject)].filter((word) => !['merg', 'merged', 'branch', 'done', 'finish'].includes(word));
  return words;
}

/**
 * Rules the user just declared finished: "the redesign is merged now".
 * The sentence must name every subject word and use a completion verb.
 * @param {import('./types').MemoryRecord[]} records
 * @param {string} prompt
 * @returns {StatusChange[]}
 */
function findRulesEndedInChat(records, prompt) {
  const sentences = splitSentences(prompt).filter((sentence) => CUES.completion.re.test(sentence) && !CUES.question.re.test(sentence));
  if (!sentences.length) return [];
  const changes = [];
  for (const record of records) {
    if (record.status !== 'active' || record.expires.kind === 'none') continue;
    const words = subjectWords(record.expires);
    const prNumber = record.expires.kind === 'pr-merged' ? `#${record.expires.arg}` : null;
    const saidSentence = sentences.find((sentence) => (prNumber
      ? sentence.includes(prNumber)
      : words.length > 0 && words.every((word) => meaningfulWords(sentence).has(word))));
    if (saidSentence) changes.push({ id: record.id, status: 'expired', reason: `the user said "${saidSentence.slice(0, 120)}"` });
  }
  return changes;
}

module.exports = { parseExpiry, findEndedRules, findRulesEndedInChat };
