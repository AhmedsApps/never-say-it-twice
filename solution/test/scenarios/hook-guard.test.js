// @ts-check
// The hook must always exit 0, whatever it is given.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { makeTemporaryProject, removeProject, SOLUTION_ROOT } = require('../helpers');

const HOOK_SCRIPT = path.join(SOLUTION_ROOT, 'scripts', 'hook.js');

/** @param {string} projectRoot @param {string} eventName @param {string} stdin */
function runRaw(projectRoot, eventName, stdin) {
  return spawnSync(process.execPath, [HOOK_SCRIPT, eventName], {
    input: stdin, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: projectRoot },
  });
}

test('broken JSON on stdin still exits 0 and prints no answer', () => {
  const projectRoot = makeTemporaryProject();
  try {
    const result = runRaw(projectRoot, 'PreToolUse', 'garbage');
    assert.strictEqual(result.status, 0);
    assert.strictEqual(result.stdout, '');
  } finally {
    removeProject(projectRoot);
  }
});

test('an unknown event name and empty stdin both exit 0 quietly', () => {
  const projectRoot = makeTemporaryProject();
  try {
    assert.strictEqual(runRaw(projectRoot, 'NoSuchEvent', '{}').status, 0);
    assert.strictEqual(runRaw(projectRoot, 'Stop', '').status, 0);
  } finally {
    removeProject(projectRoot);
  }
});
