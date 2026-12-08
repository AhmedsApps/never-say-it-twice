// @ts-check
// The rest of job 1: decisions Claude proposed and the user accepted. Stop keeps the
// proposal sentences of Claude's last reply; if the very next prompt is a plain "yes,
// do it", they are saved as decisions with Claude's reason. Any other reply drops
// them. It must never save a proposal the user did not confirm.
'use strict';

const { findProposals, isConfirmation } = require('../domain/conversation');
const { receiptFor } = require('../domain/receipts');
const { buildRecord, saveRecords } = require('./capture');

/** Stop step: keep this reply's proposals until the next prompt. */
function rememberProposals(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const message = String(hookContext.input.last_assistant_message || '');
  hookContext.session.proposals = message ? findProposals(message) : [];
  return null;
}

/** UserPromptSubmit step: "yes, do it" turns the kept proposals into decisions. */
function confirmProposals(/** @type {import('../domain/types').HookContext} */ hookContext) {
  const proposals = hookContext.session.proposals;
  hookContext.session.proposals = [];
  const prompt = String(hookContext.input.prompt || '');
  if (!proposals.length || !isConfirmation(prompt)) return null;
  const records = proposals.map((proposal) => buildRecord(hookContext, {
    text: `Agreed: ${proposal.text}`,
    why: proposal.why,
    kind: 'decision',
    quote: `assistant proposed "${proposal.text}"; user replied "${prompt.slice(0, 80)}"`,
    via: 'assistant-proposal-confirmed',
  }));
  const outcomes = saveRecords(hookContext, records, { hasReplacementCue: false, isRestatement: false });
  for (const outcome of outcomes) hookContext.capturedRecordIds.add(outcome.record.id);
  return { contexts: outcomes.map((outcome) => receiptFor(outcome, hookContext.cliCommand)) };
}

module.exports = { rememberProposals, confirmProposals };
