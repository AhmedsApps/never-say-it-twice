// @ts-check
// Use case for job 3: bring a scoped rule up at the moment it matters (the matching
// prompt, file or command) and nowhere else. Each rule is shown at most once per
// stretch of 30 tool calls in a session, so the context does not fill with repeats.
// It must never inject global rules while they already live in CLAUDE.md.
'use strict';

const { selectRulesForMoment } = require('../domain/relevance');
const { renderInjection } = require('../domain/render');

const HEADING = 'nsit: project rules that apply to what you are doing now:';

/**
 * Remembers what was shown, in this session's state and in each record's counter.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {import('../domain/types').MemoryRecord[]} shownRecords
 */
function markShown(hookContext, shownRecords) {
  const shownIds = new Set(shownRecords.map((record) => record.id));
  for (const id of shownIds) hookContext.session.shown[id] = hookContext.session.toolCalls;
  const nowIso = hookContext.clock.now().toISOString();
  hookContext.store.updateRecords((records) => records.map((record) => (shownIds.has(record.id)
    ? { ...record, surfaced: { count: record.surfaced.count + 1, last: nowIso } }
    : record)));
}

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {import('../domain/relevance').Moment} moment
 * @returns {import('../domain/types').StepOutput|null}
 */
function surfaceFor(hookContext, moment) {
  const { settings, session } = hookContext;
  const candidates = hookContext.store.loadRecords().filter((record) => !hookContext.capturedRecordIds.has(record.id));
  const chosen = selectRulesForMoment(candidates, moment, {
    shown: session.shown,
    toolCalls: session.toolCalls,
    limit: settings.injectRules,
    includeGlobal: !settings.writeClaudeMd,
  });
  const text = renderInjection(chosen, { maxRules: settings.injectRules, maxChars: settings.injectChars, heading: HEADING });
  if (!text) return null;
  markShown(hookContext, chosen);
  return { contexts: [text] };
}

/**
 * The project-relative path of the file a tool call works on, if any.
 * @param {import('../domain/types').HookContext} hookContext
 */
function toolFilePath(hookContext) {
  const toolInput = hookContext.input.tool_input || {};
  const filePath = toolInput.file_path || toolInput.notebook_path || toolInput.path || null;
  return filePath ? hookContext.files.toProjectPath(hookContext.projectRoot, String(filePath)) : null;
}

/** @param {import('../domain/types').HookContext} hookContext */
function surfaceForPrompt(hookContext) {
  return surfaceFor(hookContext, { prompt: String(hookContext.input.prompt || '') });
}

/** @param {import('../domain/types').HookContext} hookContext */
function surfaceForToolCall(hookContext) {
  const toolInput = hookContext.input.tool_input || {};
  return surfaceFor(hookContext, { filePath: toolFilePath(hookContext), command: toolInput.command ? String(toolInput.command) : null });
}

module.exports = { surfaceForPrompt, surfaceForToolCall, toolFilePath, markShown };
