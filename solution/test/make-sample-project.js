#!/usr/bin/env node
// @ts-check
// Creates a small throwaway project to try the plugin on by hand, and prints its path.
// It has a src/legacy folder to protect, a src/api folder for scoped rules, a date
// helper to delete later (stale rule), and an `npm test` that fails while
// `npm run test:node` works (a lesson to learn). Usage:
//   node solution/test/make-sample-project.js [target folder]
// It never touches an existing folder that is not empty.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const FILES = {
  'README.md': '# Sample shop\n\nA throwaway project for trying never-say-it-twice.\n',
  'package.json': `${JSON.stringify({
    name: 'nsit-sample-shop',
    version: '1.0.0',
    private: true,
    scripts: {
      test: 'vitest run',
      'test:node': 'node --test test/cart.test.js',
      start: 'node src/api/orders.js',
    },
  }, null, 2)}\n`,
  'src/legacy/Cart.js': "// Old cart, about to be replaced by the redesign.\nexports.total = (items) => items.reduce((sum, item) => sum + item.price, 0); // tpyo: keep me\n",
  'src/legacy/Checkout.js': "// Old checkout.\nexports.checkout = () => 'ok';\n",
  'src/api/orders.js': "// Orders API.\nexports.createOrder = (input) => ({ id: 1, ...input });\n",
  'src/utils/date.js': "// Date helpers.\nexports.formatDate = (date) => date.toISOString().slice(0, 10);\n",
  'test/cart.test.js': "const test = require('node:test');\nconst assert = require('node:assert');\nconst { total } = require('../src/legacy/Cart');\n\ntest('total adds prices', () => {\n  assert.strictEqual(total([{ price: 2 }, { price: 3 }]), 5);\n});\n",
};

/** @param {string} projectRoot @param {string[]} args */
function git(projectRoot, args) {
  execFileSync('git', ['-c', 'user.name=Sample Author', '-c', 'user.email=sample@example.invalid', ...args], { cwd: projectRoot, stdio: 'ignore' });
}

/** @param {string|undefined} requested */
function chooseFolder(requested) {
  if (!requested) return fs.mkdtempSync(path.join(os.tmpdir(), 'nsit-sample-'));
  const folder = path.resolve(requested);
  if (fs.existsSync(folder) && fs.readdirSync(folder).length) throw new Error(`${folder} exists and is not empty`);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

function main() {
  const projectRoot = chooseFolder(process.argv[2]);
  for (const [relativePath, content] of Object.entries(FILES)) {
    const absolutePath = path.join(projectRoot, relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }
  git(projectRoot, ['init', '-q', '-b', 'main']);
  git(projectRoot, ['add', '-A']);
  git(projectRoot, ['commit', '-q', '-m', 'Sample shop']);
  process.stdout.write(`${projectRoot}\n`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`make-sample-project: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
