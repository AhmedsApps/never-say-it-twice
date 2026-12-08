// @ts-check
// Keeps memory clean: a rule said twice is merged into one, and a rule that replaces
// an older one marks the old one superseded instead of sitting next to it. Also caps
// how many records stay active. Pure: records in, records out, plus what happened.
// It must never silently retire a decision.
'use strict';

const { textSimilarity } = require('./similarity');
const { scopesOverlap, polarityOf, replaces } = require('./contradiction');

const DUPLICATE_SIMILARITY = 0.6;

/**
 * @param {import('./types').MemoryRecord[]} records
 * @param {import('./types').MemoryRecord} candidate
 */
function findDuplicate(records, candidate) {
  return records.find((record) => record.status === 'active' && (record.id === candidate.id || (
    record.kind === candidate.kind &&
    // "always" and "never" are stopwords, so the polarity has to agree for a duplicate.
    polarityOf(record.text) === polarityOf(candidate.text) &&
    textSimilarity(record.text, candidate.text) >= DUPLICATE_SIMILARITY &&
    scopesOverlap(record.scope, candidate.scope))));
}

/**
 * @param {import('./types').MemoryRecord} existing
 * @param {import('./types').MemoryRecord} candidate
 * A user saying a rule again is a dedupe hit, and it counts as one strike: they had
 * to repeat themselves, so the next break is blocked sooner.
 */
function mergeInto(existing, candidate) {
  return {
    ...existing,
    why: existing.why || candidate.why,
    restated: existing.restated + 1,
    strikes: existing.strikes + 1,
    evidence: [...existing.evidence, { at: candidate.source.at, what: `said again: "${candidate.source.quote}"` }],
  };
}

/**
 * Adds a candidate record, merging or superseding as needed.
 * @param {import('./types').MemoryRecord[]} records
 * @param {import('./types').MemoryRecord} candidate
 * @param {{hasReplacementCue: boolean, isRestatement: boolean}} options
 * @returns {{records: import('./types').MemoryRecord[], outcome: {type: 'added'|'merged', record: import('./types').MemoryRecord, replaced: import('./types').MemoryRecord[]}}}
 */
function upsertRecord(records, candidate, options) {
  const duplicate = findDuplicate(records, candidate);
  if (duplicate) {
    const merged = mergeInto(duplicate, candidate);
    return { records: records.map((record) => (record === duplicate ? merged : record)), outcome: { type: 'merged', record: merged, replaced: [] } };
  }
  const replaced = records.filter((record) => record.status === 'active' && replaces(record, candidate, options.hasReplacementCue));
  const added = {
    ...candidate,
    // "I told you, don't run npm" is new to memory but not to the user: one strike already.
    strikes: options.isRestatement ? candidate.strikes + 1 : candidate.strikes,
    supersedes: [...candidate.supersedes, ...replaced.map((record) => record.id)],
  };
  const next = records
    .filter((record) => record.id !== candidate.id)
    .map((record) => (replaced.includes(record)
      ? { ...record, status: /** @type {const} */ ('superseded'), supersededBy: added.id, statusReason: `replaced by ${added.id} "${added.text}"` }
      : record));
  return { records: [...next, added], outcome: { type: 'added', record: added, replaced } };
}

/**
 * Retires the least recently surfaced facts, then lessons, once too many are active.
 * Decisions and rules are never retired here.
 * @param {import('./types').MemoryRecord[]} records
 * @param {number} maxActive
 */
function applyActiveCap(records, maxActive) {
  let excess = records.filter((record) => record.status === 'active').length - maxActive;
  if (excess <= 0) return records;
  const retiring = new Set();
  for (const kind of ['fact', 'lesson']) {
    const candidates = records
      .filter((record) => record.status === 'active' && record.kind === kind)
      .sort((first, second) => String(first.surfaced.last || first.source.at).localeCompare(String(second.surfaced.last || second.source.at)));
    for (const record of candidates) {
      if (excess <= 0) break;
      retiring.add(record.id);
      excess -= 1;
    }
  }
  return records.map((record) => (retiring.has(record.id)
    ? { ...record, status: /** @type {const} */ ('retired'), statusReason: 'retired to stay under the active record cap' }
    : record));
}

module.exports = { upsertRecord, applyActiveCap, DUPLICATE_SIMILARITY };
