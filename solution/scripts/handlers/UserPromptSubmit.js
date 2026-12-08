// @ts-check
// The UserPromptSubmit hook: capture what the user agreed, then bring up the scoped
// rules this prompt touches. Orchestration only; each step lives in a service.
'use strict';

const { captureDecisions } = require('../services/capture');
const { surfaceForPrompt } = require('../services/surface');

const steps = [
  captureDecisions,
  surfaceForPrompt,
];

module.exports = { steps };
