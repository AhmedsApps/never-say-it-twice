// @ts-check
// The short notes Claude sees right after the plugin saved, merged or replaced
// something. They show the stored scope and reason so Claude can fix a wrong guess
// on the spot with the CLI command they include. Pure text building.
'use strict';

const { describeScope, describeExpiry } = require('./render');

/**
 * @param {{type: 'added'|'merged', record: import('./types').MemoryRecord, replaced: import('./types').MemoryRecord[]}} outcome
 * @param {string} cliCommand
 */
function receiptFor(outcome, cliCommand) {
  const record = outcome.record;
  if (outcome.type === 'merged') {
    return `nsit: ${record.id} "${record.text}" was already saved; counted as said again (${record.restated}x). ` +
      'Breaking it now gets blocked sooner.';
  }
  const ends = describeExpiry(record.expires);
  const parts = [
    `nsit saved ${record.id} "${record.text}" (applies: ${describeScope(record.scope)}; why: ${record.why || 'MISSING'}${ends ? `; ends when: ${ends}` : ''}).`,
  ];
  for (const old of outcome.replaced) parts.push(`Replaced ${old.id} "${old.text}" -> ${record.id}.`);
  if (!record.why) {
    parts.push(`No reason was given: ask the user why in one short question, or infer it from the conversation, then run: ${cliCommand} update ${record.id} --why "..."`);
  }
  parts.push(`If the scope is wrong, run: ${cliCommand} update ${record.id} --scope "glob,..." (or --global).`);
  return parts.join(' ');
}

module.exports = { receiptFor };
