// @ts-check
// The PostToolUseFailure hook: remember the failed command for this session, so a
// later fix can turn it into a lesson. Orchestration only; the step lives in a service.
'use strict';

const { rememberFailedCommand } = require('../services/lessons');

const steps = [
  rememberFailedCommand,
];

module.exports = { steps };
