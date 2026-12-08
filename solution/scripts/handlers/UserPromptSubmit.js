// @ts-check
// The UserPromptSubmit hook: end rules whose date passed or that the user declared
// done, capture what the user agreed, then bring up the scoped rules this prompt touches. Orchestration only; each step lives in a service.
'use strict';

const { expireDatedRules, endRulesFromChat } = require('../services/expire');
const { captureDecisions } = require('../services/capture');
const { surfaceForPrompt } = require('../services/surface');

const steps = [
  expireDatedRules,
  endRulesFromChat,
  captureDecisions,
  surfaceForPrompt,
];

module.exports = { steps };
