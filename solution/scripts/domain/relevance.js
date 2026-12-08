// @ts-check
// Decides which stored rules belong to this moment: the file being edited, the
// command being run, or what the prompt talks about. Global rules are left out
// because they already sit in CLAUDE.md; one layer per rule avoids duplicates.
// Pure. It never marks anything as shown; the caller records that.
'use strict';

const { matchesGlob } = require('./glob');
const { TASK_TAGS } = require('./patterns/tags');
const { sharedWordCount } = require('./similarity');
const { findPathMentions } = require('./scope');

// A rule shown once comes back only after this many further tool calls.
const TOOL_CALLS_BEFORE_REPEAT = 30;

/**
 * @typedef {{filePath?: string|null, command?: string|null, prompt?: string|null}} Moment
 */

/**
 * @param {import('./types').MemoryRecord} record
 * @param {string} filePath
 */
function matchesFile(record, filePath) {
  return record.scope.paths.some((glob) => matchesGlob(filePath, glob));
}

/**
 * @param {import('./types').MemoryRecord} record
 * @param {string} command
 */
function matchesCommand(record, command) {
  return TASK_TAGS.some((tag) => record.scope.tags.includes(tag.name) && tag.bashRe.test(command));
}

/**
 * A prompt hits a rule by a task word, by naming a path inside its scope, or (for
 * lessons and facts) by sharing at least two meaningful words with it.
 * @param {import('./types').MemoryRecord} record
 * @param {string} prompt
 */
function matchesPrompt(record, prompt) {
  if (TASK_TAGS.some((tag) => record.scope.tags.includes(tag.name) && tag.promptRe.test(prompt))) return true;
  if (findPathMentions(prompt).some((mention) => matchesFile(record, mention))) return true;
  const isLearned = record.kind === 'lesson' || record.kind === 'fact';
  return isLearned && sharedWordCount(record.text, prompt) >= 2;
}

/**
 * @param {import('./types').MemoryRecord} record
 * @param {Moment} moment
 */
function matchesMoment(record, moment) {
  if (moment.filePath && matchesFile(record, moment.filePath)) return true;
  if (moment.command && matchesCommand(record, moment.command)) return true;
  return Boolean(moment.prompt && matchesPrompt(record, moment.prompt));
}

/**
 * Active, scoped rules that match the moment and were not shown recently.
 * @param {import('./types').MemoryRecord[]} records
 * @param {Moment} moment
 * @param {{shown: Record<string, number>, toolCalls: number, limit: number, includeGlobal: boolean}} options
 */
function selectRulesForMoment(records, moment, options) {
  return records
    .filter((record) => record.status === 'active')
    .filter((record) => options.includeGlobal || !record.scope.global || record.kind === 'lesson' || record.kind === 'fact')
    .filter((record) => !wasShownRecently(record.id, options.shown, options.toolCalls))
    .filter((record) => matchesMoment(record, moment))
    .slice(0, options.limit);
}

/**
 * @param {string} recordId
 * @param {Record<string, number>} shown
 * @param {number} toolCalls
 */
function wasShownRecently(recordId, shown, toolCalls) {
  return recordId in shown && toolCalls - shown[recordId] < TOOL_CALLS_BEFORE_REPEAT;
}

module.exports = { selectRulesForMoment, matchesMoment, matchesFile, wasShownRecently };
