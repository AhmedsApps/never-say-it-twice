// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { makeRecord } = require('../../scripts/domain/record');
const { renderClaudeBlock, replaceClaudeBlock, renderInjection, userOwnedLines } = require('../../scripts/domain/render');
const { renderMemoryMarkdown } = require('../../scripts/domain/render-memory');
const { selectRulesForMoment } = require('../../scripts/domain/relevance');

const NOW = '2026-12-08T10:00:00.000Z';
const globalRule = makeRecord({ text: 'We use pnpm', why: 'workspaces', source: { name: 'Ana' } }, NOW);
const apiRule = makeRecord({ text: 'Validate input with zod', scope: { paths: ['src/api/**'] } }, NOW);
const commitRule = makeRecord({ text: 'Run lint before committing', scope: { tags: ['commit'] } }, NOW);
const options = { shown: {}, toolCalls: 0, limit: 5, includeGlobal: false };

test('the CLAUDE.md block lists only active global rules with why, from and id', () => {
  const block = renderClaudeBlock([globalRule, apiRule], 15);
  assert.match(block, /- We use pnpm \(why: workspaces; from: Ana, 2026-12-08; id r[0-9a-f]{5}\)/);
  assert.doesNotMatch(block, /zod/);
});

test('replacing the block keeps user lines and never duplicates the block', () => {
  const original = '# Project\n\n- Keep PRs small\n';
  const once = /** @type {string} */ (replaceClaudeBlock(original, renderClaudeBlock([globalRule], 15)));
  const twice = /** @type {string} */ (replaceClaudeBlock(once, renderClaudeBlock([globalRule], 15)));
  assert.strictEqual(once, twice);
  assert.ok(twice.startsWith(original));
  assert.strictEqual(twice.split('nsit:begin').length, 2);
});

test('a CRLF CLAUDE.md still has its block found and replaced', () => {
  const crlf = '# P\r\n<!-- nsit:begin -->\r\nold\r\n<!-- nsit:end -->\r\n';
  assert.doesNotMatch(/** @type {string} */ (replaceClaudeBlock(crlf, '')), /old/);
});

test('user-owned lines exclude headings and the managed block', () => {
  const lines = userOwnedLines('# T\n- Use npm for scripts\n<!-- nsit:begin -->\n- ours\n<!-- nsit:end -->\n');
  assert.deepStrictEqual(lines, [{ lineNumber: 2, text: 'Use npm for scripts' }]);
});

test('a file inside the scope surfaces the rule and a file outside does not', () => {
  const records = [globalRule, apiRule, commitRule];
  assert.deepStrictEqual(selectRulesForMoment(records, { filePath: 'src/api/x.ts' }, options).map((r) => r.text), ['Validate input with zod']);
  assert.deepStrictEqual(selectRulesForMoment(records, { filePath: 'src/ui/y.tsx' }, options), []);
});

test('a git commit command surfaces the commit rule and ls does not', () => {
  assert.strictEqual(selectRulesForMoment([commitRule], { command: 'git commit -m x' }, options).length, 1);
  assert.strictEqual(selectRulesForMoment([commitRule], { command: 'ls' }, options).length, 0);
});

test('a rule shown recently is not shown again until 30 more tool calls', () => {
  const shownAtCall = { shown: { [apiRule.id]: 3 }, toolCalls: 10, limit: 5, includeGlobal: false };
  assert.strictEqual(selectRulesForMoment([apiRule], { filePath: 'src/api/x.ts' }, shownAtCall).length, 0);
  assert.strictEqual(selectRulesForMoment([apiRule], { filePath: 'src/api/x.ts' }, { ...shownAtCall, toolCalls: 40 }).length, 1);
});

test('the injection respects the character budget', () => {
  const text = renderInjection([apiRule, commitRule], { maxRules: 5, maxChars: 150, heading: 'rules:' });
  assert.ok(text && text.length <= 150);
});

test('MEMORY.md shows why, from and applies-to lines for each record', () => {
  const markdown = renderMemoryMarkdown([globalRule, apiRule]);
  assert.match(markdown, /Why: workspaces/);
  assert.match(markdown, /From: user Ana \(chat, 2026-12-08 10:00 UTC\)/);
  assert.match(markdown, /Applies to: src\/api\/\*\*/);
});
