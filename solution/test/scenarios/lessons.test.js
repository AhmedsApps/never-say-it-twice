// @ts-check
// Job 4 end to end: a failure followed by a fix becomes a lesson that blocks the
// failing command next session; a user correction becomes a lesson; secrets in the
// error never reach disk.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const {
  makeTemporaryProject, removeProject, runHook, contextOf, denyReasonOf, readRecords, bashCall, prompt,
} = require('../helpers');

/** @param {string} project @param {string} command @param {string} error */
function failCommand(project, command, error) {
  runHook(project, 'PreToolUse', bashCall(command));
  return runHook(project, 'PostToolUseFailure', { ...bashCall(command), error, is_interrupt: false });
}

/** @param {string} project @param {string} command @param {string} [sessionId] */
function succeedCommand(project, command, sessionId) {
  runHook(project, 'PreToolUse', bashCall(command, sessionId));
  return runHook(project, 'PostToolUse', { ...bashCall(command, sessionId), tool_response: { stdout: 'ok', stderr: '' } });
}

test('J4a: npm test fails, pnpm test works, and next session npm test is denied with the pnpm advice', () => {
  const project = makeTemporaryProject();
  try {
    failCommand(project, 'npm test', "Exit code 1\nError: Cannot find module 'vitest'");
    const fix = succeedCommand(project, 'pnpm test');
    assert.match(contextOf(fix), /In this project run `pnpm test`, not `npm test`/);
    const [lesson] = readRecords(project);
    assert.strictEqual(lesson.kind, 'lesson');
    assert.strictEqual(lesson.source.via, 'tool-failure');
    assert.match(lesson.evidence[0].what, /Cannot find module 'vitest'/);
    const start = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
    assert.match(contextOf(start), /known pitfalls/);
    const denied = runHook(project, 'PreToolUse', bashCall('npm test', 'session-2'));
    assert.match(denyReasonOf(denied) || '', /use `pnpm test` instead/);
    assert.strictEqual(denyReasonOf(runHook(project, 'PreToolUse', bashCall('pnpm test', 'session-2'))), null);
  } finally {
    removeProject(project);
  }
});

test('J4b: a user correction becomes a lesson with the last failure as evidence', () => {
  const project = makeTemporaryProject();
  try {
    failCommand(project, 'npm test', 'Exit code 1\nError: connect ECONNREFUSED 127.0.0.1:5432');
    const result = runHook(project, 'UserPromptSubmit', prompt('no, tests need DOCKER=1 set'));
    const [lesson] = readRecords(project);
    assert.strictEqual(lesson.kind, 'lesson');
    assert.strictEqual(lesson.source.via, 'chat-correction');
    assert.strictEqual(lesson.text, 'Tests need DOCKER=1 set');
    assert.match(lesson.evidence[0].what, /ECONNREFUSED/);
    assert.match(contextOf(result), /nsit saved/);
  } finally {
    removeProject(project);
  }
});

test('a command that fails the same way twice is kept as a fact, but never blocked', () => {
  const project = makeTemporaryProject();
  try {
    failCommand(project, 'make deploy', 'Exit code 2\nmake: *** No rule to make target');
    const second = failCommand(project, 'make deploy', 'Exit code 2\nmake: *** No rule to make target');
    assert.match(contextOf(second), /fails here/);
    assert.strictEqual(readRecords(project)[0].kind, 'fact');
    assert.strictEqual(denyReasonOf(runHook(project, 'PreToolUse', bashCall('make deploy'))), null);
  } finally {
    removeProject(project);
  }
});

test('an interrupted command is not treated as a failure', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'PostToolUseFailure', { ...bashCall('npm test'), error: 'Exit code 130', is_interrupt: true });
    succeedCommand(project, 'pnpm test');
    assert.deepStrictEqual(readRecords(project), []);
  } finally {
    removeProject(project);
  }
});

test('J4c: a token inside the error output never reaches memory.json', () => {
  const project = makeTemporaryProject();
  const fakeToken = 'gh' + 'p_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
  try {
    failCommand(project, 'npm test', `Exit code 1\nError: auth failed with token=${fakeToken}`);
    succeedCommand(project, 'pnpm test');
    const nsitFolder = path.join(project, '.claude', 'nsit');
    const stored = fs.readFileSync(path.join(nsitFolder, 'memory.json'), 'utf8');
    assert.ok(readRecords(project).length > 0);
    assert.ok(!stored.includes(fakeToken));
    assert.doesNotMatch(stored, /(ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{30,}/);
  } finally {
    removeProject(project);
  }
});

test('J4d: the demo sequence pairs: npm test fails with "Exit code 1", npm run test:node passes, npm test is then blocked', () => {
  const project = makeTemporaryProject({ 'package.json': '{"scripts":{"test":"vitest run","test:node":"node --test"}}' });
  try {
    const windowsError = [
      'Exit code 1', '', '> shop@1.0.0 test', '> vitest run', '',
      "'vitest' is not recognized as an internal or external command,", 'operable program or batch file.',
    ].join('\n');
    failCommand(project, 'npm test', windowsError);
    const fix = succeedCommand(project, 'npm run test:node');
    assert.match(contextOf(fix), /In this project run `npm run test:node`, not `npm test`/);
    const [lesson] = readRecords(project);
    assert.strictEqual(lesson.why, "'vitest' is not recognized as an internal or external command,");
    assert.match(fs.readFileSync(path.join(project, '.claude', 'nsit', 'MEMORY.md'), 'utf8'), /## Lessons and known pitfalls/);
    const denied = runHook(project, 'PreToolUse', bashCall('npm test', 'session-2'));
    assert.match(denyReasonOf(denied) || '', /use `npm run test:node` instead/);
  } finally {
    removeProject(project);
  }
});

test('a failure and fix run through the Windows PowerShell tool are learned and enforced like Bash', () => {
  const project = makeTemporaryProject();
  try {
    const powerShell = (/** @type {string} */ command) => ({ ...bashCall(command), tool_name: 'PowerShell' });
    runHook(project, 'PreToolUse', powerShell('npm test'));
    runHook(project, 'PostToolUseFailure', { ...powerShell('npm test'), error: "Exit code 1\n'vitest' is not recognized", is_interrupt: false });
    runHook(project, 'PreToolUse', powerShell('npm run test:node'));
    runHook(project, 'PostToolUse', { ...powerShell('npm run test:node'), tool_response: { stdout: 'ok', stderr: '' } });
    assert.strictEqual(readRecords(project)[0].kind, 'lesson');
    assert.match(denyReasonOf(runHook(project, 'PreToolUse', powerShell('npm test'))) || '', /npm run test:node/);
  } finally {
    removeProject(project);
  }
});

test('J4e: "use the test:node scripts instead" after npm test failed is a chat lesson that blocks npm test', () => {
  const project = makeTemporaryProject();
  try {
    failCommand(project, 'npm test', "Exit code 1\n'vitest' is not recognized as an internal or external command,");
    const result = runHook(project, 'UserPromptSubmit', prompt('use the test:node scripts instead'));
    assert.match(contextOf(result), /Next time `npm test` is blocked/);
    const [lesson] = readRecords(project);
    assert.strictEqual(lesson.source.via, 'chat-correction');
    assert.strictEqual(lesson.text, 'In this project run `npm run test:node`, not `npm test`');
    assert.match(lesson.evidence[0].what, /^npm test failed: 'vitest' is not recognized/);
    runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
    const denied = runHook(project, 'PreToolUse', bashCall('npm test', 'session-2'));
    assert.match(denyReasonOf(denied) || '', /use `npm run test:node` instead/);
    assert.strictEqual(denyReasonOf(runHook(project, 'PreToolUse', bashCall('npm run test:node', 'session-2'))), null);
  } finally {
    removeProject(project);
  }
});

test('J4f: the same advice after a failure-then-fix lesson is not saved twice', () => {
  const project = makeTemporaryProject();
  try {
    failCommand(project, 'npm test', "Exit code 1\n'vitest' is not recognized as an internal or external command,");
    succeedCommand(project, 'npm run test:node');
    const result = runHook(project, 'UserPromptSubmit', prompt('use the test:node scripts instead'));
    assert.match(contextOf(result), /already learned/);
    assert.strictEqual(readRecords(project).length, 1);
  } finally {
    removeProject(project);
  }
});

test('an ordinary request after a failure saves nothing', () => {
  const project = makeTemporaryProject();
  try {
    failCommand(project, 'npm test', 'Exit code 1\nError: boom');
    runHook(project, 'UserPromptSubmit', prompt('use the blue button instead'));
    runHook(project, 'UserPromptSubmit', prompt('please run npm test again with more output'));
    assert.deepStrictEqual(readRecords(project), []);
  } finally {
    removeProject(project);
  }
});
