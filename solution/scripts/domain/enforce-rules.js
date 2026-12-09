// @ts-check
// Job 6 decisions: which rules can be enforced at all (a path ban or a command ban),
// and what to do with one tool call: allow, remind, or deny. The first break of a rule
// gets a reminder; once it keeps happening the action is denied. Pure: the service
// records the strike. It must never deny for an inactive rule or when enforce is off.
'use strict';

const { matchesGlob } = require('./glob');
const { COMMAND_WORDS } = require('./patterns/categories');

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
// Claude Code on Windows can run commands through its PowerShell tool instead of Bash.
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

/** @param {unknown} toolName */
function isShellTool(toolName) {
  return SHELL_TOOLS.has(String(toolName));
}

// "don't touch src/legacy", "never edit src/generated/**", "leave src/legacy alone".
const PATH_BAN = /\b(?:don'?t|never|do not)\s+(?:touch|edit|modify|change|write to|update)\b|\bleave\s+\S+.*\balone\b/i;
// "don't run `npm`", "never use yarn", "stop using npx".
const COMMAND_BAN = /\b(?:don'?t|never|do not|stop)\s+(?:use|run|using|running)\s+(`?)([\w.@/-]+)\1/i;
// "use pnpm, not npm", "use pnpm instead of npm".
const COMMAND_SWAP = /\buse\s+`?([\w.@/-]+)`?\s*,?\s+(?:instead of|not|rather than)\s+(`?)([\w.@/-]+)\2/i;

/** @param {string} word @param {boolean} isBackticked */
function isCommandLike(word, isBackticked) {
  return isBackticked || COMMAND_WORDS.includes(word.toLowerCase());
}

/** @param {string} text */
function escapeForRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The enforce part of a new rule, or null when the rule cannot be checked mechanically.
 * @param {string} text
 * @param {import('./types').RecordKind} kind
 * @param {import('./types').RecordScope} scope
 * @returns {import('./types').RecordEnforce|null}
 */
function extractEnforce(text, kind, scope) {
  if (kind !== 'rule' && kind !== 'lesson') return null;
  if (PATH_BAN.test(text) && scope.paths.length) {
    const glob = scope.paths.length === 1 ? scope.paths[0] : `{${scope.paths.join(',')}}`;
    return { tool: 'Edit', glob, cmd: null, alt: null, mode: 'block' };
  }
  const swap = COMMAND_SWAP.exec(text);
  if (swap && isCommandLike(swap[3], swap[2] === '`')) {
    return { tool: 'Bash', glob: null, cmd: `^${escapeForRegex(swap[3])}\\b`, alt: swap[1], mode: 'block' };
  }
  const ban = COMMAND_BAN.exec(text);
  if (ban && isCommandLike(ban[2], ban[1] === '`')) {
    return { tool: 'Bash', glob: null, cmd: `^${escapeForRegex(ban[2])}\\b`, alt: null, mode: 'block' };
  }
  return null;
}

/**
 * Splits "cd app && FOO=1 npm test | tee log" into ["cd app", "npm test", "tee log"],
 * dropping leading VAR=value pairs so the command word comes first.
 * @param {string} command
 */
function commandSegments(command) {
  return String(command)
    .split(/&&|\|\||;|\||\n/)
    .map((segment) => segment.trim().replace(/^(?:\w+=\S*\s+)+/, '').replace(/^\(+\s*/, ''))
    .filter(Boolean);
}

/**
 * @typedef {{toolName: string, filePath: string|null, command: string|null}} ToolCall
 */

/**
 * @param {import('./types').MemoryRecord} record
 * @param {ToolCall} toolCall
 */
function isBrokenBy(record, toolCall) {
  const enforce = record.enforce;
  if (!enforce || enforce.mode === 'off' || record.status !== 'active') return false;
  if (enforce.tool === 'Edit' && EDIT_TOOLS.has(toolCall.toolName)) {
    return Boolean(toolCall.filePath && enforce.glob && matchesGlob(toolCall.filePath, enforce.glob));
  }
  if (enforce.tool === 'Bash' && isShellTool(toolCall.toolName) && toolCall.command && enforce.cmd) {
    const pattern = new RegExp(enforce.cmd, 'i');
    return commandSegments(toolCall.command).some((segment) => pattern.test(segment));
  }
  return false;
}

/**
 * @param {import('./types').MemoryRecord[]} records
 * @param {ToolCall} toolCall
 * @param {{enforce: string, strikesToBlock: number}} settings
 * @returns {import('./types').EnforceDecision}
 */
function decide(records, toolCall, settings) {
  if (settings.enforce === 'off') return { verdict: 'allow', record: null };
  const record = records.find((candidate) => isBrokenBy(candidate, toolCall));
  if (!record || !record.enforce) return { verdict: 'allow', record: null };
  // strikesToBlock = 2 means the second break is denied: one earlier strike plus this one.
  const keepsGettingBroken = record.kind === 'lesson' || record.strikes + 1 >= settings.strikesToBlock;
  const mayBlock = record.enforce.mode === 'block' && settings.enforce === 'block';
  return { verdict: keepsGettingBroken && mayBlock ? 'deny' : 'remind', record };
}

module.exports = { extractEnforce, decide, commandSegments, isBrokenBy, isShellTool, EDIT_TOOLS };
