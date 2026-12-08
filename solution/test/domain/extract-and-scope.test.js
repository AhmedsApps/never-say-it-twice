// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { findCandidates, mentionsSensitiveFile } = require('../../scripts/domain/extract');
const { findProposals, findCorrection, isConfirmation } = require('../../scripts/domain/conversation');
const { inferScope, findAnchors } = require('../../scripts/domain/scope');
const { CUES } = require('../../scripts/domain/patterns/cues');
const { TASK_TAGS } = require('../../scripts/domain/patterns/tags');

for (const cue of Object.values(CUES)) {
  test(`the ${cue.name} cue matches its example and not its counter-example`, () => {
    assert.ok(cue.re.test(cue.example), cue.example);
    assert.ok(!cue.re.test(cue.counterExample), cue.counterExample);
  });
}

for (const tag of TASK_TAGS) {
  test(`the ${tag.name} tag fires on "${tag.example}" and not on "${tag.counterExample}"`, () => {
    assert.ok(tag.bashRe.test(tag.example));
    assert.ok(!tag.bashRe.test(tag.counterExample));
  });
}

test('a rule with a because clause is split into text and reason', () => {
  const [candidate] = findCandidates('we use pnpm, not npm, because the lockfile is pnpm-lock.yaml', 3);
  assert.strictEqual(candidate.text, 'We use pnpm, not npm');
  assert.strictEqual(candidate.why, 'the lockfile is pnpm-lock.yaml');
  assert.strictEqual(candidate.kind, 'rule');
});

test('a "let\'s go with" sentence is a decision and has no reason when none is given', () => {
  const [candidate] = findCandidates("let's go with zod for validation from now on", 3);
  assert.strictEqual(candidate.kind, 'decision');
  assert.strictEqual(candidate.why, null);
});

test('questions, one-off requests and plain tasks are not captured', () => {
  assert.deepStrictEqual(findCandidates('should we always use pnpm?', 3), []);
  assert.deepStrictEqual(findCandidates("don't run the tests for now", 3), []);
  assert.deepStrictEqual(findCandidates('fix the typo in the header', 3), []);
});

test('two rules in one prompt are both found, and the cap is respected', () => {
  const prompt = 'we use pnpm here because of workspaces; leave src/legacy alone until the redesign branch is merged';
  assert.strictEqual(findCandidates(prompt, 3).length, 2);
  assert.strictEqual(findCandidates(prompt, 1).length, 1);
});

test('a follow-up "It\'s because" sentence becomes the reason', () => {
  const [candidate] = findCandidates("Never edit the generated client. It's because it is rebuilt on every deploy.", 3);
  assert.strictEqual(candidate.why, 'it is rebuilt on every deploy');
});

test('assistant proposals, confirmations and corrections are recognised', () => {
  const [proposal] = findProposals('I suggest Postgres because it handles JSON well.');
  assert.strictEqual(proposal.text, 'Postgres');
  assert.strictEqual(proposal.why, 'it handles JSON well');
  assert.ok(isConfirmation('yes do it'));
  assert.deepStrictEqual(findCorrection('no, tests need DOCKER=1 set'), { text: 'Tests need DOCKER=1 set', why: null });
});

test('prompts that name secrets files are recognised so they are never captured', () => {
  assert.ok(mentionsSensitiveFile('always load keys from .env.local'));
  assert.ok(!mentionsSensitiveFile('always load keys from the vault'));
});

const FACTS = { directories: ['src', 'src/api', 'src/legacy', 'src/ui'], existingPaths: ['src/legacy', 'src/utils/date.ts'], lastTouchedFile: 'src/ui/Button.tsx' };

test('an existing folder becomes a folder glob and a missing word/word token is ignored', () => {
  assert.deepStrictEqual(inferScope("don't touch src/legacy and/or the rest", FACTS).paths, ['src/legacy/**']);
});

test('"in the api folder" resolves to the matching project folder', () => {
  assert.deepStrictEqual(inferScope('in the api folder always validate input with zod', FACTS).paths, ['src/api/**']);
});

test('"this file" resolves to the file touched last', () => {
  assert.deepStrictEqual(inferScope('never reformat this file', FACTS).paths, ['src/ui/Button.tsx']);
});

test('task words become tags and a rule with nothing specific is global', () => {
  assert.deepStrictEqual(inferScope('always run lint before committing', FACTS).tags, ['commit']);
  assert.strictEqual(inferScope('we use pnpm', FACTS).global, true);
});

test('anchors keep existing paths and code-looking symbols, not plain command words', () => {
  assert.deepStrictEqual(findAnchors('use `formatPrice` from src/utils/date.ts, never `npm`', FACTS), ['src/utils/date.ts', 'formatPrice']);
});
