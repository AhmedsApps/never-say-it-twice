// @ts-check
// The PostToolUse hook: remember touched files and deliver any parked context.
// Orchestration only; each step lives in a service.
'use strict';

const { rememberTouchedFile, deliverParkedContext } = require('../services/session-tracking');

const steps = [
  rememberTouchedFile,
  deliverParkedContext,
];

module.exports = { steps };
