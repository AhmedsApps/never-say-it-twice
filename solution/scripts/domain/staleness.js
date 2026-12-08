// @ts-check
// Spots rules that went stale because the code moved: a file the rule names is gone,
// or a function it names no longer appears anywhere. A stale rule is never pushed as
// an order; Claude is asked to confirm with the user instead. Pure: the existence
// checks arrive as functions, and "unknown" (null) never marks anything stale.
'use strict';

const MAX_ANCHORS_PER_RUN = 50;

/** @param {string} anchor */
function isPathAnchor(anchor) {
  return anchor.includes('/') || /\.\w{1,6}$/.test(anchor);
}

/**
 * @param {import('./types').MemoryRecord[]} records
 * @param {{pathExists: (path: string) => boolean, findMovedFile: (baseName: string) => string|null, symbolExists: (symbol: string) => boolean|null}} facts
 * @returns {import('./expiry').StatusChange[]}
 */
function findStaleRules(records, facts) {
  const changes = [];
  let anchorsChecked = 0;
  for (const record of records) {
    if (record.status !== 'active') continue;
    for (const anchor of record.anchors) {
      if (anchorsChecked >= MAX_ANCHORS_PER_RUN) return changes;
      anchorsChecked += 1;
      const reason = staleReason(anchor, facts);
      if (reason) {
        changes.push({ id: record.id, status: 'stale', reason });
        break;
      }
    }
  }
  return changes;
}

/**
 * @param {string} anchor
 * @param {{pathExists: (path: string) => boolean, findMovedFile: (baseName: string) => string|null, symbolExists: (symbol: string) => boolean|null}} facts
 */
function staleReason(anchor, facts) {
  if (isPathAnchor(anchor)) {
    if (facts.pathExists(anchor)) return null;
    const movedTo = facts.findMovedFile(anchor.split('/').pop() || anchor);
    return `references ${anchor}, which no longer exists${movedTo ? ` (now at ${movedTo}?)` : ''}`;
  }
  return facts.symbolExists(anchor) === false ? `references \`${anchor}\`, which no longer appears in the code` : null;
}

module.exports = { findStaleRules, isPathAnchor };
