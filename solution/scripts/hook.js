#!/usr/bin/env node
// @ts-check
// Entry point for every hook: `node hook.js <EventName>` with the event JSON on stdin.
// It reads the input, runs that event's steps, prints the answer and exits 0. It must
// never exit with another code or let an error escape: a broken memory plugin must
// not break the user's session. Errors go to .claude/nsit/state/errors.log.
'use strict';

const { createHookContext, saveSessionState } = require('./infra/context');
const { formatHookAnswer, PRE_TOOL_USE_CAN_CARRY_CONTEXT } = require('./infra/out');
const { combineStepOutputs, HARD_CONTEXT_LIMIT } = require('./domain/step-output');

// Registry of handlers: a new event is one file plus one line here.
const HANDLERS = {
  SessionStart: require('./handlers/SessionStart'),
  UserPromptSubmit: require('./handlers/UserPromptSubmit'),
  PreToolUse: require('./handlers/PreToolUse'),
  PostToolUse: require('./handlers/PostToolUse'),
  PostToolUseFailure: require('./handlers/PostToolUseFailure'),
  Stop: require('./handlers/Stop'),
};

// Windows pipes throw on readFileSync(0), so stdin is read as a stream everywhere.
async function readStandardInput() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

/**
 * Runs each step in order. A step that throws is logged and skipped; the others run.
 * @param {((hookContext: any) => any)[]} steps
 * @param {import('./domain/types').HookContext} hookContext
 */
function runSteps(steps, hookContext) {
  const outputs = [];
  for (const step of steps) {
    try {
      const output = step(hookContext);
      if (output) hookContext.log.debug(`${hookContext.eventName}.${step.name}: ${JSON.stringify(output)}`);
      outputs.push(output);
    } catch (error) {
      hookContext.log.error(`${hookContext.eventName}.${step.name}`, error);
    }
  }
  return outputs;
}

/** @param {string} eventName @param {string} rawInput */
function handleEvent(eventName, rawInput) {
  const handler = /** @type {Record<string, {steps: any[]}>} */ (HANDLERS)[eventName];
  if (!handler) return '';
  const input = rawInput.trim() ? JSON.parse(rawInput) : {};
  const hookContext = createHookContext({ eventName, input, environment: process.env });
  // With NSIT_DEBUG=1 every event's input is logged, which is how the hook fields were probed.
  hookContext.log.debug(`${eventName} input: ${rawInput.slice(0, 2000)}`);
  const budget = eventName === 'SessionStart' ? hookContext.settings.sessionStartChars : HARD_CONTEXT_LIMIT;
  const answer = combineStepOutputs(runSteps(handler.steps, hookContext), budget);
  if (eventName === 'PreToolUse' && !PRE_TOOL_USE_CAN_CARRY_CONTEXT && answer.context) {
    hookContext.session.pendingContext.push(answer.context);
    answer.context = '';
  }
  saveSessionState(hookContext);
  return formatHookAnswer(eventName, answer);
}

async function main() {
  try {
    const output = handleEvent(process.argv[2] || '', await readStandardInput());
    if (output) process.stdout.write(output);
  } catch (error) {
    // Last-resort guard: nothing has a log yet if the input itself was broken.
    process.stderr.write(`never-say-it-twice: ${error instanceof Error ? error.message : String(error)}\n`);
  } finally {
    process.exitCode = 0;
  }
}

main();
