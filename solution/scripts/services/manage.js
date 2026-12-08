// @ts-check
// Use cases behind the CLI: add, refine, end, forget and unblock records. Hooks and
// the CLI share the same capture and hygiene code, so a record added by hand behaves
// exactly like one captured from chat. It must never delete history: "forget" retires
// a record, and the full trail stays in memory.json.
'use strict';

const { makeRecord } = require('../domain/record');
const { parseExpiry } = require('../domain/expiry');
const { extractEnforce } = require('../domain/enforce-rules');
const { buildRecord, saveRecords } = require('./capture');
const { withMergeBaseline } = require('./expire');
const { refreshViews } = require('./views');

/** @param {string|undefined} scopeText */
function parseScopeOption(scopeText) {
  const paths = String(scopeText || '').split(',').map((part) => part.trim().replace(/\\/g, '/')).filter(Boolean);
  return { global: paths.length === 0, paths, tags: [] };
}

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {{text: string, why?: string, kind?: string, scope?: string, global?: boolean, until?: string}} options
 */
function addRecord(hookContext, options) {
  const kind = /** @type {import('../domain/types').RecordKind} */ (options.kind || 'rule');
  const text = options.until ? `${options.text} until ${options.until}` : options.text;
  let record = buildRecord(hookContext, { text, why: options.why || null, kind, quote: text, via: 'cli' });
  if (options.scope || options.global) {
    const scope = options.global ? { global: true, paths: [], tags: [] } : parseScopeOption(options.scope);
    record = { ...record, scope, enforce: extractEnforce(text, kind, scope) };
  }
  const [outcome] = saveRecords(hookContext, [record], { hasReplacementCue: false, isRestatement: false });
  return outcome;
}

/**
 * Applies a change to one record and re-renders the views.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string} recordId
 * @param {(record: import('../domain/types').MemoryRecord) => import('../domain/types').MemoryRecord} change
 */
function changeRecord(hookContext, recordId, change) {
  /** @type {import('../domain/types').MemoryRecord|null} */
  let changed = null;
  hookContext.store.updateRecords((records) => records.map((record) => {
    if (record.id !== recordId) return record;
    changed = change(record);
    return changed;
  }));
  if (!changed) throw new Error(`no record with id ${recordId}; run "list --all" to see the ids`);
  refreshViews(hookContext);
  return /** @type {import('../domain/types').MemoryRecord} */ (changed);
}

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string} recordId
 * @param {{text?: string, why?: string, kind?: string, scope?: string, global?: boolean, until?: string}} options
 */
function updateRecord(hookContext, recordId, options) {
  const nowIso = hookContext.clock.now().toISOString();
  return changeRecord(hookContext, recordId, (record) => {
    const text = options.text || record.text;
    const kind = /** @type {import('../domain/types').RecordKind} */ (options.kind || record.kind);
    const scope = options.global ? { global: true, paths: [], tags: [] } : options.scope ? parseScopeOption(options.scope) : record.scope;
    const expires = options.until ? withMergeBaseline(hookContext, parseExpiry(`until ${options.until}`, hookContext.clock.now())) : record.expires;
    const enforce = record.kind === 'lesson' ? record.enforce : extractEnforce(text, kind, scope);
    return makeRecord({ ...record, text, kind, scope, expires, enforce, why: options.why || record.why }, nowIso);
  });
}

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string} recordId
 * @param {import('../domain/types').RecordStatus} status
 * @param {string} reason
 */
function setStatus(hookContext, recordId, status, reason) {
  return changeRecord(hookContext, recordId, (record) => ({ ...record, status, statusReason: reason }));
}

/** @param {import('../domain/types').HookContext} hookContext @param {string} recordId */
function unblockRecord(hookContext, recordId) {
  return changeRecord(hookContext, recordId, (record) => {
    if (!record.enforce) throw new Error(`${recordId} is not enforced, so there is nothing to unblock`);
    return { ...record, enforce: { ...record.enforce, mode: 'warn' } };
  });
}

module.exports = { addRecord, updateRecord, setStatus, unblockRecord };
