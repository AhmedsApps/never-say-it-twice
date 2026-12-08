// @ts-check
// The PreToolUse hook: count the call and bring up rules scoped to the file or
// command. Orchestration only; each step lives in a service.
'use strict';

const { countToolCall } = require('../services/session-tracking');
const { surfaceForToolCall } = require('../services/surface');

const steps = [
  countToolCall,
  surfaceForToolCall,
];

module.exports = { steps };
