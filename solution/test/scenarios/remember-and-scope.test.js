// @ts-check
// Jobs 1 and 3 end to end: capture with why and source, the CLAUDE.md block, and
// scoped rules that come up only where they belong.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  makeTemporaryProject, removeProject, runHook, contextOf, readRecords, readProjectFile, prompt, editCall, bashCall,
} = require('../helpers');

test('J1a: a rule with a reason is stored with who, when and quote, and lands in CLAUDE.md', () => {
  const project = makeTemporaryProject();
  try {
    const result = runHook(project, 'UserPromptSubmit', prompt('we use pnpm, not npm, because the lockfile is pnpm-lock.yaml'));
    const [record] = readRecords(project);
    assert.strictEqual(record.why, 'the lockfile is pnpm-lock.yaml');
    assert.strictEqual(record.source.who, 'user');
    assert.strictEqual(record.source.name, 'Test Person');
    assert.match(record.source.quote, /we use pnpm/);
    assert.strictEqual(record.source.at, '2026-12-08T10:00:00.000Z');
    assert.match(contextOf(result), /nsit saved r[0-9a-f]{5} "We use pnpm, not npm"/);
    assert.match(readProjectFile(project, 'CLAUDE.md'), /- We use pnpm, not npm \(why: the lockfile is pnpm-lock.yaml/);
    assert.match(readProjectFile(project, '.claude/nsit/MEMORY.md'), /Why: the lockfile is pnpm-lock.yaml/);
    const nextSession = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
    assert.strictEqual(nextSession.exitCode, 0);
    assert.match(readProjectFile(project, 'CLAUDE.md'), /We use pnpm/);
  } finally {
    removeProject(project);
  }
});

test('J1b: a decision without a reason asks Claude to find out why', () => {
  const project = makeTemporaryProject();
  try {
    const result = runHook(project, 'UserPromptSubmit', prompt("let's go with zod for validation from now on"));
    const [record] = readRecords(project);
    assert.strictEqual(record.kind, 'decision');
    assert.strictEqual(record.why, null);
    assert.match(contextOf(result), /why: MISSING/);
    assert.match(contextOf(result), /ask the user why/);
    assert.match(contextOf(result), /cli\.js" update r[0-9a-f]{5} --why/);
  } finally {
    removeProject(project);
  }
});

test('J3a: a rule for the api folder comes up on api files only, and only once', () => {
  const project = makeTemporaryProject({ 'src/api/index.ts': '', 'src/ui/App.tsx': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('in the api folder always validate input with zod'));
    assert.deepStrictEqual(readRecords(project)[0].scope.paths, ['src/api/**']);
    const apiEdit = runHook(project, 'PreToolUse', editCall(`${project}/src/api/x.ts`));
    assert.match(contextOf(apiEdit), /validate input with zod/);
    assert.strictEqual(contextOf(runHook(project, 'PreToolUse', editCall(`${project}/src/ui/y.tsx`))), '');
    assert.strictEqual(contextOf(runHook(project, 'PreToolUse', editCall(`${project}/src/api/z.ts`))), '');
    assert.doesNotMatch(readProjectFile(project, 'CLAUDE.md'), /zod/);
  } finally {
    removeProject(project);
  }
});

test('J3b: a commit rule comes up on git commit and not on ls', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt('always run lint before committing'));
    assert.deepStrictEqual(readRecords(project)[0].scope.tags, ['commit']);
    assert.strictEqual(contextOf(runHook(project, 'PreToolUse', bashCall('ls'))), '');
    assert.match(contextOf(runHook(project, 'PreToolUse', bashCall('git commit -m x'))), /run lint before committing/i);
  } finally {
    removeProject(project);
  }
});

test('a prompt that mentions a secrets file is never captured', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt('always read the keys from .env.production'));
    assert.deepStrictEqual(readRecords(project), []);
  } finally {
    removeProject(project);
  }
});

test('J1c: a proposal Claude made and the user confirmed is saved as a decision with its reason', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'Stop', { stop_hook_active: false, last_assistant_message: 'I suggest Postgres because it handles JSON well. Want me to set it up?' });
    const result = runHook(project, 'UserPromptSubmit', prompt('yes do it'));
    const [record] = readRecords(project);
    assert.strictEqual(record.kind, 'decision');
    assert.strictEqual(record.source.via, 'assistant-proposal-confirmed');
    assert.strictEqual(record.text, 'Agreed: Postgres');
    assert.strictEqual(record.why, 'it handles JSON well');
    assert.match(contextOf(result), /nsit saved/);
  } finally {
    removeProject(project);
  }
});

test('a proposal followed by something other than a yes is dropped', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'Stop', { last_assistant_message: 'I suggest Postgres because it handles JSON well.' });
    runHook(project, 'UserPromptSubmit', prompt('hmm, let me think about the database'));
    runHook(project, 'UserPromptSubmit', prompt('yes'));
    assert.deepStrictEqual(readRecords(project), []);
  } finally {
    removeProject(project);
  }
});
