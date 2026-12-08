// @ts-check
// Works out where a rule applies from the words used: explicit paths, "the api
// folder", "this file", area words like "tests", and task tags like "commit". If none
// is found the rule is global. Pure: the caller passes in which paths exist.
// It must never invent a path that the sentence did not name or point at.
'use strict';

const { AREA_WORDS } = require('./patterns/areas');
const { TASK_TAGS } = require('./patterns/tags');

// Path-like tokens: "src/legacy", "src/utils/date.ts", "src/generated/**".
// Not matched: "and/or" survives this regex but is dropped later because no such folder exists.
const PATH_TOKEN = /(?:^|[\s(`'"])((?:\.\/)?[\w.@*-]+(?:\/[\w.@*{},-]*)+)/g;
const STAR_EXTENSION = /(?:^|[\s(`'"])(\*\.[\w{},]+)/g;
const BACKTICKED = /`([^`\s]+)`/g;
const FOLDER_WORD = /\b(?:the|in|inside|under|within)\s+([\w.-]+)\s+(?:folder|dir|directory|module|package|app)\b/gi;
const DEICTIC = /\bthis\s+(file|folder|directory|component|module|page)\b/i;

/** @param {string} token */
function cleanPathToken(token) {
  return token.replace(/^\.\//, '').replace(/[.,;:)'"`]+$/, '').replace(/\/+$/, '');
}

/**
 * Every path-looking token in the text, before checking whether it exists.
 * @param {string} text
 * @returns {string[]}
 */
function findPathMentions(text) {
  const found = new Set();
  for (const match of text.matchAll(PATH_TOKEN)) found.add(cleanPathToken(match[1]));
  for (const match of text.matchAll(STAR_EXTENSION)) found.add(cleanPathToken(match[1]));
  for (const match of text.matchAll(BACKTICKED)) {
    if (/[/*]/.test(match[1]) || /\.\w{1,6}$/.test(match[1])) found.add(cleanPathToken(match[1]));
  }
  return [...found].filter((token) => token && !token.includes('://'));
}

/**
 * @typedef {{directories: string[], existingPaths: string[], lastTouchedFile: string|null}} ScopeFacts
 */

/**
 * Turns one mentioned token into a glob, or null when it is not a real path.
 * @param {string} token
 * @param {ScopeFacts} facts
 */
function globForMention(token, facts) {
  if (token.startsWith('*.')) return `**/${token}`;
  if (/[*?]/.test(token)) return token;
  const lowered = token.toLowerCase();
  if (facts.directories.some((directory) => directory.toLowerCase() === lowered)) return `${token}/**`;
  if (facts.existingPaths.some((existing) => existing.toLowerCase() === lowered)) return token;
  return /\/[^/]*\.\w{1,6}$/.test(token) ? token : null;
}

/** @param {string} text @param {ScopeFacts} facts */
function globsFromFolderWords(text, facts) {
  const globs = [];
  for (const match of text.matchAll(FOLDER_WORD)) {
    const word = match[1].toLowerCase();
    const matching = facts.directories.filter((directory) => directory.toLowerCase().split('/').pop() === word);
    for (const directory of matching) globs.push(`${directory}/**`);
  }
  return globs;
}

/** @param {string} text @param {ScopeFacts} facts */
function globsFromDeictic(text, facts) {
  const match = DEICTIC.exec(text);
  if (!match || !facts.lastTouchedFile) return [];
  if (/^(file|component|page|module)$/i.test(match[1])) return [facts.lastTouchedFile];
  const folder = facts.lastTouchedFile.split('/').slice(0, -1).join('/');
  return folder ? [`${folder}/**`] : [];
}

/**
 * @param {string} text  The rule text, without its reason.
 * @param {ScopeFacts} facts
 * @returns {import('./types').RecordScope}
 */
function inferScope(text, facts) {
  const paths = new Set();
  for (const token of findPathMentions(text)) {
    const glob = globForMention(token, facts);
    if (glob) paths.add(glob);
  }
  for (const glob of globsFromFolderWords(text, facts)) paths.add(glob);
  for (const glob of globsFromDeictic(text, facts)) paths.add(glob);
  for (const area of AREA_WORDS) if (area.re.test(text)) area.globs.forEach((glob) => paths.add(glob));
  const tags = TASK_TAGS.filter((tag) => tag.promptRe.test(text)).map((tag) => tag.name);
  return { global: paths.size === 0 && tags.length === 0, paths: [...paths], tags };
}

/**
 * Things the rule refers to that can disappear: existing paths and code symbols.
 * A symbol must look like code (camelCase, snake_case or call parentheses) so plain
 * words such as `npm` are never treated as anchors.
 * @param {string} text
 * @param {ScopeFacts} facts
 * @returns {string[]}
 */
function findAnchors(text, facts) {
  const existing = new Set(facts.existingPaths.map((item) => item.toLowerCase()));
  const anchors = findPathMentions(text).filter((token) => existing.has(token.toLowerCase()));
  for (const match of text.matchAll(BACKTICKED)) {
    const symbol = match[1].replace(/\(\)$/, '');
    const looksLikeCode = /^[A-Za-z_$][\w$]{2,}$/.test(symbol) && (/[a-z][A-Z]|_/.test(symbol) || match[1].endsWith('()'));
    if (looksLikeCode) anchors.push(symbol);
  }
  return [...new Set(anchors)].slice(0, 5);
}

module.exports = { findPathMentions, inferScope, findAnchors };
