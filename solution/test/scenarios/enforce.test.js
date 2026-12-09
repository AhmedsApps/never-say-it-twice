// @ts-check
// Job 6 end to end: a rule that keeps getting broken is blocked, with a reason that
// says which rule, why and who set it.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  makeTemporaryProject, removeProject, runHook, contextOf, denyReasonOf, readRecords, readProjectFile, prompt, editCall, bashCall,
} = require('../helpers');

test('J6a: the first break gets a reminder and the second is denied with rule, why and from', () => {
  const project = makeTemporaryProject({ 'src/generated/api.ts': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('never edit src/generated/** because it is rebuilt from the schema'));
    const first = runHook(project, 'PreToolUse', editCall(`${project}/src/generated/api.ts`));
    assert.strictEqual(denyReasonOf(first), null);
    assert.match(contextOf(first), /breaks rule r[0-9a-f]{5}.*allowed this time/);
    const second = runHook(project, 'PreToolUse', editCall(`${project}\\src\\generated\\api.ts`));
    const reason = denyReasonOf(second) || '';
    assert.match(reason, /Never edit src\/generated\/\*\*/);
    assert.match(reason, /Why: it is rebuilt from the schema/);
    assert.match(reason, /From: Test Person, 2026-12-08/);
    assert.strictEqual(readRecords(project)[0].strikes, 2);
    assert.strictEqual(readRecords(project)[0].violations.length, 2);
  } finally {
    removeProject(project);
  }
});

test('a strike is shown in MEMORY.md straight away, not only after the next capture', () => {
  const project = makeTemporaryProject({ 'src/generated/api.ts': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('never edit src/generated/** because it is rebuilt from the schema'));
    assert.match(readProjectFile(project, '.claude/nsit/MEMORY.md'), /Broken 0 time\(s\) so far/);
    runHook(project, 'PreToolUse', editCall(`${project}/src/generated/api.ts`));
    assert.match(readProjectFile(project, '.claude/nsit/MEMORY.md'), /Broken 1 time\(s\) so far/);
  } finally {
    removeProject(project);
  }
});

test('J6b: after the user had to repeat a ban, the next break is denied straight away', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt("I told you, don't run `npm` in this repo"));
    const result = runHook(project, 'PreToolUse', bashCall('npm i left-pad'));
    assert.match(denyReasonOf(result) || '', /Blocked by never-say-it-twice/);
  } finally {
    removeProject(project);
  }
});

test('strikesToBlock=1 from the environment denies the very first break', () => {
  const project = makeTemporaryProject({ 'src/generated/api.ts': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('never edit src/generated/**'));
    const result = runHook(project, 'PreToolUse', editCall(`${project}/src/generated/api.ts`), { environment: { NSIT_STRIKESTOBLOCK: '1' } });
    assert.ok(denyReasonOf(result));
  } finally {
    removeProject(project);
  }
});

test('enforce=warn in config.json only ever reminds', () => {
  const project = makeTemporaryProject({ 'src/generated/api.ts': '', '.claude/nsit/config.json': '{"enforce":"warn"}' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('never edit src/generated/**'));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = runHook(project, 'PreToolUse', editCall(`${project}/src/generated/api.ts`));
      assert.strictEqual(denyReasonOf(result), null);
      assert.match(contextOf(result), /only a reminder/);
    }
  } finally {
    removeProject(project);
  }
});
