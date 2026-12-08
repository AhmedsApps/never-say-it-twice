// @ts-check
// Renders .claude/nsit/MEMORY.md, the human-readable view of memory.json. Each record
// shows its text, why, where it came from, where it applies and when it ends, so a
// reader needs no decoding. Regenerated in full on every change. Pure.
'use strict';

const { describeScope, describeExpiry } = require('./render');

const ENDED_TO_SHOW = 20;

/** @param {import('./types').MemoryRecord} record */
function describeOrigin(record) {
  const source = record.source;
  const who = source.name ? `${source.who} ${source.name}` : source.who;
  const when = source.at.slice(0, 16).replace('T', ' ');
  const details = [source.via, `${when} UTC`];
  if (source.commit) details.push(`commit ${source.commit}`);
  return `${who} (${details.join(', ')}): "${source.quote}"`;
}

/** @param {import('./types').MemoryRecord} record */
function describeEnforcement(record) {
  if (!record.enforce || record.enforce.mode === 'off' || record.status !== 'active') return null;
  if (record.kind === 'lesson') return 'Blocked straight away (known failure)';
  if (record.enforce.mode === 'warn') return 'Reminded only (unblocked)';
  return `Broken ${record.strikes} time(s) so far; blocked once it keeps happening`;
}

/** @param {import('./types').MemoryRecord} record */
function renderRecord(record) {
  const appliesParts = [`Applies to: ${describeScope(record.scope)}`];
  const ends = describeExpiry(record.expires);
  if (ends) appliesParts.push(`Ends when: ${ends}`);
  const enforcement = describeEnforcement(record);
  if (enforcement) appliesParts.push(enforcement);
  const lines = [
    `- [${record.id}] ${record.text}`,
    `  Why: ${record.why || 'not given yet'}`,
    `  From: ${describeOrigin(record)}`,
    `  ${appliesParts.join(' · ')}`,
  ];
  if (record.status !== 'active' && record.statusReason) lines.push(`  Status: ${record.status}, ${record.statusReason}`);
  if (record.evidence.length) lines.push(`  Evidence: ${record.evidence[record.evidence.length - 1].what}`);
  return lines.join('\n');
}

/**
 * @param {string} title
 * @param {import('./types').MemoryRecord[]} records
 */
function renderSection(title, records) {
  if (!records.length) return [];
  return [`## ${title}`, '', ...records.map(renderRecord), ''];
}

/**
 * @param {import('./types').MemoryRecord[]} records
 * @returns {string}
 */
function renderMemoryMarkdown(records) {
  const active = records.filter((record) => record.status === 'active');
  const ended = records
    .filter((record) => ['expired', 'superseded', 'retired'].includes(record.status))
    .slice(-ENDED_TO_SHOW)
    .reverse();
  return [
    '# Project memory (never-say-it-twice)',
    '',
    'Generated from memory.json; edit through the plugin CLI, not by hand.',
    '',
    ...renderSection('Decisions and rules', active.filter((record) => record.kind === 'decision' || record.kind === 'rule')),
    ...renderSection('Lessons and known pitfalls', active.filter((record) => record.kind === 'lesson' || record.kind === 'fact')),
    ...renderSection('Needs checking (stale)', records.filter((record) => record.status === 'stale')),
    ...renderSection(`Ended (last ${ENDED_TO_SHOW})`, ended),
  ].join('\n');
}

module.exports = { renderMemoryMarkdown, renderRecord };
