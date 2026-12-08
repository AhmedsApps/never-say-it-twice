// @ts-check
// The PostToolUse hook: remember touched files, learn from a command that fixed an
// earlier failure, re-check git conditions after a merge or checkout, and deliver
// any parked context. Orchestration only; each step lives in a service.
'use strict';

const { learnFromFix } = require('../services/lessons');
const { recheckAfterGitCommand } = require('../services/expire');
const { rememberTouchedFile, deliverParkedContext } = require('../services/session-tracking');

const steps = [
  rememberTouchedFile,
  learnFromFix,
  recheckAfterGitCommand,
  deliverParkedContext,
];

module.exports = { steps };
