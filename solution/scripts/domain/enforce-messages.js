// @ts-check
// The words Claude reads when a rule is about to be broken: a reminder the first
// time, a deny reason once it keeps happening. The deny names the rule, its reason,
// who set it and how to get unblocked through the user, so a wrong block is cheap to
// undo. Pure text building.
'use strict';

const { describeSource } = require('./render');

/** @param {import('./types').MemoryRecord} record */
function insteadHint(record) {
  if (record.enforce && record.enforce.alt) return `use \`${record.enforce.alt}\` instead`;
  if (record.enforce && record.enforce.tool === 'Edit') return `make the change outside ${record.enforce.glob}, or ask the user first`;
  return 'find another way that keeps the rule, or ask the user';
}

/**
 * @param {import('./types').MemoryRecord} record
 * @param {string} cliCommand
 */
function denyReason(record, cliCommand) {
  if (record.kind === 'lesson') {
    const evidence = record.evidence.length ? ` Last time: ${record.evidence[record.evidence.length - 1].what}.` : '';
    return `Blocked by never-say-it-twice: lesson ${record.id} "${record.text}".${evidence} ` +
      `This command is known to fail in this project, so do this instead: ${insteadHint(record)}. ` +
      `If the project changed, ask the user; they can drop the lesson with: ${cliCommand} forget ${record.id}`;
  }
  return `Blocked by never-say-it-twice: rule ${record.id} "${record.text}". ` +
    `Why: ${record.why || 'not given'}. From: ${describeSource(record)}. ` +
    `Broken ${record.strikes} time(s) before, so it is now enforced. Do this instead: ${insteadHint(record)}. ` +
    `If the rule no longer applies, ask the user; they can end it with: ${cliCommand} expire ${record.id} ` +
    `(or downgrade it to a reminder with: ${cliCommand} unblock ${record.id}; NSIT_ENFORCE=off turns blocking off).`;
}

/**
 * @param {import('./types').MemoryRecord} record
 * @param {boolean} isWarnOnly  True when blocking is switched off for this rule or project.
 */
function reminder(record, isWarnOnly) {
  const next = isWarnOnly ? 'Blocking is switched off, so it is only a reminder.' : 'It was allowed this time; if it keeps happening it will be blocked.';
  return `nsit: this action breaks rule ${record.id} (${record.text}; why: ${record.why || 'not given'}). ${next}`;
}

module.exports = { denyReason, reminder };
