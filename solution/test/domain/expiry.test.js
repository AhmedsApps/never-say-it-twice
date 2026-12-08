// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseExpiry, findEndedRules, findRulesEndedInChat } = require('../../scripts/domain/expiry');
const { findStaleRules } = require('../../scripts/domain/staleness');
const { makeRecord } = require('../../scripts/domain/record');

const NOW = new Date(2026, 11, 8, 11, 0); // Tuesday 8 Dec 2026, 11:00 local time
const NOW_ISO = NOW.toISOString();

const PARSE_TABLE = [
  { text: "Don't touch src/legacy until the redesign branch is merged", kind: 'branch-merged', arg: 'redesign' },
  { text: 'Keep the flag until PR #42 is merged', kind: 'pr-merged', arg: '42' },
  { text: 'Use the shim until src/old/shim.ts is removed', kind: 'path-removed', arg: 'src/old/shim.ts' },
  { text: 'Pin the version until we upgrade to react 19', kind: 'version', arg: 'react@19' },
  { text: 'No deploys until tomorrow', kind: 'date', arg: null },
  { text: 'Freeze the API until the audit is over', kind: 'manual', arg: 'the audit is over' },
  { text: 'Always run lint before committing', kind: 'none', arg: null },
];

for (const row of PARSE_TABLE) {
  test(`"${row.text}" gives a ${row.kind} condition`, () => {
    const expires = parseExpiry(row.text, NOW);
    assert.strictEqual(expires.kind, row.kind);
    assert.strictEqual(expires.arg, row.arg);
  });
}

test('"until tomorrow" ends at the start of the next local day, "until Friday" at the start of Friday', () => {
  assert.strictEqual(parseExpiry('no deploys until tomorrow', NOW).at, new Date(2026, 11, 9).toISOString());
  assert.strictEqual(parseExpiry('no deploys until Friday', NOW).at, new Date(2026, 11, 11).toISOString());
  assert.strictEqual(parseExpiry('no deploys until 2026-12-15', NOW).at, new Date(2026, 11, 15).toISOString());
  assert.strictEqual(parseExpiry('no deploys until Jan 5', NOW).at, new Date(2027, 0, 5).toISOString());
});

/** @param {any} expires */
const ruleWith = (expires, anchors = []) => makeRecord({ text: 'Rule', expires, anchors }, NOW_ISO);

/** @param {Partial<Record<string, any>>} overrides */
function factsWith(overrides) {
  return {
    nowMs: NOW.getTime(), defaultBranch: () => 'main', mergedBranchNames: () => [], mergeCommitLines: () => [],
    commitsMentioningPr: () => [], pathExists: () => true, findMovedFile: () => null, symbolExists: () => true,
    packageMajorVersion: () => null, ...overrides,
  };
}

test('a branch condition ends when a merged branch holds every word of the phrase', () => {
  const rule = ruleWith({ kind: 'branch-merged', arg: 'redesign', text: 'until the redesign is merged' });
  assert.deepStrictEqual(findEndedRules([rule], factsWith({})), []);
  const [change] = findEndedRules([rule], factsWith({ mergedBranchNames: () => ['main', 'feature/redesign'] }));
  assert.match(change.reason, /feature\/redesign is merged into main/);
});

test('a branch that was already merged when the rule was said does not end it', () => {
  const rule = ruleWith({ kind: 'branch-merged', arg: 'redesign', text: 'x', alreadyMerged: ['redesign'] });
  assert.deepStrictEqual(findEndedRules([rule], factsWith({ mergedBranchNames: () => ['redesign'] })), []);
});

test('unknown git state (null) never ends a rule', () => {
  const rule = ruleWith({ kind: 'branch-merged', arg: 'redesign', text: 'x' });
  assert.deepStrictEqual(findEndedRules([rule], factsWith({ mergedBranchNames: () => null, mergeCommitLines: () => null })), []);
});

test('a date condition ends once the clock passes it', () => {
  const rule = ruleWith(parseExpiry('until tomorrow', NOW));
  assert.strictEqual(findEndedRules([rule], factsWith({})).length, 0);
  assert.strictEqual(findEndedRules([rule], factsWith({ nowMs: new Date(2026, 11, 9, 9).getTime() })).length, 1);
});

test('the user saying the condition is met ends the rule; a question does not', () => {
  const rule = ruleWith({ kind: 'branch-merged', arg: 'redesign', text: 'until the redesign is merged' });
  assert.strictEqual(findRulesEndedInChat([rule], 'good news: the redesign is merged now').length, 1);
  assert.strictEqual(findRulesEndedInChat([rule], 'is the redesign merged now?').length, 0);
  assert.strictEqual(findRulesEndedInChat([rule], 'the checkout is merged now').length, 0);
});

test('a missing anchor file marks the rule stale and suggests where it moved', () => {
  const rule = ruleWith({ kind: 'none', arg: null, text: null }, ['src/utils/date.ts']);
  const [change] = findStaleRules([rule], factsWith({ pathExists: () => false, findMovedFile: () => 'src/lib/date.ts' }));
  assert.strictEqual(change.status, 'stale');
  assert.match(change.reason, /now at src\/lib\/date.ts\?/);
});

test('a symbol anchor is stale only when git says it is gone, not when git cannot tell', () => {
  const rule = ruleWith({ kind: 'none', arg: null, text: null }, ['formatPrice']);
  assert.strictEqual(findStaleRules([rule], factsWith({ symbolExists: () => false })).length, 1);
  assert.strictEqual(findStaleRules([rule], factsWith({ symbolExists: () => null })).length, 0);
});
