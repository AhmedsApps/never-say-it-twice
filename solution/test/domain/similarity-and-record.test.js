// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { meaningfulWords, textSimilarity, sharedWordCount } = require('../../scripts/domain/similarity');
const { makeRecord, migrateStoredMemory, recordIdFor } = require('../../scripts/domain/record');

const NOW = '2026-12-08T10:00:00.000Z';

test('meaningful words drop stopwords and fold word endings together', () => {
  assert.deepStrictEqual([...meaningfulWords('We always run the linter before committing')].sort(), ['commit', 'linter']);
});

test('two wordings of the same rule are highly similar, different rules are not', () => {
  assert.ok(textSimilarity('always run the linter before you commit', 'remember to run the linter before committing') >= 0.6);
  assert.ok(textSimilarity('never edit src/generated', 'never edit src/legacy') < 0.6);
});

test('shared word count finds prompts that talk about a lesson', () => {
  assert.strictEqual(sharedWordCount('tests need DOCKER set', 'why do the tests fail without docker'), 2);
});

test('makeRecord fills every field and treats a record without paths or tags as global', () => {
  const record = makeRecord({ text: 'we use pnpm' }, NOW);
  assert.strictEqual(record.kind, 'rule');
  assert.strictEqual(record.status, 'active');
  assert.strictEqual(record.scope.global, true);
  assert.strictEqual(record.source.at, NOW);
  assert.strictEqual(record.id, recordIdFor('we use pnpm'));
});

test('makeRecord refuses an unknown kind instead of storing it', () => {
  assert.throws(() => makeRecord({ text: 'x', kind: /** @type {any} */ ('wish') }, NOW));
});

test('migrating stored memory skips broken entries and keeps the good ones', () => {
  const records = migrateStoredMemory({ v: 1, records: [{ text: 'keep me' }, { text: '' }, null] }, NOW);
  assert.strictEqual(records.length, 1);
  assert.strictEqual(records[0].text, 'keep me');
});
