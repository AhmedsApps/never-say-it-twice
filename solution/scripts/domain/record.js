// @ts-check
// Builds memory records with every field filled in, and upgrades stored files to the
// current shape. Records are plain objects, never classes, so they serialise as is.
// Pure: the caller passes the time in. It must never let a half-built record through.
'use strict';

const crypto = require('crypto');

const SCHEMA_VERSION = 1;
const KINDS = ['decision', 'rule', 'lesson', 'fact'];
const STATUSES = ['active', 'expired', 'stale', 'superseded', 'retired'];

/**
 * A short id from the normalised text, so the same sentence always gets the same id.
 * Every word counts here, "always" and "never" included, so opposite rules differ.
 * @param {string} text
 */
function recordIdFor(text) {
  const normalised = String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return 'r' + crypto.createHash('sha1').update(normalised).digest('hex').slice(0, 5);
}

/**
 * @param {Partial<import('./types').RecordSource>} source
 * @param {string} text
 * @param {string} nowIso
 * @returns {import('./types').RecordSource}
 */
function buildSource(source, text, nowIso) {
  return {
    who: source.who || 'user',
    name: source.name || null,
    via: source.via || 'chat',
    quote: String(source.quote || text).slice(0, 300),
    session: source.session || null,
    at: source.at || nowIso,
    commit: source.commit || null,
  };
}

/**
 * A record with no paths and no tags applies everywhere, so it is global.
 * @param {Partial<import('./types').RecordScope>} scope
 * @returns {import('./types').RecordScope}
 */
function buildScope(scope) {
  const paths = [...(scope.paths || [])];
  const tags = [...(scope.tags || [])];
  return { global: Boolean(scope.global) || (!paths.length && !tags.length), paths, tags };
}

/**
 * Fills defaults and validates. Throws on a shape the rules could not handle, so a
 * bad record from the CLI or from disk never reaches the decision code.
 * @param {Partial<import('./types').MemoryRecord> & {text: string}} partial
 * @param {string} nowIso
 * @returns {import('./types').MemoryRecord}
 */
function makeRecord(partial, nowIso) {
  const text = String(partial.text || '').trim();
  if (!text) throw new Error('a record needs text');
  const kind = partial.kind || 'rule';
  if (!KINDS.includes(kind)) throw new Error(`unknown record kind "${kind}"`);
  const status = partial.status || 'active';
  if (!STATUSES.includes(status)) throw new Error(`unknown record status "${status}"`);
  return {
    id: partial.id || recordIdFor(text),
    kind,
    text,
    why: partial.why ? String(partial.why).trim() : null,
    source: buildSource(partial.source || {}, text, nowIso),
    scope: buildScope(partial.scope || {}),
    expires: partial.expires || { kind: 'none', arg: null, text: null },
    anchors: [...(partial.anchors || [])],
    enforce: partial.enforce || null,
    status,
    statusReason: partial.statusReason || null,
    strikes: partial.strikes || 0,
    violations: [...(partial.violations || [])],
    restated: partial.restated || 0,
    evidence: [...(partial.evidence || [])],
    supersedes: [...(partial.supersedes || [])],
    supersededBy: partial.supersededBy || null,
    surfaced: partial.surfaced || { count: 0, last: null },
  };
}

/**
 * Reads whatever is on disk and returns current-shape records. Unknown or broken
 * entries are dropped rather than crashing a hook.
 * @param {any} stored
 * @param {string} nowIso
 * @returns {import('./types').MemoryRecord[]}
 */
function migrateStoredMemory(stored, nowIso) {
  const rawRecords = Array.isArray(stored) ? stored : (stored && stored.records) || [];
  const records = [];
  for (const raw of rawRecords) {
    try {
      records.push(makeRecord(raw, nowIso));
    } catch {
      // A record we cannot read is skipped; the rest of memory still works.
    }
  }
  return records;
}

/** @param {import('./types').MemoryRecord} record */
function isActive(record) {
  return record.status === 'active';
}

module.exports = { SCHEMA_VERSION, makeRecord, migrateStoredMemory, recordIdFor, isActive };
