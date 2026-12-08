// @ts-check
// Every git call the plugin makes goes through here. Git runs without a shell so
// quoting is the same in cmd, PowerShell and bash, with a short timeout. Any error
// means "unknown", and unknown must never end or block a rule.
'use strict';

const { execFileSync } = require('child_process');

const GIT_TIMEOUT_MILLISECONDS = 1500;

/**
 * @param {string} projectRoot
 */
function createGit(projectRoot) {
  /**
   * Runs git and returns trimmed stdout, or null on any failure.
   * @param {string[]} args
   * @returns {string|null}
   */
  function run(args) {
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

  /** @type {string|null|undefined} */
  let defaultBranchCache;

  return {
    run,
    isRepository: () => run(['rev-parse', '--is-inside-work-tree']) === 'true',
    userName: () => run(['config', 'user.name']) || null,
    headShortSha: () => run(['rev-parse', '--short', 'HEAD']),
    currentBranch: () => run(['rev-parse', '--abbrev-ref', 'HEAD']),

    /** origin's HEAD if known, else main, else master, else HEAD. */
    defaultBranch() {
      if (defaultBranchCache !== undefined) return defaultBranchCache;
      const remoteHead = run(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
      if (remoteHead) defaultBranchCache = remoteHead;
      else if (run(['rev-parse', '--verify', '--quiet', 'main'])) defaultBranchCache = 'main';
      else if (run(['rev-parse', '--verify', '--quiet', 'master'])) defaultBranchCache = 'master';
      else defaultBranchCache = run(['rev-parse', '--verify', '--quiet', 'HEAD']) ? 'HEAD' : null;
      return defaultBranchCache;
    },

    /** @param {string} target @returns {string[]|null} */
    branchesMergedInto(target) {
      const output = run(['branch', '-a', '--merged', target, '--format=%(refname:short)']);
      return output === null ? null : output.split('\n').map((line) => line.trim()).filter(Boolean);
    },

    /** @param {string} target @returns {string[]|null} */
    mergeCommits(target) {
      const output = run(['log', target, '--merges', '--oneline', '-300']);
      return output === null ? null : output.split('\n').filter(Boolean);
    },

    /** @param {string} target @param {string} pattern @returns {string[]|null} */
    commitsMatching(target, pattern) {
      const output = run(['log', target, '--oneline', '-500', '-E', `--grep=${pattern}`]);
      return output === null ? null : output.split('\n').filter(Boolean);
    },

    /** @param {string} branch @returns {string|null} */
    tipOf: (branch) => run(['rev-parse', '--short', branch]),

    /**
     * True if the word appears in tracked files, false if not, null if git cannot say.
     * @param {string} symbol
     */
    containsWord(symbol) {
      try {
        execFileSync('git', ['grep', '-q', '-w', '-F', symbol], {
          cwd: projectRoot, timeout: GIT_TIMEOUT_MILLISECONDS, stdio: 'ignore', windowsHide: true,
        });
        return true;
      } catch (error) {
        return /** @type {any} */ (error).status === 1 ? false : null;
      }
    },
  };
}

module.exports = { createGit };
