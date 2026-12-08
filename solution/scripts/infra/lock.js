// @ts-check
// A tiny lock file so two hooks running for parallel tool calls do not overwrite each
// other's changes to memory.json. Created with the "wx" flag, which is atomic on every
// platform. A lock older than two seconds is treated as left behind by a crash.
// It must never wait long: a hook that hangs is worse than a lost update.
'use strict';

const fs = require('fs');
const { pauseBriefly } = require('./fsx');

const MAX_WAIT_MILLISECONDS = 300;
const STALE_LOCK_MILLISECONDS = 2000;

/** @param {string} lockPath */
function removeIfStale(lockPath) {
  try {
    // Real wall time on purpose: it is compared with the file's own mtime, not with
    // the plugin clock that tests can freeze.
    const ageInMilliseconds = Date.now() - fs.statSync(lockPath).mtimeMs;
    if (ageInMilliseconds > STALE_LOCK_MILLISECONDS) fs.rmSync(lockPath, { force: true });
  } catch {
    // The lock went away between our check and the stat: nothing to do.
  }
}

/** @param {string} lockPath */
function tryAcquire(lockPath) {
  try {
    fs.closeSync(fs.openSync(lockPath, 'wx'));
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs the work while holding the lock. If the lock cannot be taken in time the work
 * still runs: losing one concurrent update beats blocking the user's session.
 * @template T
 * @param {string} lockPath
 * @param {() => T} work
 * @returns {T}
 */
function withLock(lockPath, work) {
  removeIfStale(lockPath);
  let waited = 0;
  let isHeld = tryAcquire(lockPath);
  while (!isHeld && waited < MAX_WAIT_MILLISECONDS) {
    pauseBriefly(15);
    waited += 15;
    isHeld = tryAcquire(lockPath);
  }
  try {
    return work();
  } finally {
    if (isHeld) fs.rmSync(lockPath, { force: true });
  }
}

module.exports = { withLock };
