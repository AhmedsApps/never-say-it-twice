// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadSettings, validateSettingValue } = require('../../scripts/infra/config');
const { formatHookAnswer } = require('../../scripts/infra/out');
const { combineStepOutputs } = require('../../scripts/domain/step-output');

/** @param {string|null} configText */
function projectWithConfig(configText) {
  const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nsit config '));
  if (configText !== null) {
    fs.mkdirSync(path.join(projectRoot, '.claude', 'nsit'), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, '.claude', 'nsit', 'config.json'), configText);
  }
  return projectRoot;
}

test('with no config file every setting has its designed default', () => {
  const { values, sources } = loadSettings(projectWithConfig(null), {}, () => {});
  assert.strictEqual(values.enforce, 'block');
  assert.strictEqual(values.strikesToBlock, 2);
  assert.strictEqual(values.writeClaudeMd, true);
  assert.ok(Object.values(sources).every((source) => source === 'default'));
});

test('the environment wins over the file, and the file wins over the default', () => {
  const projectRoot = projectWithConfig('{"enforce":"warn","strikesToBlock":3}');
  const { values, sources } = loadSettings(projectRoot, { NSIT_ENFORCE: 'off' }, () => {});
  assert.strictEqual(values.enforce, 'off');
  assert.strictEqual(sources.enforce, 'env');
  assert.strictEqual(values.strikesToBlock, 3);
  assert.strictEqual(sources.strikesToBlock, 'file');
});

test('an out-of-range value falls back to its default while other keys still apply', () => {
  const problems = [];
  const projectRoot = projectWithConfig('{"strikesToBlock":99,"captureMax":5,"mystery":1}');
  const { values } = loadSettings(projectRoot, {}, (problem) => problems.push(problem));
  assert.strictEqual(values.strikesToBlock, 2);
  assert.strictEqual(values.captureMax, 5);
  assert.strictEqual(problems.length, 2);
});

test('a corrupt config file means all defaults', () => {
  const { values } = loadSettings(projectWithConfig('{not json'), {}, () => {});
  assert.strictEqual(values.injectChars, 1200);
});

test('booleans accept true/false words from the environment', () => {
  assert.deepStrictEqual(validateSettingValue('writeClaudeMd', 'false'), { isValid: true, value: false });
  assert.strictEqual(validateSettingValue('writeClaudeMd', 'maybe').isValid, false);
});

test('a PreToolUse deny is printed in the documented hookSpecificOutput shape', () => {
  const json = JSON.parse(formatHookAnswer('PreToolUse', { context: '', denyReason: 'no' }));
  assert.deepStrictEqual(json, { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'no' } });
});

test('nothing to say prints nothing, and Stop never carries context', () => {
  assert.strictEqual(formatHookAnswer('UserPromptSubmit', { context: '', denyReason: null }), '');
  assert.strictEqual(formatHookAnswer('Stop', { context: 'x', denyReason: null }), '');
});

test('combined step output keeps lines in order within the budget and keeps the first deny', () => {
  const combined = combineStepOutputs([{ contexts: ['aaaa'] }, { contexts: ['b'.repeat(50)], denyReason: 'first' }, { denyReason: 'second' }, { contexts: ['cc'] }], 10);
  assert.strictEqual(combined.context, 'aaaa\ncc');
  assert.strictEqual(combined.denyReason, 'first');
});
