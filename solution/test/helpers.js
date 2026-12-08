// @ts-check
// Shared helpers for the scenario tests: a throwaway git project in the temp folder,
// a way to fire one hook event at it exactly as Claude Code would (a child process
// with JSON on stdin), and readers for what the plugin wrote. Never point these at
// a real project: everything they create is deleted at the end of the test.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const SOLUTION_ROOT = path.join(__dirname, '..');
const HOOK_SCRIPT = path.join(SOLUTION_ROOT, 'scripts', 'hook.js');
const CLI_SCRIPT = path.join(SOLUTION_ROOT, 'scripts', 'cli.js');
const DEFAULT_NOW = '2026-12-08T10:00:00.000Z';

/**
 * Runs git in the project with a fixed test identity, so commits work on any machine.
 * @param {string} projectRoot
 * @param {string[]} args
 */
function git(projectRoot, args) {
  return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=test@example.invalid', ...args], {
    cwd: projectRoot, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8',
  }).trim();
}

/**
 * Creates a temp git project with the given files and one commit on main.
 * @param {Record<string, string>} [files]
 */
function makeTemporaryProject(files = {}) {
  const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nsit test '));
  const allFiles = { 'README.md': '# sample\n', ...files };
  for (const [relativePath, content] of Object.entries(allFiles)) {
    const absolutePath = path.join(projectRoot, relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }
  git(projectRoot, ['init', '-q', '-b', 'main']);
  git(projectRoot, ['config', 'user.name', 'Test Person']);
  git(projectRoot, ['add', '-A']);
  git(projectRoot, ['commit', '-q', '-m', 'initial']);
  return projectRoot;
}

/** @param {string} projectRoot */
function removeProject(projectRoot) {
  fs.rmSync(projectRoot, { recursive: true, force: true });
}

/**
 * Fires one hook event and returns the parsed answer (or null when it printed nothing).
 * @param {string} projectRoot
 * @param {string} eventName
 * @param {Record<string, unknown>} input
 * @param {{now?: string, environment?: Record<string, string>}} [options]
 */
function runHook(projectRoot, eventName, input, options = {}) {
  const result = spawnSync(process.execPath, [HOOK_SCRIPT, eventName], {
    input: JSON.stringify({ session_id: 'session-1', cwd: projectRoot, hook_event_name: eventName, ...input }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectRoot, NSIT_NOW: options.now || DEFAULT_NOW, ...(options.environment || {}) },
  });
  if (result.status !== 0) throw new Error(`hook exited ${result.status}: ${result.stderr}`);
  const stdout = result.stdout.trim();
  return { answer: stdout ? JSON.parse(stdout) : null, stderr: result.stderr, exitCode: result.status };
}

/**
 * Runs the CLI in the project and returns its output.
 * @param {string} projectRoot
 * @param {string[]} args
 * @param {Record<string, string>} [environment]
 */
function runCli(projectRoot, args, environment = {}) {
  const result = spawnSync(process.execPath, [CLI_SCRIPT, ...args], {
    cwd: projectRoot, encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectRoot, NSIT_NOW: DEFAULT_NOW, ...environment },
  });
  return { stdout: result.stdout, stderr: result.stderr, exitCode: result.status };
}

/** @param {any} hookResult */
function contextOf(hookResult) {
  return (hookResult.answer && hookResult.answer.hookSpecificOutput && hookResult.answer.hookSpecificOutput.additionalContext) || '';
}

/** @param {any} hookResult */
function denyReasonOf(hookResult) {
  const specific = hookResult.answer && hookResult.answer.hookSpecificOutput;
  return specific && specific.permissionDecision === 'deny' ? specific.permissionDecisionReason : null;
}

/** @param {string} projectRoot */
function readRecords(projectRoot) {
  const memoryPath = path.join(projectRoot, '.claude', 'nsit', 'memory.json');
  return fs.existsSync(memoryPath) ? JSON.parse(fs.readFileSync(memoryPath, 'utf8')).records : [];
}

/** @param {string} projectRoot @param {string} relativePath */
function readProjectFile(projectRoot, relativePath) {
  const absolutePath = path.join(projectRoot, relativePath);
  return fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, 'utf8') : '';
}

/** @param {string} prompt @param {string} [sessionId] */
function prompt(prompt, sessionId) {
  return sessionId ? { prompt, session_id: sessionId } : { prompt };
}

/** @param {string} filePath @param {string} [sessionId] */
function editCall(filePath, sessionId) {
  return { tool_name: 'Edit', tool_input: { file_path: filePath, old_string: 'a', new_string: 'b' }, ...(sessionId ? { session_id: sessionId } : {}) };
}

/** @param {string} command @param {string} [sessionId] */
function bashCall(command, sessionId) {
  return { tool_name: 'Bash', tool_input: { command }, ...(sessionId ? { session_id: sessionId } : {}) };
}

module.exports = {
  SOLUTION_ROOT, DEFAULT_NOW, git, makeTemporaryProject, removeProject, runHook, runCli,
  contextOf, denyReasonOf, readRecords, readProjectFile, prompt, editCall, bashCall,
};
