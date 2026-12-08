// @ts-check
// Job 5 end to end: an outdated line is replaced instead of added to, duplicates are
// merged, and user-written CLAUDE.md lines get proposals rather than silent edits.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { makeTemporaryProject, removeProject, runHook, contextOf, readRecords, readProjectFile, prompt } = require('../helpers');

/** @param {string} claudeMd */
function blockLines(claudeMd) {
  const block = /<!-- nsit:begin -->([\s\S]*?)<!-- nsit:end -->/.exec(claudeMd);
  return block ? block[1].split('\n').filter((line) => line.startsWith('- ')) : [];
}

test('J5a: switching from npm to pnpm replaces the CLAUDE.md line instead of adding one', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt('we use npm for scripts in this repo'));
    const before = blockLines(readProjectFile(project, 'CLAUDE.md'));
    const result = runHook(project, 'UserPromptSubmit', prompt('actually, from now on we use pnpm for scripts instead'));
    const after = blockLines(readProjectFile(project, 'CLAUDE.md'));
    assert.strictEqual(after.length, before.length);
    assert.match(after[0], /pnpm/);
    assert.doesNotMatch(after.join('\n'), /we use npm/i);
    assert.deepStrictEqual(readRecords(project).map((record) => record.status), ['superseded', 'active']);
    assert.match(contextOf(result), /Replaced r[0-9a-f]{5} "We use npm for scripts in this repo"/);
  } finally {
    removeProject(project);
  }
});

test('J5b: the same rule said twice in different words is stored once with restated=1', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt('always run the linter before you commit'));
    const result = runHook(project, 'UserPromptSubmit', prompt('remember to always run the linter before committing'));
    const records = readRecords(project);
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0].restated, 1);
    assert.match(contextOf(result), /already saved/);
  } finally {
    removeProject(project);
  }
});

test('J5c: a user CLAUDE.md line that contradicts a stored rule gets a proposal with its line number', () => {
  const project = makeTemporaryProject({ 'CLAUDE.md': '# Project\n\nUse npm for scripts\n' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('we use pnpm because of workspaces'));
    const start = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
    assert.match(contextOf(start), /line 3 "Use npm for scripts" contradicts/);
    assert.match(readProjectFile(project, 'CLAUDE.md'), /^# Project\n\nUse npm for scripts\n/);
  } finally {
    removeProject(project);
  }
});

test('writeClaudeMd=false leaves CLAUDE.md byte-identical and briefs the global rules instead', () => {
  const original = '# Project\r\n\r\nKeep PRs small\r\n';
  const project = makeTemporaryProject({ 'CLAUDE.md': original });
  const environment = { NSIT_WRITECLAUDEMD: 'false' };
  try {
    runHook(project, 'UserPromptSubmit', prompt('we use pnpm because of workspaces'), { environment });
    const start = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' }, { environment });
    assert.strictEqual(readProjectFile(project, 'CLAUDE.md'), original);
    assert.match(contextOf(start), /We use pnpm/);
  } finally {
    removeProject(project);
  }
});
