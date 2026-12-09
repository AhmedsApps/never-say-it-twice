// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const failures = require('../../scripts/domain/failures');

const NORMALIZE_TABLE = [
  { command: 'npm test', expected: 'npm test' },
  { command: 'npm run build -- --watch', expected: 'npm run build' },
  { command: 'cd app && CI=1 npm test', expected: 'npm test' },
  { command: 'pytest -x tests/unit', expected: 'pytest tests/unit' },
];

for (const row of NORMALIZE_TABLE) {
  test(`"${row.command}" normalises to "${row.expected}"`, () => {
    assert.strictEqual(failures.normalizeCommand(row.command), row.expected);
  });
}

test('the first telling error line is kept and the exit code line is skipped', () => {
  assert.strictEqual(failures.firstErrorLine("Exit code 1\n> jest\nError: Cannot find module 'vitest'\nat x"), "Error: Cannot find module 'vitest'");
});

test('npm script banners are skipped and a Windows "not recognized" line is the telling one', () => {
  const windowsError = [
    'Exit code 1', '', '> shop@1.0.0 test', '> vitest run', '',
    "'vitest' is not recognized as an internal or external command,", 'operable program or batch file.',
  ].join('\n');
  assert.strictEqual(failures.firstErrorLine(windowsError), "'vitest' is not recognized as an internal or external command,");
});

test('a secret inside the error line is scrubbed before it is kept', () => {
  const line = failures.firstErrorLine(`Exit code 1\nerror: auth failed for tok${'en'}=abc123def`);
  assert.doesNotMatch(line, /abc123def/);
});

const npmFailure = { command: 'npm test', normalized: 'npm test', errorLine: "Cannot find module 'vitest'", atCall: 3 };

test('a different command with the same intent within 8 calls fixes the failure', () => {
  assert.strictEqual(failures.findFixedFailure([npmFailure], 'pnpm test', 5), npmFailure);
});

test('the same command, an unrelated command, or one too late does not pair', () => {
  assert.strictEqual(failures.findFixedFailure([npmFailure], 'npm test', 5), null);
  assert.strictEqual(failures.findFixedFailure([npmFailure], 'ls -la', 5), null);
  assert.strictEqual(failures.findFixedFailure([npmFailure], 'pnpm test', 20), null);
});

test('a fix produces a lesson that blocks the failing command and suggests the working one', () => {
  const lesson = failures.lessonFromFix(npmFailure, 'pnpm test');
  assert.strictEqual(lesson.text, 'In this project run `pnpm test`, not `npm test`');
  assert.strictEqual(lesson.enforce.alt, 'pnpm test');
  assert.ok(new RegExp(lesson.enforce.cmd).test('npm test'));
});

test('the same failure twice counts as a command that keeps failing', () => {
  const twice = failures.rememberFailure([npmFailure], { ...npmFailure, atCall: 4 });
  assert.ok(failures.keepsFailing(twice, npmFailure));
  assert.ok(!failures.keepsFailing([npmFailure], npmFailure));
});
