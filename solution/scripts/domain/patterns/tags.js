// @ts-check
// Task tags: a rule tagged "commit" comes up when the prompt talks about committing
// or when Claude runs `git commit`, and stays quiet otherwise. Data only.
// Adding a tag is one entry here; nothing else needs to change.
'use strict';

/** @typedef {{name: string, promptRe: RegExp, bashRe: RegExp, example: string, counterExample: string}} TaskTag */

/** @type {TaskTag[]} */
const TASK_TAGS = [
  {
    name: 'commit',
    promptRe: /\bcommit(s|ting|ted)?\b/i,
    bashRe: /\bgit\s+commit\b/,
    example: 'git commit -m "x"',
    counterExample: 'git status',
  },
  {
    name: 'push',
    promptRe: /\bpush(es|ing|ed)?\b/i,
    bashRe: /\bgit\s+push\b/,
    example: 'git push origin main',
    counterExample: 'git pull',
  },
  {
    name: 'deploy',
    promptRe: /\b(deploy\w*|release\w*|ship(ping)?)\b/i,
    bashRe: /\b(deploy|release)\b/,
    example: 'npm run deploy',
    counterExample: 'npm run dev',
  },
  {
    name: 'dependency',
    promptRe: /\b(install\w*|add a package|dependenc(y|ies))\b/i,
    bashRe: /\b(npm|pnpm|yarn|bun|pip3?|cargo|poetry)\s+(add|install|i)\b/,
    example: 'pnpm add zod',
    counterExample: 'pnpm test',
  },
  {
    name: 'test',
    promptRe: /\btest(s|ing)?\b/i,
    bashRe: /\b(test|jest|vitest|pytest|mocha)\b/,
    example: 'npm test',
    counterExample: 'npm run build',
  },
  {
    name: 'migration',
    promptRe: /\b(migrations?|schema)\b/i,
    bashRe: /\bmigrat\w*/,
    example: 'npx prisma migrate dev',
    counterExample: 'npx prisma generate',
  },
  {
    name: 'build',
    promptRe: /\bbuild(s|ing)?\b/i,
    bashRe: /\bbuild\b/,
    example: 'npm run build',
    counterExample: 'npm run lint',
  },
];

module.exports = { TASK_TAGS };
