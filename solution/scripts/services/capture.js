// @ts-check
// Use case for job 1: turn what the user said into stored records with who, when,
// why, where it applies and when it ends, then answer with a receipt. It gathers the
// facts the pure extractors need (folders, existing paths, git identity) and saves
// through the store. It must never capture from a prompt that mentions a secrets file.
'use strict';

const { findCandidates, mentionsSensitiveFile, hasReplacementCue, isRestatement } = require('../domain/extract');
const { inferScope, findAnchors, findPathMentions } = require('../domain/scope');
const { makeRecord } = require('../domain/record');
const { extractEnforce } = require('../domain/enforce-rules');
const { upsertRecord, applyActiveCap } = require('../domain/hygiene');
const { receiptFor } = require('../domain/receipts');
const { parseExpiry } = require('../domain/expiry');
const { withMergeBaseline } = require('./expire');
const { refreshViews } = require('./views');

/**
 * What exists on disk for the paths a sentence names, so scope stays pure.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string} text
 */
function gatherScopeFacts(hookContext, text) {
  const { files, projectRoot, session } = hookContext;
  const existingPaths = findPathMentions(text).filter((mention) => !/[*?]/.test(mention) && files.existsInProject(projectRoot, mention));
  return {
    directories: files.listDirectories(projectRoot, 3),
    existingPaths,
    lastTouchedFile: session.touchedFiles[session.touchedFiles.length - 1] || null,
  };
}

/**
 * @typedef {{text: string, why: string|null, kind: import('../domain/types').RecordKind, quote: string, via: string, who?: string}} Draft
 */

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {Draft} draft
 * @param {Partial<import('../domain/types').MemoryRecord>} [extra]
 */
function buildRecord(hookContext, draft, extra = {}) {
  const nowIso = hookContext.clock.now().toISOString();
  const facts = gatherScopeFacts(hookContext, draft.text);
  const scope = inferScope(draft.text, facts);
  return makeRecord({
    kind: draft.kind,
    text: draft.text,
    why: draft.why,
    source: {
      who: draft.who || 'user', name: draft.who && draft.who !== 'user' ? null : hookContext.git.userName(), via: draft.via, quote: draft.quote,
      session: hookContext.sessionId, at: nowIso, commit: hookContext.git.headShortSha(),
    },
    scope,
    anchors: findAnchors(draft.text, facts),
    enforce: extractEnforce(draft.text, draft.kind, scope),
    expires: withMergeBaseline(hookContext, parseExpiry(draft.text, hookContext.clock.now())),
    ...extra,
  }, nowIso);
}

/**
 * Saves records one by one so each can merge with or replace the ones before it.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {import('../domain/types').MemoryRecord[]} candidates
 * @param {{hasReplacementCue: boolean, isRestatement: boolean}} cues
 */
function saveRecords(hookContext, candidates, cues) {
  const outcomes = [];
  hookContext.store.updateRecords((records) => {
    let next = records;
    for (const candidate of candidates) {
      const result = upsertRecord(next, candidate, cues);
      next = result.records;
      outcomes.push(result.outcome);
    }
    return applyActiveCap(next, hookContext.settings.maxActive);
  });
  refreshViews(hookContext);
  return outcomes;
}

/**
 * UserPromptSubmit step: capture decisions and rules stated in the prompt.
 * @param {import('../domain/types').HookContext} hookContext
 * @returns {import('../domain/types').StepOutput|null}
 */
function captureDecisions(hookContext) {
  const prompt = String(hookContext.input.prompt || '');
  if (!prompt || mentionsSensitiveFile(prompt)) return null;
  const candidates = findCandidates(prompt, hookContext.settings.captureMax);
  if (!candidates.length) return null;
  const records = candidates.map((candidate) => buildRecord(hookContext, { ...candidate, quote: candidate.sentence, via: 'chat' }));
  const outcomes = saveRecords(hookContext, records, { hasReplacementCue: hasReplacementCue(prompt), isRestatement: isRestatement(prompt) });
  // The receipt already shows these rules, so this same prompt must not surface them again.
  for (const outcome of outcomes) hookContext.capturedRecordIds.add(outcome.record.id);
  return { contexts: outcomes.map((outcome) => receiptFor(outcome, hookContext.cliCommand)) };
}

module.exports = { captureDecisions, buildRecord, saveRecords, gatherScopeFacts };
