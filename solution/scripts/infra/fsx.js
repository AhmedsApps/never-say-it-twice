// @ts-check
// File-system access for the plugin: path normalising, existence checks, small
// directory walks and atomic writes that survive Windows file locking. All path
// quirks (backslashes, case) are handled here so the rest sees "src/api/x.ts".
// It must never write outside the project, and never follow node_modules or .git.
'use strict';

const fs = require('fs');
const path = require('path');

const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.claude']);
const IS_CASE_INSENSITIVE = process.platform === 'win32' || process.platform === 'darwin';

/**
 * Makes a path project-relative with forward slashes. Returns null for paths outside
 * the project, because rules never apply there.
 * @param {string} projectRoot
 * @param {string} filePath
 */
function toProjectPath(projectRoot, filePath) {
  if (!filePath) return null;
  const absolute = path.resolve(projectRoot, filePath);
  let relative = path.relative(projectRoot, absolute);
  if (IS_CASE_INSENSITIVE && relative.startsWith('..')) {
    relative = path.relative(projectRoot.toLowerCase(), absolute.toLowerCase());
  }
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

/**
 * Lists project folders up to the given depth, as relative paths.
 * Used to resolve "in the api folder" to "src/api".
 * @param {string} projectRoot
 * @param {number} maxDepth
 * @returns {string[]}
 */
function listDirectories(projectRoot, maxDepth) {
  const found = [];
  const queue = [{ relative: '', depth: 0 }];
  while (queue.length && found.length < 2000) {
    const current = /** @type {{relative: string, depth: number}} */ (queue.shift());
    for (const entry of readDirectorySafely(path.join(projectRoot, current.relative))) {
      if (!entry.isDirectory() || SKIPPED_DIRECTORIES.has(entry.name)) continue;
      const relative = current.relative ? `${current.relative}/${entry.name}` : entry.name;
      found.push(relative);
      if (current.depth + 1 < maxDepth) queue.push({ relative, depth: current.depth + 1 });
    }
  }
  return found;
}

/**
 * Looks for a file with the given name anywhere in the project, visiting at most
 * `entryLimit` entries so a huge repo cannot slow a hook down.
 * @param {string} projectRoot
 * @param {string} baseName
 * @param {number} entryLimit
 * @returns {string|null}
 */
function findFileByName(projectRoot, baseName, entryLimit) {
  const queue = [''];
  let visited = 0;
  while (queue.length && visited < entryLimit) {
    const relative = /** @type {string} */ (queue.shift());
    for (const entry of readDirectorySafely(path.join(projectRoot, relative))) {
      visited += 1;
      const entryPath = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory() && !SKIPPED_DIRECTORIES.has(entry.name)) queue.push(entryPath);
      else if (entry.name.toLowerCase() === baseName.toLowerCase()) return entryPath;
    }
  }
  return null;
}

/** @param {string} directory */
function readDirectorySafely(directory) {
  try {
    return fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * @param {string} projectRoot
 * @param {string} relativePath
 */
function existsInProject(projectRoot, relativePath) {
  return fs.existsSync(path.join(projectRoot, relativePath));
}

/** @param {string} filePath */
function readTextIfPresent(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

/** @param {string} filePath */
function readJsonIfPresent(filePath) {
  const text = readTextIfPresent(filePath);
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * Writes through a temp file and a rename so readers never see half a file. On
 * Windows the rename can fail with EPERM while another process has the file open,
 * so it retries briefly and then falls back to writing in place.
 * @param {string} filePath
 * @param {string} text
 */
function writeTextAtomically(filePath, text) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, text, 'utf8');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      fs.renameSync(temporaryPath, filePath);
      return;
    } catch {
      pauseBriefly(20);
    }
  }
  fs.writeFileSync(filePath, text, 'utf8');
  fs.rmSync(temporaryPath, { force: true });
}

/** @param {number} milliseconds */
function pauseBriefly(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

module.exports = {
  toProjectPath, listDirectories, findFileByName, existsInProject,
  readTextIfPresent, readJsonIfPresent, writeTextAtomically, pauseBriefly, IS_CASE_INSENSITIVE,
};
