// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { findCommandSwitch, pickFailure, lessonFromSwitch, findLessonFor } = require('../../scripts/domain/command-switch');

const SWITCHES = [
  { prompt: 'use the test:node scripts instead', expected: { alternative: 'test:node', replaced: null } },
  { prompt: 'Use the test:node script instead.', expected: { alternative: 'test:node', replaced: null } },
  { prompt: 'no, run pnpm test, not npm test', expected: { alternative: 'pnpm test', replaced: 'npm test' } },
  { prompt: 'use pnpm rather than npm', expected: { alternative: 'pnpm', replaced: 'npm' } },
  { prompt: 'switch to pnpm', expected: { alternative: 'pnpm', replaced: null } },
  { prompt: 'just use `make check` instead', expected: { alternative: 'make check', replaced: null } },
];

for (const row of SWITCHES) {
  test(`"${row.prompt}" is read as a command switch`, () => {
    assert.deepStrictEqual(findCommandSwitch(row.prompt), row.expected);
  });
}

const ORDINARY_REQUESTS = [
  'use the blue button instead',
  'switch to the settings tab',
  'please run npm test',
  'use a Map instead of an object',
  'can you use pnpm instead?',
  'switch to dark mode',
  'use TypeScript instead',
  'fix the cart page and use the new helper instead',
];

for (const prompt of ORDINARY_REQUESTS) {
  test(`"${prompt}" is an ordinary request, not a command switch`, () => {
    assert.strictEqual(findCommandSwitch(prompt), null);
  });
}

const npmTestFailure = { command: 'npm test', normalized: 'npm test', errorLine: "'vitest' is not recognized", atCall: 3 };
const deployFailure = { command: 'make deploy', normalized: 'make deploy', errorLine: 'No rule to make target', atCall: 4 };

test('the failure with the same intent is picked, not merely the latest one', () => {
  assert.strictEqual(pickFailure([npmTestFailure, deployFailure], { alternative: 'test:node', replaced: null }), npmTestFailure);
});

test('a named replaced command picks its own failure, and an unrelated switch picks none', () => {
  assert.strictEqual(pickFailure([npmTestFailure, deployFailure], { alternative: 'pnpm', replaced: 'npm' }), npmTestFailure);
  assert.strictEqual(pickFailure([deployFailure], { alternative: 'pnpm', replaced: null }), null);
});

test('a script name after a failed npm command becomes a runnable lesson that blocks the failure', () => {
  const lesson = lessonFromSwitch({ alternative: 'test:node', replaced: null }, npmTestFailure);
  assert.strictEqual(lesson.text, 'In this project run `npm run test:node`, not `npm test`');
  assert.strictEqual(lesson.enforce && lesson.enforce.alt, 'npm run test:node');
  assert.ok(new RegExp(lesson.enforce ? lesson.enforce.cmd : '$^').test('npm test'));
});

test('without a known failure the lesson is kept but blocks nothing', () => {
  const lesson = lessonFromSwitch({ alternative: 'pnpm', replaced: null }, null);
  assert.strictEqual(lesson.text, 'Use `pnpm` instead');
  assert.strictEqual(lesson.enforce, null);
});

test('an alternative that is the failing command itself is never blocked', () => {
  assert.strictEqual(lessonFromSwitch({ alternative: 'npm test', replaced: null }, npmTestFailure).enforce, null);
});

test('an active lesson that already names the alternative is found', () => {
  const lesson = /** @type {any} */ ({ id: 'r12345', status: 'active', kind: 'lesson', enforce: { alt: 'npm run test:node' } });
  assert.strictEqual(findLessonFor([lesson], 'test:node'), lesson);
  assert.strictEqual(findLessonFor([{ ...lesson, status: 'retired' }], 'test:node'), null);
});
