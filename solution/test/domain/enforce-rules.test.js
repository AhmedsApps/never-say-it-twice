// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { extractEnforce, decide, commandSegments } = require('../../scripts/domain/enforce-rules');
const { makeRecord } = require('../../scripts/domain/record');

const NOW = '2026-12-08T10:00:00.000Z';
const SETTINGS = { enforce: 'block', strikesToBlock: 2 };
const scoped = (/** @type {string[]} */ paths) => ({ global: false, paths, tags: [] });
const GLOBAL = { global: true, paths: [], tags: [] };

test('a path ban becomes an Edit glob', () => {
  assert.deepStrictEqual(extractEnforce('Never edit src/generated/**', 'rule', scoped(['src/generated/**'])),
    { tool: 'Edit', glob: 'src/generated/**', cmd: null, alt: null, mode: 'block' });
  assert.strictEqual(extractEnforce('Leave src/legacy alone', 'rule', scoped(['src/legacy/**']))?.glob, 'src/legacy/**');
});

test('"use A, not B" bans B and suggests A', () => {
  const enforce = extractEnforce('We use pnpm, not npm', 'rule', GLOBAL);
  assert.strictEqual(enforce?.alt, 'pnpm');
  assert.ok(enforce && new RegExp(enforce.cmd || '').test('npm test'));
  assert.ok(enforce && !new RegExp(enforce.cmd || '').test('pnpm test'));
});

test('a ban of a plain word that is not a command is not enforced', () => {
  assert.strictEqual(extractEnforce('Never use semicolons', 'rule', GLOBAL), null);
  assert.ok(extractEnforce("Don't run `make`", 'rule', GLOBAL));
});

test('decisions and facts are never enforced', () => {
  assert.strictEqual(extractEnforce('We use pnpm, not npm', 'decision', GLOBAL), null);
});

test('command segments split on shell operators and drop leading variables', () => {
  assert.deepStrictEqual(commandSegments('cd app && FOO=1 npm test | tee log'), ['cd app', 'npm test', 'tee log']);
});

const generatedRule = (/** @type {number} */ strikes, status = 'active') => makeRecord({
  text: 'Never edit src/generated/**', status: /** @type {any} */ (status), strikes,
  scope: scoped(['src/generated/**']), enforce: { tool: 'Edit', glob: 'src/generated/**', cmd: null, alt: null, mode: 'block' },
}, NOW);
const editGenerated = { toolName: 'Edit', filePath: 'src/generated/api.ts', command: null };

const DECISION_TABLE = [
  { name: 'the first break is allowed with a reminder', record: generatedRule(0), settings: SETTINGS, verdict: 'remind' },
  { name: 'the second break is denied', record: generatedRule(1), settings: SETTINGS, verdict: 'deny' },
  { name: 'strikesToBlock=1 denies the first break', record: generatedRule(0), settings: { enforce: 'block', strikesToBlock: 1 }, verdict: 'deny' },
  { name: 'enforce=warn never denies', record: generatedRule(5), settings: { enforce: 'warn', strikesToBlock: 2 }, verdict: 'remind' },
  { name: 'enforce=off does nothing at all', record: generatedRule(5), settings: { enforce: 'off', strikesToBlock: 2 }, verdict: 'allow' },
  { name: 'an expired rule never blocks', record: generatedRule(5, 'expired'), settings: SETTINGS, verdict: 'allow' },
];

for (const row of DECISION_TABLE) {
  test(`decide: ${row.name}`, () => {
    assert.strictEqual(decide([row.record], editGenerated, row.settings).verdict, row.verdict);
  });
}

test('an edit outside the banned glob is allowed', () => {
  assert.strictEqual(decide([generatedRule(5)], { toolName: 'Edit', filePath: 'src/app.ts', command: null }, SETTINGS).verdict, 'allow');
});
