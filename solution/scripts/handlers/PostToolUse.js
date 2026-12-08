// @ts-check
// The PostToolUse hook: remember touched files, re-check git conditions after a merge
// or checkout, and deliver any parked context.
// Orchestration only; each step lives in a service.
'use strict';

const { recheckAfterGitCommand } = require('../services/expire');
const { rememberTouchedFile, deliverParkedContext } = require('../services/session-tracking');

const steps = [
  rememberTouchedFile,
  recheckAfterGitCommand,
  deliverParkedContext,
];

module.exports = { steps };
