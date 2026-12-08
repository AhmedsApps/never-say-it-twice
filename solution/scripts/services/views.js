// @ts-check
// Regenerates MEMORY.md and the managed CLAUDE.md block from memory.json. Files are
// only rewritten when their text actually changes, so an idle session leaves the
// working tree clean. It must never touch CLAUDE.md lines outside the marked block,
// and must not touch CLAUDE.md at all when writeClaudeMd is off.
'use strict';

const { renderMemoryMarkdown } = require('../domain/render-memory');
const { renderClaudeBlock, replaceClaudeBlock } = require('../domain/render');

/**
 * @param {import('../domain/types').HookContext} hookContext
 */
function refreshViews(hookContext) {
  const { store, settings } = hookContext;
  const records = store.loadRecords();
  const existingMarkdown = store.readText(store.memoryMarkdownPath);
  if (records.length || existingMarkdown !== null) {
    const markdown = renderMemoryMarkdown(records);
    if (markdown !== existingMarkdown) store.writeScrubbedText(store.memoryMarkdownPath, markdown);
  }
  if (!settings.writeClaudeMd) return;
  const existingClaudeMd = store.readText(store.claudeMdPath);
  const nextClaudeMd = replaceClaudeBlock(existingClaudeMd, renderClaudeBlock(records, settings.claudeMdLines));
  if (nextClaudeMd !== null && nextClaudeMd !== existingClaudeMd) store.writeScrubbedText(store.claudeMdPath, nextClaudeMd);
}

module.exports = { refreshViews };
