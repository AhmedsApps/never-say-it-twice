// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { upsertRecord, applyActiveCap } = require('../../scripts/domain/hygiene');
const { reviewUserLines } = require('../../scripts/domain/claude-md-review');
const { makeRecord } = require('../../scripts/domain/record');

const NOW = '2026-12-08T10:00:00.000Z';
const QUIET = { hasReplacementCue: false, isRestatement: false };
const rule = (/** @type {string} */ text, extra = {}) => makeRecord({ text, ...extra }, NOW);

test('the same rule in different words is merged and counted as said again', () => {
  const first = upsertRecord([], rule('Always run the linter before you commit', { scope: { tags: ['commit'] } }), QUIET);
  const second = upsertRecord(first.records, rule('Remember to always run the linter before committing', { scope: { tags: ['commit'] } }), QUIET);
  assert.strictEqual(second.records.length, 1);
  assert.strictEqual(second.outcome.type, 'merged');
  assert.strictEqual(second.records[0].restated, 1);
  assert.strictEqual(second.records[0].strikes, 1);
});

test('a new choice in the same category replaces the old one when the user signals a change', () => {
  const first = upsertRecord([], rule('We use npm for scripts in this repo'), QUIET);
  const second = upsertRecord(first.records, rule('From now on we use pnpm for scripts instead'), { hasReplacementCue: true, isRestatement: false });
  assert.deepStrictEqual(second.records.map((record) => record.status), ['superseded', 'active']);
  assert.strictEqual(second.records[0].supersededBy, second.records[1].id);
  assert.deepStrictEqual(second.records[1].supersedes, [second.records[0].id]);
});

test('rules that agree with each other are both kept', () => {
  const first = upsertRecord([], rule('We use pnpm, not npm'), QUIET);
  const second = upsertRecord(first.records, rule("Don't run npm install"), QUIET);
  assert.deepStrictEqual(second.records.map((record) => record.status), ['active', 'active']);
});

test('the same words with flipped polarity replace the old rule', () => {
  const first = upsertRecord([], rule('Always use semicolons in TypeScript files'), QUIET);
  const second = upsertRecord(first.records, rule('Never use semicolons in TypeScript files'), QUIET);
  assert.strictEqual(second.records[0].status, 'superseded');
});

test('rules for different folders never merge or replace each other', () => {
  const first = upsertRecord([], rule('Never edit generated files', { scope: { paths: ['src/a/**'] } }), QUIET);
  const second = upsertRecord(first.records, rule('Never edit generated files', { id: 'rother', scope: { paths: ['src/b/**'] } }), QUIET);
  assert.strictEqual(second.records.filter((record) => record.status === 'active').length, 2);
});

test('over the active cap, old facts retire first and decisions never do', () => {
  const records = [
    rule('Decision one', { kind: 'decision' }),
    rule('Fact one', { kind: 'fact' }),
    rule('Lesson one', { kind: 'lesson' }),
  ];
  const capped = applyActiveCap(records, 2);
  assert.deepStrictEqual(capped.map((record) => record.status), ['active', 'retired', 'active']);
});

test('a user-written CLAUDE.md line that contradicts a stored rule gets a proposal naming the line', () => {
  const stored = [rule('We use pnpm', { why: 'workspaces' })];
  const proposals = reviewUserLines([{ lineNumber: 14, text: 'Use npm for scripts' }], stored, () => [], NOW);
  assert.strictEqual(proposals.length, 1);
  assert.match(proposals[0], /line 14 "Use npm for scripts" contradicts r[0-9a-f]{5} "We use pnpm"/);
});

test('duplicate and stale user lines get proposals too, at most three in total', () => {
  const stored = [rule('Always run the linter before committing')];
  const lines = [
    { lineNumber: 1, text: 'Run the linter before committing, always' },
    { lineNumber: 2, text: 'See src/old/notes.md' },
    { lineNumber: 3, text: 'Keep PRs small' },
  ];
  const proposals = reviewUserLines(lines, stored, (text) => (text.includes('src/old') ? ['src/old/notes.md'] : []), NOW);
  assert.strictEqual(proposals.length, 2);
  assert.match(proposals[0], /repeats/);
  assert.match(proposals[1], /no longer exists/);
});
