// @ts-check
// Use case for job 4: learn how the project really works from what went wrong. A
// failed command is remembered for the session; when a different command with the
// same intent then works, a lesson is saved that blocks the failing one next time.
// A user correction ("no, tests need DOCKER=1") is saved as a lesson too. It must
// never store a tool's output, only the first error line, which the store scrubs.
'use strict';

const failures = require('../domain/failures');
const { isShellTool } = require('../domain/enforce-rules');
const { findCorrection } = require('../domain/conversation');
const { receiptFor } = require('../domain/receipts');
const { renderInjection } = require('../domain/render');
const { buildRecord, saveRecords } = require('./capture');

const NOT_SUCCESS = /^Exit code [1-9]\d*/i;

/** @param {import('../domain/types').HookContext} hookContext @param {string} errorText */
function noteFailure(hookContext, errorText) {
  const command = String((hookContext.input.tool_input || {}).command || '');
  if (!command) return null;
  const failure = {
    command: command.slice(0, 200),
    normalized: failures.normalizeCommand(command),
    errorLine: failures.firstErrorLine(errorText),
    atCall: hookContext.session.toolCalls,
  };
  hookContext.session.failures = failures.rememberFailure(hookContext.session.failures, failure);
  hookContext.session.lastFailureLine = `${failure.normalized}: ${failure.errorLine}`;
  if (!failures.keepsFailing(hookContext.session.failures, failure)) return null;
  const fact = failures.factFromRepeatedFailure(failure);
  const record = buildRecord(hookContext, { ...fact, kind: 'fact', quote: failure.command, via: 'tool-failure', who: 'observed' }, {
    evidence: [{ at: hookContext.clock.now().toISOString(), what: `${failure.command} failed: ${failure.errorLine}` }],
  });
  const [outcome] = saveRecords(hookContext, [record], { hasReplacementCue: false, isRestatement: false });
  return { contexts: [receiptFor(outcome, hookContext.cliCommand)] };
}

/** PostToolUseFailure step. */
function rememberFailedCommand(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const input = hookContext.input;
  if (!isShellTool(input.tool_name) || input.is_interrupt) return null;
  return noteFailure(hookContext, String(input.error || ''));
}

/** PostToolUse step: a Bash success may fix an earlier failure; a non-zero exit is a failure. */
function learnFromFix(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const input = hookContext.input;
  if (!isShellTool(input.tool_name)) return null;
  if (typeof input.tool_response === 'string' && NOT_SUCCESS.test(input.tool_response)) return noteFailure(hookContext, input.tool_response);
  const command = String((input.tool_input || {}).command || '');
  const fixed = failures.findFixedFailure(hookContext.session.failures, command, hookContext.session.toolCalls);
  if (!fixed) return null;
  hookContext.session.failures = hookContext.session.failures.filter((failure) => failure !== fixed && failure.normalized !== fixed.normalized);
  const lesson = failures.lessonFromFix(fixed, command);
  const record = buildRecord(hookContext, { text: lesson.text, why: lesson.why, kind: 'lesson', quote: `${fixed.command} -> ${command}`, via: 'tool-failure', who: 'observed' }, {
    enforce: lesson.enforce,
    strikes: 2,
    evidence: [{ at: hookContext.clock.now().toISOString(), what: `${fixed.command} failed: ${fixed.errorLine}` }],
  });
  const [outcome] = saveRecords(hookContext, [record], { hasReplacementCue: false, isRestatement: false });
  return { contexts: [`${receiptFor(outcome, hookContext.cliCommand)} Next time \`${fixed.normalized}\` is blocked with this advice.`] };
}

/** UserPromptSubmit step: "no, tests need DOCKER=1 set" becomes a lesson. */
function captureCorrection(/** @type {import('../domain/types').HookContext} */ hookContext) {
  if (hookContext.capturedRecordIds.size) return null;
  const correction = findCorrection(String(hookContext.input.prompt || ''));
  if (!correction) return null;
  const lastFailure = hookContext.session.lastFailureLine;
  const record = buildRecord(hookContext, { ...correction, kind: 'lesson', quote: String(hookContext.input.prompt).slice(0, 300), via: 'chat-correction' }, {
    evidence: lastFailure ? [{ at: hookContext.clock.now().toISOString(), what: lastFailure }] : [],
  });
  const [outcome] = saveRecords(hookContext, [record], { hasReplacementCue: false, isRestatement: false });
  hookContext.capturedRecordIds.add(outcome.record.id);
  return { contexts: [receiptFor(outcome, hookContext.cliCommand)] };
}

/** SessionStart step: the known pitfalls, short enough to always be worth it. */
function briefKnownPitfalls(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const lessons = hookContext.store.loadRecords().filter((record) => record.status === 'active' && (record.kind === 'lesson' || record.kind === 'fact'));
  const text = renderInjection(lessons.slice(-hookContext.settings.lessonsAtStart), {
    maxRules: hookContext.settings.lessonsAtStart,
    maxChars: hookContext.settings.sessionStartChars,
    heading: 'nsit: known pitfalls in this project (learned from earlier failures and corrections):',
  });
  return text ? { contexts: [text] } : null;
}

module.exports = { rememberFailedCommand, learnFromFix, captureCorrection, briefKnownPitfalls };
