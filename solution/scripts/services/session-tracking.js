// @ts-check
// Small bookkeeping steps for the session state: counting tool calls, remembering
// which files were touched (for "this file" in a later prompt), and delivering text
// parked by PreToolUse when the PostToolUse fallback is switched on. No rules here.
'use strict';

const { toolFilePath } = require('./surface');

const TOUCHED_FILES_KEPT = 20;

/** @param {import('../domain/types').HookContext} hookContext */
function countToolCall(hookContext) {
  hookContext.session.toolCalls += 1;
  return null;
}

/** @param {import('../domain/types').HookContext} hookContext */
function rememberTouchedFile(hookContext) {
  const filePath = toolFilePath(hookContext);
  if (!filePath) return null;
  const touched = hookContext.session.touchedFiles.filter((existing) => existing !== filePath);
  touched.push(filePath);
  hookContext.session.touchedFiles = touched.slice(-TOUCHED_FILES_KEPT);
  return null;
}

/** @param {import('../domain/types').HookContext} hookContext */
function deliverParkedContext(hookContext) {
  const parked = hookContext.session.pendingContext;
  if (!parked.length) return null;
  hookContext.session.pendingContext = [];
  return { contexts: parked };
}

module.exports = { countToolCall, rememberTouchedFile, deliverParkedContext };
