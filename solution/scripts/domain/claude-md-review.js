// @ts-check
// Reviews the CLAUDE.md lines people wrote themselves (outside the managed block)
// for stale paths, duplicates of stored rules and contradictions with newer ones.
// Hooks never edit those lines; this only words a proposal that Claude can apply
// with Edit once the person accepts. Pure. At most three proposals per session.
'use strict';

const { makeRecord } = require('./record');
const { textSimilarity } = require('./similarity');
const { DUPLICATE_SIMILARITY } = require('./hygiene');
const { replaces } = require('./contradiction');
const { describeSource } = require('./render');

const MAX_PROPOSALS = 3;

/**
 * @param {{lineNumber: number, text: string}} line
 * @param {import('./types').MemoryRecord[]} activeRecords
 * @param {string[]} missingPaths  Paths this line names that do not exist.
 * @param {string} nowIso
 */
function proposalForLine(line, activeRecords, missingPaths, nowIso) {
  const quoted = `line ${line.lineNumber} "${line.text.slice(0, 120)}"`;
  if (missingPaths.length) {
    return `nsit proposes a CLAUDE.md edit: ${quoted} references ${missingPaths[0]}, which no longer exists. Update the path or delete the line.`;
  }
  const duplicate = activeRecords.find((record) => textSimilarity(record.text, line.text) >= DUPLICATE_SIMILARITY);
  if (duplicate) {
    return `nsit proposes a CLAUDE.md edit: ${quoted} repeats ${duplicate.id} "${duplicate.text}", which the plugin already keeps. Delete line ${line.lineNumber}.`;
  }
  // Treat the line as an older global rule so the normal "does this replace that" test applies.
  const asRecord = makeRecord({ text: line.text }, nowIso);
  const newer = activeRecords.find((record) => replaces(asRecord, record, false));
  if (newer) {
    return `nsit proposes a CLAUDE.md edit: ${quoted} contradicts ${newer.id} "${newer.text}" ` +
      `(${describeSource(newer)}, why: ${newer.why || 'not given'}). Replace it with "${newer.text}" or delete it.`;
  }
  return null;
}

/**
 * @param {{lineNumber: number, text: string}[]} userLines
 * @param {import('./types').MemoryRecord[]} records
 * @param {(lineText: string) => string[]} missingPathsIn
 * @param {string} nowIso
 * @returns {string[]}
 */
function reviewUserLines(userLines, records, missingPathsIn, nowIso) {
  const activeRecords = records.filter((record) => record.status === 'active');
  const proposals = [];
  for (const line of userLines) {
    if (proposals.length >= MAX_PROPOSALS) break;
    const proposal = proposalForLine(line, activeRecords, missingPathsIn(line.text), nowIso);
    if (proposal) proposals.push(proposal);
  }
  return proposals;
}

module.exports = { reviewUserLines };
