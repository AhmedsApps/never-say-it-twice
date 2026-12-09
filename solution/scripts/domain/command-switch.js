// @ts-check
// Job 4, the chat side: "use the test:node scripts instead", "run pnpm test, not npm
// test", "switch to pnpm". The user is telling Claude which command works here, often
// right after one failed. Pure. It only fires when the named thing looks like a
// command or script, so "use the blue button instead" stays an ordinary request.
'use strict';

const { splitSentences, tidy } = require('./extract');
const { CUES } = require('./patterns/cues');
const { normalizeCommand, sharesIntent, lessonFromFix } = require('./failures');

// Command words common enough to trust on their own; anything else needs a colon
// (an npm script such as test:node) or backticks.
const KNOWN_TOOLS = new Set([
  'npm', 'pnpm', 'yarn', 'bun', 'npx', 'node', 'deno', 'make', 'cargo', 'go', 'pytest', 'python', 'pip', 'poetry',
  'uv', 'tox', 'docker', 'gradle', 'mvn', 'dotnet', 'jest', 'vitest', 'mocha', 'tsc', 'eslint', 'prettier', 'just',
]);
const PACKAGE_RUNNERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const NAME = '`[^`]+`|[\\w.:/@-]+(?:\\s+[\\w.:/@=-]+){0,2}?';
const FILLER = '(?:\\s+(?:scripts?|commands?|one))?';
const LEAD = '^(?:just\\s+|please\\s+)?';
const SWITCH_FORMS = [
  new RegExp(`${LEAD}(?:use|run)\\s+(?:the\\s+)?(${NAME})${FILLER},?\\s+(?:not|rather than|instead of)\\s+(?:the\\s+)?(${NAME})${FILLER}$`, 'i'),
  new RegExp(`${LEAD}(?:use|run)\\s+(?:the\\s+)?(${NAME})${FILLER}\\s+instead$`, 'i'),
  new RegExp(`${LEAD}switch\\s+(?:over\\s+)?to\\s+(?:the\\s+)?(${NAME})${FILLER}$`, 'i'),
];

/** @param {string} name */
function isCommandLike(name) {
  if (/^`.+`$/.test(name)) return true;
  const firstWord = name.split(/\s+/)[0].toLowerCase();
  return KNOWN_TOOLS.has(firstWord) || firstWord.includes(':');
}

/** @param {string} name */
function unquote(name) {
  return name.replace(/^`|`$/g, '').trim();
}

/**
 * The command the user switched to, and the one they switched away from if named.
 * @param {string} prompt
 * @returns {{alternative: string, replaced: string|null}|null}
 */
function findCommandSwitch(prompt) {
  for (const sentence of splitSentences(prompt)) {
    if (CUES.question.re.test(sentence)) continue;
    const text = tidy(sentence);
    for (const form of SWITCH_FORMS) {
      const match = form.exec(text);
      if (match && isCommandLike(match[1])) return { alternative: unquote(match[1]), replaced: match[2] ? unquote(match[2]) : null };
    }
  }
  return null;
}

/**
 * The failed command this switch answers: the one the user named, else one with the
 * same intent ("test:node" answers "npm test"), else a package manager swapped for another.
 * @param {import('./failures').Failure[]} failures
 * @param {{alternative: string, replaced: string|null}} commandSwitch
 */
function pickFailure(failures, commandSwitch) {
  const recentFirst = [...failures].reverse();
  const { alternative, replaced } = commandSwitch;
  if (replaced) {
    const named = normalizeCommand(replaced);
    return recentFirst.find((failure) => failure.normalized === named || failure.normalized.startsWith(`${named} `)) || null;
  }
  const sameIntent = recentFirst.find((failure) => sharesIntent(failure.command, alternative));
  if (sameIntent) return sameIntent;
  const swappedRunner = PACKAGE_RUNNERS.has(alternative.toLowerCase());
  return swappedRunner ? recentFirst.find((failure) => PACKAGE_RUNNERS.has(failure.normalized.split(' ')[0])) || null : null;
}

/**
 * The runnable form of the alternative: a bare script name "test:node" after a failed
 * "npm test" becomes "npm run test:node".
 * @param {string} alternative
 * @param {import('./failures').Failure|null} failure
 */
function runnableAlternative(alternative, failure) {
  const runner = failure ? failure.normalized.split(' ')[0] : '';
  const isScriptName = !/\s/.test(alternative) && alternative.includes(':');
  return isScriptName && PACKAGE_RUNNERS.has(runner) ? `${runner} run ${alternative}` : alternative;
}

/**
 * The lesson to store. With a known failed command it blocks that command and names
 * the alternative; without one it is a plain lesson the user can still read.
 * @param {{alternative: string, replaced: string|null}} commandSwitch
 * @param {import('./failures').Failure|null} failure
 */
function lessonFromSwitch(commandSwitch, failure) {
  const alternative = runnableAlternative(commandSwitch.alternative, failure);
  if (failure && normalizeCommand(alternative) !== failure.normalized) return lessonFromFix(failure, alternative);
  const text = commandSwitch.replaced ? `Use \`${alternative}\`, not \`${commandSwitch.replaced}\`` : `Use \`${alternative}\` instead`;
  return { text, why: failure ? failure.errorLine : null, enforce: null };
}

/**
 * An active lesson that already points at this alternative, so a repeat adds nothing.
 * @param {import('./types').MemoryRecord[]} records
 * @param {string} alternative
 */
function findLessonFor(records, alternative) {
  const wanted = alternative.toLowerCase();
  return records.find((record) => record.status === 'active' && record.kind === 'lesson' &&
    Boolean(record.enforce && record.enforce.alt && record.enforce.alt.toLowerCase().includes(wanted))) || null;
}

module.exports = { findCommandSwitch, pickFailure, lessonFromSwitch, findLessonFor };
