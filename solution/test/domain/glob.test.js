// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { matchesGlob, globsOverlap } = require('../../scripts/domain/glob');

const MATCH_TABLE = [
  { path: 'src/legacy/Cart.tsx', glob: 'src/legacy/**', expected: true },
  { path: 'src/legacy/deep/a/b.ts', glob: 'src/legacy/**', expected: true },
  { path: 'src/legacy', glob: 'src/legacy/**', expected: true },
  { path: 'src/legacyx.ts', glob: 'src/legacy/**', expected: false },
  { path: 'src/ui/y.tsx', glob: 'src/api/**', expected: false },
  { path: 'a/b/cart.test.ts', glob: '**/*.{test,spec}.*', expected: true },
  { path: 'cart.spec.js', glob: '**/*.{test,spec}.*', expected: true },
  { path: 'cart.js', glob: '**/*.{test,spec}.*', expected: false },
  { path: 'styles/main.css', glob: '**/*.{css,scss}', expected: true },
  { path: 'src/a.ts', glob: 'src/?.ts', expected: true },
  { path: 'src/ab.ts', glob: 'src/?.ts', expected: false },
  { path: 'SRC/Legacy/x.ts', glob: 'src/legacy/**', expected: true },
];

for (const row of MATCH_TABLE) {
  test(`"${row.path}" ${row.expected ? 'matches' : 'does not match'} "${row.glob}"`, () => {
    assert.strictEqual(matchesGlob(row.path, row.glob), row.expected);
  });
}

test('a folder glob overlaps a glob for a file inside it, but not a sibling folder', () => {
  assert.strictEqual(globsOverlap('src/legacy/**', 'src/legacy/Cart.tsx'), true);
  assert.strictEqual(globsOverlap('src/legacy/**', 'src/api/**'), false);
});
