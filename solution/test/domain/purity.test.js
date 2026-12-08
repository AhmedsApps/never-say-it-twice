// @ts-check
// Keeps the domain layer pure: no disk, no processes, no environment, no clock.
// If this fails, move the side effect into infra/ and pass the fact in instead.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const DOMAIN_ROOT = path.join(__dirname, '..', '..', 'scripts', 'domain');
const FORBIDDEN = [
  { name: 'fs', re: /require\(['"](node:)?fs['"]\)/ },
  { name: 'child_process', re: /child_process/ },
  { name: 'process.*', re: /\bprocess\./ },
  { name: 'Date.now', re: /Date\.now/ },
  { name: 'new Date() without arguments', re: /new Date\(\)/ },
];

/** @param {string} directory @returns {string[]} */
function listJavaScriptFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listJavaScriptFiles(entryPath);
    return entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

test('domain files never touch the disk, processes, the environment or the clock', () => {
  const problems = [];
  for (const filePath of listJavaScriptFiles(DOMAIN_ROOT)) {
    const source = fs.readFileSync(filePath, 'utf8');
    for (const rule of FORBIDDEN) {
      if (rule.re.test(source)) problems.push(`${path.relative(DOMAIN_ROOT, filePath)} uses ${rule.name}`);
    }
  }
  assert.deepStrictEqual(problems, []);
});

test('domain files never import from services, handlers or infra', () => {
  const problems = [];
  for (const filePath of listJavaScriptFiles(DOMAIN_ROOT)) {
    const source = fs.readFileSync(filePath, 'utf8');
    if (/require\(['"]\.\.?\/(\.\.\/)*(services|handlers|infra)\//.test(source)) problems.push(path.basename(filePath));
  }
  assert.deepStrictEqual(problems, []);
});
