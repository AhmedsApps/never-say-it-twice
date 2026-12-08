// @ts-check
// Builds the hookContext once per process: settings, store, git, files, clock, log
// and this session's scratch state. Handlers and services get every side effect
// through this object, which is what lets tests swap the project folder and clock.
// It must never decide anything about rules.
'use strict';

const path = require('path');
const { createClock } = require('./clock');
const { createGit } = require('./git');
const { createStore } = require('./store');
const { createErrorLog } = require('./errorlog');
const { loadSettings } = require('./config');
const files = require('./fsx');

/** @returns {import('../domain/types').SessionState} */
function emptySessionState() {
  return { shown: {}, toolCalls: 0, touchedFiles: [], failures: [], proposals: [], pendingContext: [], lastFailureLine: null };
}

/**
 * Picks the project folder: what Claude Code says, else the hook's cwd, else ours.
 * @param {any} input
 * @param {Record<string, string|undefined>} environment
 */
function resolveProjectRoot(input, environment) {
  return path.resolve(environment.CLAUDE_PROJECT_DIR || (input && input.cwd) || process.cwd());
}

/**
 * @param {{eventName: string, input: any, environment: Record<string, string|undefined>, projectRoot?: string}} options
 * @returns {import('../domain/types').HookContext}
 */
function createHookContext({ eventName, input, environment, projectRoot }) {
  const root = projectRoot || resolveProjectRoot(input, environment);
  const clock = createClock(environment);
  const stateDirectory = path.join(root, '.claude', 'nsit', 'state');
  const log = createErrorLog(stateDirectory, environment.NSIT_DEBUG === '1', clock);
  const store = createStore(root, log, () => clock.now().toISOString());
  const settings = loadSettings(root, environment, (problem) => log.error('config', problem)).values;
  const sessionId = input && input.session_id ? String(input.session_id) : null;
  const savedState = sessionId ? store.readSessionState(sessionId) : null;
  const cliPath = path.join(__dirname, '..', 'cli.js').split(path.sep).join('/');
  return {
    eventName,
    input: input || {},
    projectRoot: root,
    cliCommand: `node "${cliPath}"`,
    settings,
    store,
    git: createGit(root),
    files,
    clock,
    log,
    session: { ...emptySessionState(), ...(savedState || {}) },
    sessionId,
    capturedRecordIds: new Set(),
  };
}

/**
 * Saves this session's scratch state, if there is a session to save it under.
 * @param {import('../domain/types').HookContext} hookContext
 */
function saveSessionState(hookContext) {
  if (hookContext.sessionId) hookContext.store.writeSessionState(hookContext.sessionId, hookContext.session);
}

module.exports = { createHookContext, saveSessionState, emptySessionState };
