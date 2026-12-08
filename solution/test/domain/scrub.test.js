// @ts-check
// Secret scrubbing, pattern by pattern, using the examples kept next to each pattern.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { scrubText, containsSecret, scrubDeep, deepContainsSecret } = require('../../scripts/domain/scrub');
const { SECRET_PATTERNS } = require('../../scripts/domain/patterns/secrets');

for (const pattern of SECRET_PATTERNS) {
  test(`the ${pattern.name} pattern removes its example and leaves its counter-example alone`, () => {
    const scrubbed = scrubText(`before ${pattern.example} after`);
    assert.ok(!scrubbed.includes(pattern.example), scrubbed);
    assert.strictEqual(containsSecret(scrubbed), false, scrubbed);
    assert.strictEqual(scrubText(pattern.counterExample), pattern.counterExample);
  });
}

test('a long mixed-case random token is treated as a secret but a git sha is not', () => {
  const generated = 'Qw3' + 'rTy7uIo9pAs2dFg4hJk6lZx8cVb1nM5';
  const gitSha = '9f8e7d6c5b4a39281706f5e4d3c2b1a098765432';
  assert.strictEqual(scrubText(`key ${generated}`), 'key [REDACTED]');
  assert.strictEqual(scrubText(`merged at ${gitSha}`), `merged at ${gitSha}`);
});

test('ordinary rule text and paths pass through unchanged', () => {
  const text = 'Do not edit src/legacy/** until the redesign branch is merged; author: Ana';
  assert.strictEqual(scrubText(text), text);
});

test('scrubDeep cleans every string inside a record and keeps the keys', () => {
  const secret = 'tok' + 'en=abc123';
  const record = { id: 'r1', why: `because ${secret}`, nested: { list: [secret] } };
  const scrubbed = scrubDeep(record);
  assert.deepStrictEqual(Object.keys(scrubbed), ['id', 'why', 'nested']);
  assert.strictEqual(deepContainsSecret(scrubbed), false);
  assert.strictEqual(scrubbed.why, 'because token=[REDACTED]');
});
