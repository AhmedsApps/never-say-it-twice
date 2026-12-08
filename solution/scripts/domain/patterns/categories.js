// @ts-check
// Tool categories. Two rules that name different members of the same category
// ("use npm" and "use pnpm") are about the same choice, so the newer one replaces the
// older. The command words also tell the capture code which words are commands.
// Data only.
'use strict';

/** @type {Record<string, string[]>} */
const TOOL_CATEGORIES = {
  'package manager': ['npm', 'pnpm', 'yarn', 'bun', 'pip', 'pipenv', 'poetry', 'uv', 'cargo', 'composer'],
  'test runner': ['jest', 'vitest', 'mocha', 'pytest', 'ava', 'jasmine', 'playwright', 'cypress'],
  formatter: ['prettier', 'biome', 'black', 'rustfmt', 'gofmt', 'eslint', 'ruff'],
  'node version': ['node16', 'node18', 'node20', 'node22', 'node24'],
  'validation library': ['zod', 'yup', 'joi', 'valibot', 'ajv'],
  database: ['postgres', 'postgresql', 'mysql', 'sqlite', 'mongodb', 'redis'],
};

// Words that are clearly commands when they appear in a ban ("don't run make").
const COMMAND_WORDS = [
  ...TOOL_CATEGORIES['package manager'],
  ...TOOL_CATEGORIES['test runner'],
  ...TOOL_CATEGORIES.formatter,
  'npx', 'pnpx', 'node', 'deno', 'make', 'docker', 'git', 'tsc', 'gradle', 'mvn', 'go',
  'python', 'python3', 'curl', 'wget', 'sudo', 'rm', 'kubectl', 'terraform', 'gh',
];

/**
 * Returns the category a word belongs to, or null.
 * @param {string} word
 */
function categoryOf(word) {
  const lowered = word.toLowerCase();
  for (const [category, members] of Object.entries(TOOL_CATEGORIES)) {
    if (members.includes(lowered)) return category;
  }
  return null;
}

module.exports = { TOOL_CATEGORIES, COMMAND_WORDS, categoryOf };
