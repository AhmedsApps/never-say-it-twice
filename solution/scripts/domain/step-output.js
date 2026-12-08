// @ts-check
// Merges what the steps of one hook said into a single answer. Context lines are kept
// in step order until the character budget runs out; one deny is enough to deny.
// Pure. It never decides anything itself, it only combines.
'use strict';

// Claude Code cuts any context field above 10,000 characters, so nothing we send
// may go past that, whatever the settings say.
const HARD_CONTEXT_LIMIT = 10000;

/**
 * @param {(import('./types').StepOutput|null|undefined)[]} stepOutputs
 * @param {number} characterBudget
 * @returns {{context: string, denyReason: string|null}}
 */
function combineStepOutputs(stepOutputs, characterBudget) {
  const budget = Math.min(characterBudget, HARD_CONTEXT_LIMIT);
  const kept = [];
  let used = 0;
  let denyReason = null;
  for (const output of stepOutputs) {
    if (!output) continue;
    if (output.denyReason && !denyReason) denyReason = output.denyReason;
    for (const line of output.contexts || []) {
      if (!line) continue;
      if (used + line.length + 1 > budget) continue;
      kept.push(line);
      used += line.length + 1;
    }
  }
  return { context: kept.join('\n'), denyReason };
}

module.exports = { combineStepOutputs, HARD_CONTEXT_LIMIT };
