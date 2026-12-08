// @ts-check
// The SessionStart hook: end rules whose condition is met, refresh the views, then
// brief Claude on known pitfalls and on CLAUDE.md lines that need a fix before the
// first prompt. Orchestration only; each step lives in a service.
'use strict';

const { checkAllConditionsAtStart } = require('../services/expire');
const { refreshViewsAtStart, briefGlobalRulesWhenClaudeMdIsOff } = require('../services/briefing');
const { briefKnownPitfalls } = require('../services/lessons');
const { proposeClaudeMdFixes } = require('../services/hygiene');

const steps = [
  checkAllConditionsAtStart,
  refreshViewsAtStart,
  briefGlobalRulesWhenClaudeMdIsOff,
  briefKnownPitfalls,
  proposeClaudeMdFixes,
];

module.exports = { steps };
