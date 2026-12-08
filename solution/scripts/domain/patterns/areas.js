// @ts-check
// Area words that stand for a family of files: "tests" means every test file, wherever
// it lives. Each entry maps one word pattern to the globs it stands for. Data only.
'use strict';

/** @typedef {{name: string, re: RegExp, globs: string[], example: string, counterExample: string}} AreaWord */

/** @type {AreaWord[]} */
const AREA_WORDS = [
  {
    name: 'tests',
    re: /\b(tests|test files|specs)\b/i,
    globs: ['**/*.{test,spec}.*', '**/{test,tests,__tests__}/**'],
    example: 'in tests always use fake timers',
    counterExample: 'run the test command',
  },
  {
    name: 'migrations',
    re: /\bmigrations\b/i,
    globs: ['**/migrations/**'],
    example: 'never edit old migrations',
    counterExample: 'we migrated last year',
  },
  {
    name: 'styles',
    re: /\b(styles|stylesheets|css)\b/i,
    globs: ['**/*.{css,scss}'],
    example: 'in css use rem units',
    counterExample: 'keep the style consistent',
  },
  {
    name: 'docs',
    re: /\b(docs|documentation)\b/i,
    globs: ['**/*.md', 'docs/**'],
    example: 'docs are written in British English',
    counterExample: 'the doctor said',
  },
];

module.exports = { AREA_WORDS };
