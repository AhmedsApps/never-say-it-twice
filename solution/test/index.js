// @ts-check
// Lets `node --test solution/test` work on every Node version. Newer Node treats a
// folder argument as a module path, so this file is what it loads; it pulls in every
// *.test.js file below it. Plain `node --test` with a glob works as well.
'use strict';

const fs = require('fs');
const path = require('path');

/** @param {string} directory @returns {string[]} */
function findTestFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findTestFiles(entryPath);
    return entry.name.endsWith('.test.js') ? [entryPath] : [];
  });
}

for (const testFile of findTestFiles(__dirname).sort()) require(testFile);
