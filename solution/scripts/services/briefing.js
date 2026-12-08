// @ts-check
// SessionStart steps that are not about one job: keeping the views fresh and, when
// CLAUDE.md writing is switched off, delivering the global rules as context instead.
// It must never repeat rules that CLAUDE.md already loads natively.
'use strict';

const { refreshViews } = require('./views');
const { renderInjection } = require('../domain/render');

/** @param {import('../domain/types').HookContext} hookContext */
function refreshViewsAtStart(hookContext) {
  refreshViews(hookContext);
  return null;
}

/** @param {import('../domain/types').HookContext} hookContext */
function briefGlobalRulesWhenClaudeMdIsOff(hookContext) {
  if (hookContext.settings.writeClaudeMd) return null;
  const globalRules = hookContext.store.loadRecords()
    .filter((record) => record.status === 'active' && record.scope.global && (record.kind === 'decision' || record.kind === 'rule'));
  const text = renderInjection(globalRules, {
    maxRules: hookContext.settings.claudeMdLines,
    maxChars: hookContext.settings.sessionStartChars,
    heading: 'nsit: project rules agreed in earlier sessions:',
  });
  return text ? { contexts: [text] } : null;
}

module.exports = { refreshViewsAtStart, briefGlobalRulesWhenClaudeMdIsOff };
