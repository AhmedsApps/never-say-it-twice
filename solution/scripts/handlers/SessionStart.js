// @ts-check
// The SessionStart hook: refresh the views and brief Claude on what matters before
// the first prompt. Orchestration only; each step lives in a service.
'use strict';

const { checkAllConditionsAtStart } = require('../services/expire');
const { briefKnownPitfalls } = require('../services/lessons');
const { refreshViewsAtStart, briefGlobalRulesWhenClaudeMdIsOff } = require('../services/briefing');

const steps = [
  checkAllConditionsAtStart,
  refreshViewsAtStart,
  briefGlobalRulesWhenClaudeMdIsOff,
  briefKnownPitfalls,
];

module.exports = { steps };
