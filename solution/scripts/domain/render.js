// @ts-check
// Read models built from the records: the short lines injected into Claude's context
// and the managed block in CLAUDE.md. Both are always regenerated from scratch, never
// edited in place, which is what guarantees an outdated line is replaced rather than
// left next to its successor. Pure. It never decides which records are relevant.
'use strict';

const BLOCK_BEGIN = '<!-- nsit:begin -->';
const BLOCK_END = '<!-- nsit:end -->';
const BLOCK_PATTERN = /<!-- nsit:begin -->[\s\S]*?<!-- nsit:end -->\r?\n?/;
const BLOCK_HEADER = 'Managed by never-say-it-twice. Scoped rules live in .claude/nsit/MEMORY.md and are shown when relevant.';
const MAX_BLOCK_LINE = 200;

/** @param {import('./types').RecordScope} scope */
function describeScope(scope) {
  if (scope.global) return 'everywhere';
  const parts = [...scope.paths];
  if (scope.tags.length) parts.push(`tasks: ${scope.tags.join(', ')}`);
  return parts.join(', ');
}

/** @param {import('./types').RecordExpiry} expires */
function describeExpiry(expires) {
  if (!expires || expires.kind === 'none') return null;
  if (expires.kind === 'branch-merged') return `branch "${expires.arg}" is merged (checked via git)`;
  if (expires.kind === 'pr-merged') return `PR #${expires.arg} is merged (checked via git)`;
  if (expires.kind === 'date') return `${expires.text} (${String(expires.at).slice(0, 16).replace('T', ' ')} UTC)`;
  if (expires.kind === 'path-removed') return `${expires.arg} is removed`;
  if (expires.kind === 'path-exists') return `${expires.arg} exists`;
  if (expires.kind === 'version') return `${expires.text} (checked in package.json)`;
  return `${expires.text} (not checkable; ask the user)`;
}

/** @param {import('./types').MemoryRecord} record */
function describeSource(record) {
  const who = record.source.name || record.source.who;
  return `${who}, ${record.source.at.slice(0, 10)}`;
}

/**
 * One rule as Claude sees it in context: "[id] text (why: ...; applies: ...)".
 * @param {import('./types').MemoryRecord} record
 */
function formatRuleLine(record) {
  const details = [`why: ${record.why || 'not given'}`, `applies: ${describeScope(record.scope)}`];
  const ends = describeExpiry(record.expires);
  if (ends) details.push(`ends when: ${ends}`);
  return `[${record.id}] ${record.text} (${details.join('; ')})`;
}

/**
 * The reminder for one moment, cut to the rule and character budget.
 * @param {import('./types').MemoryRecord[]} records
 * @param {{maxRules: number, maxChars: number, heading: string}} budget
 * @returns {string|null}
 */
function renderInjection(records, budget) {
  if (!records.length) return null;
  const lines = [budget.heading];
  let used = budget.heading.length;
  for (const record of records.slice(0, budget.maxRules)) {
    const line = `- ${formatRuleLine(record)}`;
    if (used + line.length + 1 > budget.maxChars) break;
    lines.push(line);
    used += line.length + 1;
  }
  return lines.length > 1 ? lines.join('\n') : null;
}

/**
 * Active global decisions and rules, newest first, as CLAUDE.md lines.
 * @param {import('./types').MemoryRecord[]} records
 * @param {number} maxLines
 * @returns {string} The whole block, or '' when there is nothing to put in it.
 */
function renderClaudeBlock(records, maxLines) {
  const chosen = records
    .filter((record) => record.status === 'active' && record.scope.global)
    .filter((record) => record.kind === 'decision' || record.kind === 'rule')
    .sort((first, second) => second.source.at.localeCompare(first.source.at))
    .slice(0, maxLines);
  if (!chosen.length) return '';
  const lines = chosen.map((record) => {
    const line = `- ${record.text} (why: ${record.why || 'not given'}; from: ${describeSource(record)}; id ${record.id})`;
    return line.length > MAX_BLOCK_LINE ? `${line.slice(0, MAX_BLOCK_LINE - 3)}...` : line;
  });
  return [BLOCK_BEGIN, BLOCK_HEADER, '', ...lines, BLOCK_END, ''].join('\n');
}

/**
 * Puts the block into CLAUDE.md text, replacing the old one; user lines stay as they are.
 * @param {string|null} existingText
 * @param {string} block
 * @returns {string|null} The new text, or null when the file should not be created.
 */
function replaceClaudeBlock(existingText, block) {
  if (existingText === null) return block ? block : null;
  if (BLOCK_PATTERN.test(existingText)) return existingText.replace(BLOCK_PATTERN, block);
  if (!block) return existingText;
  const separator = existingText.endsWith('\n') || existingText === '' ? '' : '\n';
  return `${existingText}${separator}\n${block}`;
}

/**
 * CLAUDE.md lines written by people, with their line numbers, outside our block.
 * @param {string} text
 * @returns {{lineNumber: number, text: string}[]}
 */
function userOwnedLines(text) {
  const result = [];
  let isInsideBlock = false;
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.includes(BLOCK_BEGIN)) isInsideBlock = true;
    else if (line.includes(BLOCK_END)) isInsideBlock = false;
    else if (!isInsideBlock && /\w/.test(line) && !/^\s*(#|<!--|```|\|)/.test(line)) result.push({ lineNumber: index + 1, text: line.replace(/^\s*[-*]\s+/, '') });
  });
  return result;
}

module.exports = {
  describeScope, describeExpiry, describeSource, formatRuleLine, renderInjection,
  renderClaudeBlock, replaceClaudeBlock, userOwnedLines, BLOCK_BEGIN, BLOCK_END,
};
