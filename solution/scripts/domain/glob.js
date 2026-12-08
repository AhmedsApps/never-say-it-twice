// @ts-check
// A small glob matcher for project-relative paths with forward slashes. It handles
// `**`, `*`, `?` and `{a,b}`, which is all the scope rules need, so the plugin can
// stay free of dependencies. Pure. It never touches the disk.
'use strict';

/** @type {Map<string, RegExp>} */
const compiledGlobs = new Map();

/** @param {string} character */
function escapeForRegex(character) {
  return /[.+^${}()|[\]\\]/.test(character) ? `\\${character}` : character;
}

/**
 * Turns a glob into an anchored, case-insensitive regex.
 * "src/legacy/**" matches "src/legacy/Cart.tsx" and "src/legacy/a/b.ts", not "src/legacyx.ts".
 * @param {string} glob
 * @returns {RegExp}
 */
function globToRegExp(glob) {
  const cached = compiledGlobs.get(glob);
  if (cached) return cached;
  let source = '';
  let braceDepth = 0;
  for (let index = 0; index < glob.length; index += 1) {
    const character = glob[index];
    if (character === '*' && glob[index + 1] === '*') {
      const followedBySlash = glob[index + 2] === '/';
      source += followedBySlash ? '(?:.*/)?' : '.*';
      index += followedBySlash ? 2 : 1;
    } else if (character === '*') source += '[^/]*';
    else if (character === '?') source += '[^/]';
    else if (character === '{') { source += '(?:'; braceDepth += 1; }
    else if (character === '}' && braceDepth > 0) { source += ')'; braceDepth -= 1; }
    else if (character === ',' && braceDepth > 0) source += '|';
    else source += escapeForRegex(character);
  }
  const compiled = new RegExp(`^${source}$`, 'i');
  compiledGlobs.set(glob, compiled);
  return compiled;
}

/**
 * True when the relative path matches the glob. A glob for a folder ("src/legacy/**")
 * also matches the folder itself, so a rule about a folder applies to it too.
 * @param {string} relativePath
 * @param {string} glob
 */
function matchesGlob(relativePath, glob) {
  const path = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (globToRegExp(glob).test(path)) return true;
  return glob.endsWith('/**') && path.toLowerCase() === glob.slice(0, -3).toLowerCase();
}

/**
 * True when two globs could match some of the same files. Good enough for deciding
 * whether two rules talk about the same place: equal globs, or one is a folder that
 * contains the other.
 * @param {string} first
 * @param {string} second
 */
function globsOverlap(first, second) {
  if (first.toLowerCase() === second.toLowerCase()) return true;
  const firstBase = first.replace(/\/?\*\*.*$/, '');
  const secondBase = second.replace(/\/?\*\*.*$/, '');
  if (!firstBase || !secondBase) return true;
  return matchesGlob(secondBase, first) || matchesGlob(firstBase, second);
}

module.exports = { globToRegExp, matchesGlob, globsOverlap };
