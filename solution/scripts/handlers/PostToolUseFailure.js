// @ts-check
// The PostToolUseFailure hook: an ordered list of steps. Orchestration only, no rules of its own.
// Each step takes the hookContext and returns a partial answer or nothing.
'use strict';

/** @type {((hookContext: import('../domain/types').HookContext) => import('../domain/types').StepOutput|void)[]} */
const steps = [];

module.exports = { steps };
