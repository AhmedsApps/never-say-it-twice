// @ts-check
// The size budget from the design, as a smell test: plugin files stay under about
// 150 lines and functions under about 30, so each one can be read in one sitting.
// When this fails, split along the layer boundary rather than raising the limit.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SCRIPTS_ROOT = path.join(__dirname, '..', '..', 'scripts');
const MAX_FILE_LINES = 150;
const MAX_FUNCTION_LINES = 32;

/** @param {string} directory @returns {string[]} */
function listJavaScriptFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listJavaScriptFiles(entryPath);
    return entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

/**
 * Lengths of functions declared with the `function` keyword, measured from the
 * declaration to the closing brace at the same indentation.
 * @param {string} source
 */
function functionLengths(source) {
  const lines = source.split('\n');
  const lengths = [];
  lines.forEach((line, start) => {
    const declaration = /^(\s*)(?:async\s+)?function\s+(\w+)/.exec(line);
    if (!declaration) return;
    const closing = lines.findIndex((candidate, index) => index > start && candidate === `${declaration[1]}}`);
    if (closing > start) lengths.push({ name: declaration[2], length: closing - start + 1 });
  });
  return lengths;
}

test(`every plugin file stays under ${MAX_FILE_LINES} lines`, () => {
  const tooLong = listJavaScriptFiles(SCRIPTS_ROOT)
    .map((filePath) => ({ filePath, lines: fs.readFileSync(filePath, 'utf8').split('\n').length }))
    .filter((file) => file.lines > MAX_FILE_LINES)
    .map((file) => `${path.relative(SCRIPTS_ROOT, file.filePath)} has ${file.lines} lines`);
  assert.deepStrictEqual(tooLong, []);
});

test(`every named function stays under about ${MAX_FUNCTION_LINES} lines`, () => {
  const tooLong = [];
  for (const filePath of listJavaScriptFiles(SCRIPTS_ROOT)) {
    for (const measured of functionLengths(fs.readFileSync(filePath, 'utf8'))) {
      if (measured.length > MAX_FUNCTION_LINES) tooLong.push(`${path.basename(filePath)} ${measured.name} has ${measured.length} lines`);
    }
  }
  assert.deepStrictEqual(tooLong, []);
});
