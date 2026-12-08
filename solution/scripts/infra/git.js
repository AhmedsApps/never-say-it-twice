// @ts-check
// Every git call the plugin makes goes through here. Git runs without a shell so
// quoting is the same in cmd, PowerShell and bash, with a short timeout. Any error
// means "unknown", and unknown must never end or block a rule.
'use strict';

const { execFileSync } = require('child_process');

const GIT_TIMEOUT_MILLISECONDS = 1500;

/**
 * Runs git and returns trimmed stdout, or null on any failure.
 * @param {string} projectRoot
 * @param {string[]} args
 * @returns {string|null}
 */
function runGit(projectRoot, args) {
  try {
    const output = execFileSync('git', args, {
      cwd: projectRoot,
      timeout: GIT_TIMEOUT_MILLISECONDS,
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
      windowsHide: true,
    });
    return output.trim();
  } catch {
    return null;
  }
}

/** @param {string|null} output */
function toLines(output) {
  return output === null ? null : output.split('\n').map((line) => line.trim()).filter(Boolean);
}

/**
 * origin's HEAD if known, else main, else master, else HEAD.
 * @param {string} projectRoot
 */
function findDefaultBranch(projectRoot) {
  const remoteHead = runGit(projectRoot, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  if (remoteHead) return remoteHead;
  for (const candidate of ['main', 'master', 'HEAD']) {
    if (runGit(projectRoot, ['rev-parse', '--verify', '--quiet', candidate])) return candidate;
  }
  return null;
}

/**
 * True if the word appears in tracked files, false if not, null if git cannot say.
 * @param {string} projectRoot
 * @param {string} symbol
 */
function containsWord(projectRoot, symbol) {
  try {
    execFileSync('git', ['grep', '-q', '-w', '-F', symbol], {
      cwd: projectRoot, timeout: GIT_TIMEOUT_MILLISECONDS, stdio: 'ignore', windowsHide: true,
    });
    return true;
  } catch (error) {
    return /** @type {any} */ (error).status === 1 ? false : null;
  }
}

/**
 * The git port handed to services through the hookContext.
 * @param {string} projectRoot
 */
function createGit(projectRoot) {
  /** @type {string|null|undefined} */
  let defaultBranch;
  const run = (/** @type {string[]} */ args) => runGit(projectRoot, args);
  return {
    run,
    userName: () => run(['config', 'user.name']) || null,
    headShortSha: () => run(['rev-parse', '--short', 'HEAD']),
    defaultBranch: () => (defaultBranch === undefined ? (defaultBranch = findDefaultBranch(projectRoot)) : defaultBranch),
    branchesMergedInto: (/** @type {string} */ target) => toLines(run(['branch', '-a', '--merged', target, '--format=%(refname:short)'])),
    mergeCommits: (/** @type {string} */ target) => toLines(run(['log', target, '--merges', '--oneline', '-300'])),
    commitsMatching: (/** @type {string} */ target, /** @type {string} */ pattern) => toLines(run(['log', target, '--oneline', '-500', '-E', `--grep=${pattern}`])),
    containsWord: (/** @type {string} */ symbol) => containsWord(projectRoot, symbol),
  };
}

module.exports = { createGit, runGit };
