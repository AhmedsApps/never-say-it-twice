// @ts-check
// Use case for job 2: end rules whose condition is met and flag rules that went
// stale, then tell Claude in one line each. Gathers git and file facts lazily, so a
// session with no dated or git conditions never runs git. It must never end a rule
// on an unknown answer, and stale rules are reported, not enforced.
'use strict';

const path = require('path');
const { findEndedRules, findRulesEndedInChat } = require('../domain/expiry');
const { findStaleRules } = require('../domain/staleness');
const { GIT_KINDS } = require('../domain/conditions');
const branchCondition = require('../domain/conditions/branch-merged');
const { isShellTool } = require('../domain/enforce-rules');
const { refreshViews } = require('./views');

const GIT_STATE_CHANGING_COMMAND = /\bgit\s+(merge|pull|rebase|checkout|switch|reset)\b|\bgh\s+pr\s+merge\b/;

/** @template T @param {() => T} compute @returns {() => T} */
function once(compute) {
  let isComputed = false;
  /** @type {any} */
  let value;
  return () => {
    if (!isComputed) { value = compute(); isComputed = true; }
    return value;
  };
}

/** @param {import('../domain/types').HookContext} hookContext */
function gatherFacts(hookContext) {
  const { git, files, projectRoot } = hookContext;
  const defaultBranch = once(() => git.defaultBranch());
  return {
    nowMs: hookContext.clock.now().getTime(),
    defaultBranch,
    mergedBranchNames: once(() => (defaultBranch() ? git.branchesMergedInto(defaultBranch()) : null)),
    mergeCommitLines: once(() => (defaultBranch() ? git.mergeCommits(defaultBranch()) : null)),
    /** @param {string} prNumber */
    commitsMentioningPr: (prNumber) => (defaultBranch() ? git.commitsMatching(defaultBranch(), `#${prNumber}([^0-9]|$)`) : null),
    /** @param {string} relativePath */
    pathExists: (relativePath) => files.existsInProject(projectRoot, relativePath),
    /** @param {string} baseName */
    findMovedFile: (baseName) => files.findFileByName(projectRoot, baseName, 5000),
    /** @param {string} symbol */
    symbolExists: (symbol) => git.containsWord(symbol),
    /** @param {string} packageName */
    packageMajorVersion: (packageName) => readPackageMajor(files.readJsonIfPresent(path.join(projectRoot, 'package.json')), packageName),
  };
}

/** @param {any} manifest  Parsed package.json, or null. @param {string} packageName */
function readPackageMajor(manifest, packageName) {
  if (!manifest) return null;
  const range = { ...manifest.devDependencies, ...manifest.dependencies }[packageName];
  const major = /(\d+)/.exec(String(range || ''));
  return major ? Number(major[1]) : null;
}

/**
 * Applies status changes, refreshes the views and returns one notice per change.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {import('../domain/expiry').StatusChange[]} changes
 * @returns {import('../domain/types').StepOutput|null}
 */
function applyStatusChanges(hookContext, changes) {
  if (!changes.length) return null;
  const byId = new Map(changes.map((change) => [change.id, change]));
  const updated = hookContext.store.updateRecords((records) => records.map((record) => {
    const change = byId.get(record.id);
    return change ? { ...record, status: change.status, statusReason: change.reason } : record;
  }));
  refreshViews(hookContext);
  const notices = updated.filter((record) => byId.has(record.id)).map((record) => noticeFor(record, hookContext.cliCommand));
  return { contexts: notices };
}

/** @param {import('../domain/types').MemoryRecord} record @param {string} cliCommand */
function noticeFor(record, cliCommand) {
  if (record.status === 'stale') {
    return `nsit: ${record.id} "${record.text}" ${record.statusReason}. It is no longer enforced. ` +
      `Confirm with the user, then run ${cliCommand} update ${record.id} --text "..." or ${cliCommand} forget ${record.id}.`;
  }
  return `nsit: rule ${record.id} ended: ${record.statusReason}. "${record.text}" no longer applies.`;
}

/**
 * For a branch condition, notes the matching branches and merge commits that exist
 * already, so only a merge that happens after the rule was said can end it.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {import('../domain/types').RecordExpiry} expires
 */
function withMergeBaseline(hookContext, expires) {
  if (expires.kind !== 'branch-merged') return expires;
  const facts = gatherFacts(hookContext);
  const words = branchCondition.nameWords(String(expires.arg));
  const mergedBranches = (facts.mergedBranchNames() || []).filter((branch) => branchCondition.containsAllWords(branch, words));
  const mergeShas = (facts.mergeCommitLines() || [])
    .filter((line) => branchCondition.containsAllWords(line, words))
    .map((line) => line.split(' ')[0]);
  return { ...expires, alreadyMerged: [...mergedBranches, ...mergeShas] };
}

/** SessionStart step: every condition and every anchor. */
function checkAllConditionsAtStart(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const records = hookContext.store.loadRecords();
  const facts = gatherFacts(hookContext);
  const ended = findEndedRules(records, facts);
  const endedIds = new Set(ended.map((change) => change.id));
  const stale = findStaleRules(records.filter((record) => !endedIds.has(record.id)), facts);
  return applyStatusChanges(hookContext, [...ended, ...stale]);
}

/** UserPromptSubmit and PreToolUse step: dates only, no git, so it stays fast. */
function expireDatedRules(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const facts = gatherFacts(hookContext);
  return applyStatusChanges(hookContext, findEndedRules(hookContext.store.loadRecords(), facts, (kind) => kind === 'date'));
}

/** UserPromptSubmit step: "the redesign is merged now". */
function endRulesFromChat(/** @type {import('../domain/types').HookContext} */ hookContext) {
  return applyStatusChanges(hookContext, findRulesEndedInChat(hookContext.store.loadRecords(), String(hookContext.input.prompt || '')));
}

/** PostToolUse step: after git merge, pull or checkout, re-check git conditions. */
function recheckAfterGitCommand(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const command = String((hookContext.input.tool_input || {}).command || '');
  if (!isShellTool(hookContext.input.tool_name) || !GIT_STATE_CHANGING_COMMAND.test(command)) return null;
  const facts = gatherFacts(hookContext);
  return applyStatusChanges(hookContext, findEndedRules(hookContext.store.loadRecords(), facts, (kind) => GIT_KINDS.has(kind)));
}

module.exports = { withMergeBaseline, checkAllConditionsAtStart, expireDatedRules, endRulesFromChat, recheckAfterGitCommand, gatherFacts };
