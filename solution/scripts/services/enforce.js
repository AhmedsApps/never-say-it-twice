// @ts-check
// Use case for job 6: check a tool call against the enforceable rules, count the
// strike, and answer with a reminder or a deny. It must never deny anything when the
// enforce setting is off, and never for expired or stale rules.
'use strict';

const { decide } = require('../domain/enforce-rules');
const { denyReason, reminder } = require('../domain/enforce-messages');
const { toolFilePath } = require('./surface');
const { refreshViews } = require('./views');

const VIOLATIONS_KEPT = 20;

/** @param {import('../domain/types').HookContext} hookContext */
function describeToolCall(hookContext) {
  const toolName = String(hookContext.input.tool_name || '');
  const toolInput = hookContext.input.tool_input || {};
  if (toolInput.command) return { toolName, filePath: null, command: String(toolInput.command) };
  return { toolName, filePath: toolFilePath(hookContext), command: null };
}

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string} recordId
 * @param {string} action
 */
function recordStrike(hookContext, recordId, action) {
  const violation = { at: hookContext.clock.now().toISOString(), session: hookContext.sessionId, action: action.slice(0, 160) };
  hookContext.store.updateRecords((records) => records.map((record) => (record.id === recordId
    ? { ...record, strikes: record.strikes + 1, violations: [...record.violations, violation].slice(-VIOLATIONS_KEPT) }
    : record)));
  // MEMORY.md shows the strike count, so it must be redrawn like after any other write.
  refreshViews(hookContext);
}

/**
 * PreToolUse step.
 * @param {import('../domain/types').HookContext} hookContext
 * @returns {import('../domain/types').StepOutput|null}
 */
function enforceRules(hookContext) {
  const toolCall = describeToolCall(hookContext);
  const decision = decide(hookContext.store.loadRecords(), toolCall, hookContext.settings);
  const record = decision.record;
  if (decision.verdict === 'allow' || !record) return null;
  recordStrike(hookContext, record.id, `${toolCall.toolName} ${toolCall.command || toolCall.filePath || ''}`);
  // The rule is already in front of Claude now, so the scoped reminder can skip it.
  hookContext.session.shown[record.id] = hookContext.session.toolCalls;
  if (decision.verdict === 'deny') return { denyReason: denyReason(record, hookContext.cliCommand) };
  const isWarnOnly = hookContext.settings.enforce === 'warn' || (record.enforce ? record.enforce.mode === 'warn' : false);
  return { contexts: [reminder(record, isWarnOnly)] };
}

module.exports = { enforceRules, describeToolCall };
