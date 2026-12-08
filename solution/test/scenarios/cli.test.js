// @ts-check
// The CLI that Claude and people use to refine what the hooks captured, and the
// config commands. It shares the hooks' services, so these also check that both
// paths agree.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  makeTemporaryProject, removeProject, runHook, runCli, readRecords, readProjectFile, denyReasonOf, contextOf, prompt, editCall,
} = require('../helpers');

test('J1b: update --why fills a missing reason and the views show it', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt("let's go with zod for validation from now on"));
    const [record] = readRecords(project);
    const result = runCli(project, ['update', record.id, '--why', 'one schema for client and server']);
    assert.strictEqual(result.exitCode, 0, result.stderr);
    assert.strictEqual(readRecords(project)[0].why, 'one schema for client and server');
    assert.match(readProjectFile(project, 'CLAUDE.md'), /why: one schema for client and server/);
  } finally {
    removeProject(project);
  }
});

test('add with a scope and an until condition stores both; expire ends it', () => {
  const project = makeTemporaryProject({ 'src/legacy/Cart.tsx': '' });
  try {
    const added = runCli(project, ['add', 'Do not edit src/legacy', '--why', 'the redesign rewrites it', '--scope', 'src/legacy/**', '--until', 'the redesign branch is merged']);
    assert.match(added.stdout, /nsit saved r[0-9a-f]{5}/);
    const [record] = readRecords(project);
    assert.deepStrictEqual(record.scope.paths, ['src/legacy/**']);
    assert.strictEqual(record.expires.kind, 'branch-merged');
    assert.strictEqual(record.source.via, 'cli');
    runCli(project, ['expire', record.id, '--reason', 'redesign merged']);
    assert.strictEqual(readRecords(project)[0].status, 'expired');
  } finally {
    removeProject(project);
  }
});

test('unblock turns a blocking rule into a reminder', () => {
  const project = makeTemporaryProject({ 'src/generated/api.ts': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('never edit src/generated/**'));
    const [record] = readRecords(project);
    runHook(project, 'PreToolUse', editCall(`${project}/src/generated/api.ts`));
    runCli(project, ['unblock', record.id]);
    const result = runHook(project, 'PreToolUse', editCall(`${project}/src/generated/api.ts`));
    assert.strictEqual(denyReasonOf(result), null);
    assert.match(contextOf(result), /only a reminder/);
  } finally {
    removeProject(project);
  }
});

test('forget retires a record and list hides it unless --all is given', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt('we use pnpm because of workspaces'));
    const [record] = readRecords(project);
    runCli(project, ['forget', record.id]);
    assert.match(runCli(project, ['list']).stdout, /no records yet/);
    assert.match(runCli(project, ['list', '--all']).stdout, /retired/);
    assert.doesNotMatch(readProjectFile(project, 'CLAUDE.md'), /pnpm/);
  } finally {
    removeProject(project);
  }
});

test('an unknown id is reported with exit code 1', () => {
  const project = makeTemporaryProject();
  try {
    const result = runCli(project, ['expire', 'rnope1']);
    assert.strictEqual(result.exitCode, 1);
    assert.match(result.stderr, /no record with id rnope1/);
  } finally {
    removeProject(project);
  }
});

test('config set, get, list and reset work and refuse invalid values', () => {
  const project = makeTemporaryProject();
  try {
    assert.match(runCli(project, ['config', 'set', 'strikesToBlock', '3']).stdout, /strikesToBlock = 3/);
    assert.strictEqual(runCli(project, ['config', 'get', 'strikesToBlock']).stdout.trim(), '3');
    assert.match(runCli(project, ['config', 'list']).stdout, /strikesToBlock = 3 {2}\(file\)/);
    assert.match(runCli(project, ['config', 'list'], { NSIT_ENFORCE: 'off' }).stdout, /enforce = off {2}\(env\)/);
    const refused = runCli(project, ['config', 'set', 'strikesToBlock', '9']);
    assert.strictEqual(refused.exitCode, 1);
    assert.match(refused.stderr, /from 1 to 5/);
    runCli(project, ['config', 'reset', 'strikesToBlock']);
    assert.strictEqual(runCli(project, ['config', 'get', 'strikesToBlock']).stdout.trim(), '2');
  } finally {
    removeProject(project);
  }
});
