// @ts-check
// Use case for job 5 at session start: look over the CLAUDE.md lines people wrote and
// propose fixes for stale, duplicated or contradicted ones. Store-side hygiene (merge
// and supersede) happens on every write in capture.js. This step must never edit a
// user-written line itself; it only proposes.
'use strict';

const { reviewUserLines } = require('../domain/claude-md-review');
const { userOwnedLines } = require('../domain/render');
const { findPathMentions } = require('../domain/scope');

/** SessionStart step. */
function proposeClaudeMdFixes(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const { store, files, projectRoot } = hookContext;
  const claudeMd = store.readText(store.claudeMdPath);
  if (!claudeMd) return null;
  /** @param {string} lineText */
  const missingPathsIn = (lineText) => findPathMentions(lineText)
    .filter((mention) => !/[*?{]/.test(mention) && mention.includes('/') && !files.existsInProject(projectRoot, mention));
  const proposals = reviewUserLines(userOwnedLines(claudeMd), store.loadRecords(), missingPathsIn, hookContext.clock.now().toISOString());
  if (!proposals.length) return null;
  return { contexts: [...proposals, 'Show these to the user and apply only the edits they accept.'] };
}

module.exports = { proposeClaudeMdFixes };
