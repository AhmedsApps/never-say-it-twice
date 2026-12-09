// @ts-check
// Job 4 decisions: remember failed commands for the session, pair a failure with the
// command that worked next, and notice a command that keeps failing with nothing
// fixing it. A small state machine over the session's failure list. Pure. It must
// never keep a tool's full output: only the first telling error line, scrubbed.
'use strict';

const { scrubText } = require('./scrub');
const { commandSegments } = require('./enforce-rules');

const FIX_WINDOW_TOOL_CALLS = 8;
const FAILURES_KEPT = 10;
const ERROR_LINE_LENGTH = 200;
const TELLING_ERROR = /error|cannot|can't|not found|not recognized|failed|missing|denied|ENOENT|refused|unknown|invalid/i;
// npm prints "> app@1.0.0 test" banners before the script runs; they never say what broke.
const SCRIPT_BANNER = /^> /;
const INTENT_WORDS = ['test', 'build', 'lint', 'migrate', 'start', 'install', 'dev', 'typecheck', 'format', 'deploy', 'serve'];
const SUBCOMMAND_WORDS = new Set(['run', 'exec', 'x', 'dlx']);

/**
 * @typedef {{command: string, normalized: string, errorLine: string, atCall: number}} Failure
 */

/**
 * The part of a command that says what it is: "npm test", "npm run build", "pytest".
 * Leading "cd dir &&" segments and VAR=value prefixes are skipped.
 * @param {string} command
 */
function normalizeCommand(command) {
  const segments = commandSegments(command).filter((segment) => !/^cd\b/.test(segment));
  const words = (segments[0] || '').split(/\s+/).filter((word) => word && !word.startsWith('-'));
  const length = SUBCOMMAND_WORDS.has(words[1]) ? 3 : 2;
  return words.slice(0, length).join(' ');
}

/**
 * The first line of the error that says what went wrong, scrubbed and shortened.
 * @param {string} errorText
 */
function firstErrorLine(errorText) {
  const lines = String(errorText).split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !/^Exit code \d+$/i.test(line) && !SCRIPT_BANNER.test(line));
  const telling = lines.find((line) => TELLING_ERROR.test(line)) || lines[0] || 'failed with no output';
  return scrubText(telling).slice(0, ERROR_LINE_LENGTH);
}

/** @param {string} command */
function intentOf(command) {
  const lowered = command.toLowerCase();
  const words = INTENT_WORDS.filter((word) => new RegExp(`\\b${word}`).test(lowered));
  const targets = (command.match(/[\w.-]+\/[\w./-]+|[\w-]+\.\w{1,5}\b/g) || []).map((target) => target.toLowerCase());
  return new Set([...words, ...targets]);
}

/** @param {string} first @param {string} second */
function sharesIntent(first, second) {
  const secondIntent = intentOf(second);
  return [...intentOf(first)].some((part) => secondIntent.has(part));
}

/**
 * @param {Failure[]} failures
 * @param {Failure} failure
 */
function rememberFailure(failures, failure) {
  return [...failures, failure].slice(-FAILURES_KEPT);
}

/**
 * The recent failure this successful command fixes, if any: same intent, a different
 * command, at most 8 tool calls later.
 * @param {Failure[]} failures
 * @param {string} successfulCommand
 * @param {number} currentCall
 * @returns {Failure|null}
 */
function findFixedFailure(failures, successfulCommand, currentCall) {
  const normalized = normalizeCommand(successfulCommand);
  const candidates = failures.filter((failure) => currentCall - failure.atCall <= FIX_WINDOW_TOOL_CALLS &&
    failure.normalized !== normalized && sharesIntent(failure.command, successfulCommand));
  return candidates[candidates.length - 1] || null;
}

/**
 * True when the same command failed the same way at least twice this session.
 * @param {Failure[]} failures
 * @param {Failure} failure
 */
function keepsFailing(failures, failure) {
  return failures.filter((earlier) => earlier.normalized === failure.normalized && earlier.errorLine === failure.errorLine).length >= 2;
}

/** @param {string} text */
function escapeForRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The lesson text and enforce part for a failure that a different command fixed.
 * @param {Failure} failure
 * @param {string} successfulCommand
 */
function lessonFromFix(failure, successfulCommand) {
  const working = successfulCommand.trim().slice(0, 100);
  return {
    text: `In this project run \`${working}\`, not \`${failure.normalized}\``,
    why: failure.errorLine,
    enforce: { tool: /** @type {const} */ ('Bash'), glob: null, cmd: `^${escapeForRegex(failure.normalized)}\\b`, alt: working, mode: /** @type {const} */ ('block') },
  };
}

/** @param {Failure} failure */
function factFromRepeatedFailure(failure) {
  return { text: `\`${failure.command.slice(0, 100)}\` fails here: ${failure.errorLine}`, why: failure.errorLine };
}

module.exports = {
  normalizeCommand, firstErrorLine, sharesIntent, rememberFailure, findFixedFailure,
  keepsFailing, lessonFromFix, factFromRepeatedFailure,
};
