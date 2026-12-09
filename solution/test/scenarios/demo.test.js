// @ts-check
// The live demo replayed with hand-made hook events, one stage at a time, checking
// MEMORY.md after each stage: two rules, a rule broken then blocked, a failed test
// command fixed by another script, the user's "use X instead", and the next session
// where the legacy rule has ended and the lesson still blocks the failing command.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const {
  makeTemporaryProject, removeProject, runHook, runCli, git, contextOf, denyReasonOf, readRecords, readProjectFile, prompt, editCall, bashCall,
} = require('../helpers');

const VITEST_MISSING = [
  'Exit code 1', '', '> nsit-sample-shop@1.0.0 test', '> vitest run', '',
  "'vitest' is not recognized as an internal or external command,", 'operable program or batch file.',
].join('\n');

/** @param {string} project */
function memoryMarkdown(project) {
  return readProjectFile(project, '.claude/nsit/MEMORY.md');
}

/** @param {string} project */
function makeDemoShop() {
  const project = makeTemporaryProject({
    'package.json': '{"scripts":{"test":"vitest run","test:node":"node --test test/cart.test.js"}}',
    'src/legacy/Checkout.js': 'old\n',
    'src/legacy/Cart.js': 'old\n',
  });
  // The redesign branch exists, unmerged, before the rule is given.
  git(project, ['checkout', '-q', '-b', 'redesign']);
  fs.writeFileSync(path.join(project, 'src', 'legacy', 'Cart.js'), 'rewritten\n');
  git(project, ['commit', '-q', '-am', 'rewrite the cart']);
  git(project, ['checkout', '-q', 'main']);
  return project;
}

/** @param {string} project */
function giveRules(project) {
  runHook(project, 'SessionStart', { source: 'startup' });
  runHook(project, 'UserPromptSubmit', prompt('always write comments in plain English because my teammates read them'));
  const saved = runHook(project, 'UserPromptSubmit', prompt('leave src/legacy alone until the redesign branch is merged'));
  // The receipt asks Claude to get the reason; the user answers and Claude stores it through the CLI.
  assert.match(contextOf(saved), /No reason was given/);
  runHook(project, 'UserPromptSubmit', prompt('the redesign rewrites those files'));
  const legacyRule = readRecords(project).find((record) => /src\/legacy/.test(record.text));
  assert.ok(legacyRule);
  assert.strictEqual(runCli(project, ['update', legacyRule.id, '--why', 'the redesign rewrites those files']).exitCode, 0);
  assert.match(memoryMarkdown(project), /Why: the redesign rewrites those files/);
  assert.match(memoryMarkdown(project), /Broken 0 time\(s\) so far/);
}

/** @param {string} project */
function breakLegacyRuleTwice(project) {
  const first = runHook(project, 'PreToolUse', editCall(`${project}/src/legacy/Checkout.js`));
  assert.strictEqual(denyReasonOf(first), null);
  assert.match(contextOf(first), /allowed this time/);
  assert.match(memoryMarkdown(project), /Broken 1 time\(s\) so far/);
  const second = runHook(project, 'PreToolUse', editCall(`${project}/src/legacy/Cart.js`));
  assert.match(denyReasonOf(second) || '', /Broken 1 time\(s\) before/);
  assert.match(memoryMarkdown(project), /Broken 2 time\(s\) so far/);
}

/** @param {string} project */
function failThenFixTests(project) {
  runHook(project, 'PreToolUse', bashCall('npm test'));
  runHook(project, 'PostToolUseFailure', { ...bashCall('npm test'), error: VITEST_MISSING, is_interrupt: false });
  runHook(project, 'PreToolUse', bashCall('npm run test:node'));
  runHook(project, 'PostToolUse', { ...bashCall('npm run test:node'), tool_response: { stdout: '# pass 3', stderr: '', interrupted: false } });
  assert.match(memoryMarkdown(project), /## Lessons and known pitfalls[\s\S]*npm run test:node/);
  const advice = runHook(project, 'UserPromptSubmit', prompt('use the test:node scripts instead'));
  assert.match(contextOf(advice), /already learned/);
  runHook(project, 'Stop', { last_assistant_message: 'Tests pass with npm run test:node.' });
}

/** @param {string} project */
function startNextSession(project) {
  git(project, ['merge', '-q', '--no-ff', '-m', "Merge branch 'redesign'", 'redesign']);
  const start = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
  assert.match(contextOf(start), /rule r[0-9a-f]{5} ended: merged into main[\s\S]*Leave src\/legacy alone/);
  assert.match(contextOf(start), /known pitfalls[\s\S]*npm run test:node/);
  const denied = runHook(project, 'PreToolUse', bashCall('npm test', 'session-2'));
  assert.match(denyReasonOf(denied) || '', /use `npm run test:node` instead/);
  const markdown = memoryMarkdown(project);
  assert.match(markdown, /## Lessons and known pitfalls/);
  assert.match(markdown, /## Ended[\s\S]*src\/legacy/);
  assert.strictEqual(denyReasonOf(runHook(project, 'PreToolUse', editCall(`${project}/src/legacy/Cart.js`, 'session-2'))), null);
}

test('the recorded demo, end to end, with MEMORY.md checked after every stage', () => {
  const project = makeDemoShop();
  try {
    giveRules(project);
    breakLegacyRuleTwice(project);
    failThenFixTests(project);
    startNextSession(project);
  } finally {
    removeProject(project);
  }
});
