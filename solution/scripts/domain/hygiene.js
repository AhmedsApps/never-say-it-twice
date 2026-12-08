// @ts-check
// Keeps memory clean: a rule said twice is merged into one, and a rule that replaces
// an older one marks the old one superseded instead of sitting next to it. Also caps
// how many records stay active. Pure: records in, records out, plus what happened.
// It must never silently retire a decision.
'use strict';

const { textSimilarity } = require('./similarity');
const { globsOverlap } = require('./glob');
const { TOOL_CATEGORIES } = require('./patterns/categories');

const DUPLICATE_SIMILARITY = 0.6;
const RELATED_SIMILARITY = 0.3;
const FLIP_SIMILARITY = 0.5;
const POSITIVE = /\b(always|use|uses|prefer|must|run|stick with|go with|switch(ed)? to)\b/i;
const NEGATIVE = /\b(never|don'?t|do not|avoid|stop using|no more|leave .+ alone)\b/i;
const CHOICE_VERB = /\b(use|uses|prefer|go with|stick with|switch(ed)? to)\b/i;

/** @param {import('./types').RecordScope} first @param {import('./types').RecordScope} second */
function scopesOverlap(first, second) {
  if (first.global || second.global) return first.global && second.global;
  const sharesTag = first.tags.some((tag) => second.tags.includes(tag));
  const sharesPath = first.paths.some((one) => second.paths.some((other) => globsOverlap(one, other)));
  return sharesTag || sharesPath;
}

/** @param {string} text */
function polarityOf(text) {
  if (NEGATIVE.test(text)) return 'negative';
  return POSITIVE.test(text) ? 'positive' : null;
}

/** @param {string} text @returns {Map<string, Set<string>>} category -> members named */
function namedChoices(text) {
  const words = new Set(String(text).toLowerCase().match(/[a-z0-9]+/g) || []);
  const choices = new Map();
  for (const [category, members] of Object.entries(TOOL_CATEGORIES)) {
    const named = members.filter((member) => words.has(member));
    if (named.length) choices.set(category, new Set(named));
  }
  return choices;
}

/** True when both texts pick from the same category but not the same thing. */
function changesSameChoice(/** @type {string} */ oldText, /** @type {string} */ newText) {
  const oldChoices = namedChoices(oldText);
  for (const [category, newMembers] of namedChoices(newText)) {
    const oldMembers = oldChoices.get(category);
    if (oldMembers && [...newMembers].some((member) => !oldMembers.has(member))) return true;
  }
  return false;
}

/**
 * @param {import('./types').MemoryRecord} older
 * @param {import('./types').MemoryRecord} newer
 * @param {boolean} hasReplacementCue
 */
function replaces(older, newer, hasReplacementCue) {
  const isSameFamily = (older.kind === 'lesson') === (newer.kind === 'lesson');
  if (!isSameFamily || !scopesOverlap(older.scope, newer.scope)) return false;
  const similarity = textSimilarity(older.text, newer.text);
  const flipsPolarity = polarityOf(older.text) !== null && polarityOf(newer.text) !== null && polarityOf(older.text) !== polarityOf(newer.text);
  // A flipped polarity alone needs a closer match than the design's 0.3: "we use pnpm,
  // not npm" and "never run npm" agree with each other although one is positive.
  if (similarity >= RELATED_SIMILARITY && hasReplacementCue) return true;
  if (similarity > FLIP_SIMILARITY && flipsPolarity) return true;
  const bothChoose = CHOICE_VERB.test(older.text) && CHOICE_VERB.test(newer.text);
  return changesSameChoice(older.text, newer.text) && (hasReplacementCue || bothChoose);
}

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

module.exports = { upsertRecord, applyActiveCap, scopesOverlap, replaces, polarityOf, DUPLICATE_SIMILARITY };
