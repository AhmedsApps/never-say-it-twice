// @ts-check
// The UserPromptSubmit hook: end rules whose date passed or that the user declared
// done, save what the user agreed (stated, confirmed or corrected), then bring up the
// scoped rules this prompt touches. Orchestration only; each step lives in a service.
'use strict';

const { expireDatedRules, endRulesFromChat } = require('../services/expire');
const { confirmProposals } = require('../services/proposals');
const { captureDecisions } = require('../services/capture');
const { captureCorrection } = require('../services/lessons');
const { captureCommandSwitch } = require('../services/lessons-chat');
const { surfaceForPrompt } = require('../services/surface');

const steps = [
  expireDatedRules,
  endRulesFromChat,
  confirmProposals,
  captureDecisions,
  captureCommandSwitch,
  captureCorrection,
  surfaceForPrompt,
];

module.exports = { steps };
