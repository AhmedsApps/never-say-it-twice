// @ts-check
// Job 2 end to end: rules end when git, the clock or the user says their condition
// is met, and rules go stale when the file they name disappears.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const {
  makeTemporaryProject, removeProject, runHook, git, contextOf, denyReasonOf, readRecords, readProjectFile, prompt, editCall,
} = require('../helpers');

const LEGACY_RULE = "don't touch src/legacy until the redesign is merged";

test('J2a: merging the redesign branch ends the rule at the next session start', () => {
  const project = makeTemporaryProject({ 'src/legacy/Cart.tsx': 'old\n' });
  try {
    runHook(project, 'UserPromptSubmit', prompt(LEGACY_RULE));
    // A scoped rule lives in MEMORY.md, not in CLAUDE.md, and is shown on legacy files only.
    assert.match(readProjectFile(project, '.claude/nsit/MEMORY.md'), /## Decisions and rules[\s\S]*src\/legacy/);
    git(project, ['checkout', '-q', '-b', 'feature/redesign']);
    fs.writeFileSync(path.join(project, 'src', 'new.ts'), 'new\n');
    git(project, ['add', '-A']);
    git(project, ['commit', '-q', '-m', 'redesign work']);
    git(project, ['checkout', '-q', 'main']);
    git(project, ['merge', '-q', '--no-ff', '-m', "Merge branch 'feature/redesign'", 'feature/redesign']);
    const start = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
    const [record] = readRecords(project);
    assert.strictEqual(record.status, 'expired');
    assert.match(record.statusReason, /merged into main/);
    assert.match(contextOf(start), /ended: merged into main/);
    const memoryMarkdown = readProjectFile(project, '.claude/nsit/MEMORY.md');
    assert.match(memoryMarkdown, /## Ended[\s\S]*src\/legacy/);
    assert.doesNotMatch(memoryMarkdown, /## Decisions and rules/);
    const edit = runHook(project, 'PreToolUse', editCall(`${project}/src/legacy/Cart.tsx`, 'session-2'));
    assert.strictEqual(contextOf(edit), '');
  } finally {
    removeProject(project);
  }
});

test('J2a variant: a git merge run by Claude ends the rule right away', () => {
  const project = makeTemporaryProject({ 'src/legacy/Cart.tsx': 'old\n' });
  try {
    runHook(project, 'UserPromptSubmit', prompt(LEGACY_RULE));
    git(project, ['checkout', '-q', '-b', 'redesign']);
    git(project, ['commit', '-q', '--allow-empty', '-m', 'x']);
    git(project, ['checkout', '-q', 'main']);
    git(project, ['merge', '-q', 'redesign']);
    const result = runHook(project, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'git merge redesign' }, tool_response: {} });
    assert.match(contextOf(result), /ended: branch redesign is merged into main/);
  } finally {
    removeProject(project);
  }
});

test('J2b: deleting the file a rule names marks it stale with a notice', () => {
  const project = makeTemporaryProject({ 'src/utils/date.ts': 'export {}\n' });
  try {
    runHook(project, 'UserPromptSubmit', prompt('always format dates with the helpers in src/utils/date.ts'));
    fs.rmSync(path.join(project, 'src', 'utils', 'date.ts'));
    const start = runHook(project, 'SessionStart', { session_id: 'session-2', source: 'startup' });
    assert.strictEqual(readRecords(project)[0].status, 'stale');
    assert.match(contextOf(start), /references src\/utils\/date.ts, which no longer exists.*Confirm with the user/);
  } finally {
    removeProject(project);
  }
});

test('J2c: "until tomorrow" ends once the fake clock reaches tomorrow', () => {
  const project = makeTemporaryProject();
  try {
    runHook(project, 'UserPromptSubmit', prompt('never deploy until tomorrow'), { now: '2026-12-08T10:00:00.000Z' });
    assert.strictEqual(readRecords(project)[0].status, 'active');
    const later = runHook(project, 'UserPromptSubmit', prompt('what is next?'), { now: '2026-12-10T10:00:00.000Z' });
    assert.strictEqual(readRecords(project)[0].status, 'expired');
    assert.match(contextOf(later), /ended: the date passed/);
  } finally {
    removeProject(project);
  }
});

test('J2c chat path: saying the redesign is merged ends the rule', () => {
  const project = makeTemporaryProject({ 'src/legacy/Cart.tsx': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt(LEGACY_RULE));
    const result = runHook(project, 'UserPromptSubmit', prompt('the redesign is merged now, carry on'));
    assert.strictEqual(readRecords(project)[0].status, 'expired');
    assert.match(contextOf(result), /the user said "the redesign is merged now/);
  } finally {
    removeProject(project);
  }
});

test('J6c: an expired rule never blocks the matching action', () => {
  const project = makeTemporaryProject({ 'src/legacy/Cart.tsx': '' });
  try {
    runHook(project, 'UserPromptSubmit', prompt(LEGACY_RULE));
    runHook(project, 'PreToolUse', editCall(`${project}/src/legacy/Cart.tsx`));
    runHook(project, 'UserPromptSubmit', prompt('the redesign is merged now'));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      assert.strictEqual(denyReasonOf(runHook(project, 'PreToolUse', editCall(`${project}/src/legacy/Cart.tsx`))), null);
    }
  } finally {
    removeProject(project);
  }
});
