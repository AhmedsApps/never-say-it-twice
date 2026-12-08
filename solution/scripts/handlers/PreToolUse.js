// @ts-check
// The PreToolUse hook: count the call, enforce rules that keep getting broken, then
// bring up rules scoped to the file or command. Orchestration only; each step lives in a service.
'use strict';

const { countToolCall } = require('../services/session-tracking');
const { expireDatedRules } = require('../services/expire');
const { enforceRules } = require('../services/enforce');
const { surfaceForToolCall } = require('../services/surface');

const steps = [
  countToolCall,
  expireDatedRules,
  enforceRules,
  surfaceForToolCall,
];

module.exports = { steps };
