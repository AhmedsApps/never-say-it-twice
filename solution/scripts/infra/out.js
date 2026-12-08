// @ts-check
// Turns a hook's combined answer into the exact JSON Claude Code expects on stdout.
// Nothing else in the plugin builds hook JSON, so if the protocol changes, this is
// the only file to edit. It must never produce output that blocks by accident:
// denying happens only through an explicit deny reason, and only on PreToolUse.
'use strict';

// Claude Code documents additionalContext for PreToolUse, but older builds ignored it.
// If a build turns out not to show it, flip this to false: PreToolUse then parks the
// text in session state and the PostToolUse hook of the same call delivers it.
const PRE_TOOL_USE_CAN_CARRY_CONTEXT = true;

const EVENTS_WITH_CONTEXT = new Set([
  'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure',
]);

/**
 * @param {string} eventName
 * @param {{context: string, denyReason: string|null}} answer
 * @returns {string} JSON text, or '' when there is nothing to say.
 */
function formatHookAnswer(eventName, answer) {
  /** @type {Record<string, unknown>} */
  const specific = { hookEventName: eventName };
  if (eventName === 'PreToolUse' && answer.denyReason) {
    specific.permissionDecision = 'deny';
    specific.permissionDecisionReason = answer.denyReason;
  }
  if (answer.context && EVENTS_WITH_CONTEXT.has(eventName)) {
    specific.additionalContext = answer.context;
  }
  if (Object.keys(specific).length === 1) return '';
  return JSON.stringify({ hookSpecificOutput: specific });
}

module.exports = { formatHookAnswer, PRE_TOOL_USE_CAN_CARRY_CONTEXT };
