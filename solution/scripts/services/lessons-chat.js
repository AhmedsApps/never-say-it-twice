// @ts-check
// Use case for job 4, chat side: "use the test:node scripts instead" after `npm test`
// failed becomes a lesson that blocks `npm test` next time and names the script to run.
// It runs after captureDecisions, so a rule like "actually, switch to pnpm instead"
// stays with the job 5 supersede logic, and it never stores a second lesson for an
// alternative that an earlier failure-then-fix already taught.
'use strict';

const { findCommandSwitch, pickFailure, lessonFromSwitch, findLessonFor } = require('../domain/command-switch');
const { mentionsSensitiveFile, hasReplacementCue } = require('../domain/extract');
const { receiptFor } = require('../domain/receipts');
const { buildRecord, saveRecords } = require('./capture');

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {import('../domain/types').MemoryRecord} lesson
 */
function alreadyLearned(hookContext, lesson) {
  hookContext.capturedRecordIds.add(lesson.id);
  return { contexts: [`nsit: already learned ${lesson.id} "${lesson.text}", so nothing new was saved.`] };
}

/**
 * UserPromptSubmit step.
 * @param {import('../domain/types').HookContext} hookContext
 * @returns {import('../domain/types').StepOutput|null}
 */
function captureCommandSwitch(hookContext) {
  const prompt = String(hookContext.input.prompt || '');
  if (hookContext.capturedRecordIds.size || mentionsSensitiveFile(prompt)) return null;
  const commandSwitch = findCommandSwitch(prompt);
  if (!commandSwitch) return null;
  const known = findLessonFor(hookContext.store.loadRecords(), commandSwitch.alternative);
  if (known) return alreadyLearned(hookContext, known);
  const failure = pickFailure(hookContext.session.failures, commandSwitch);
  const lesson = lessonFromSwitch(commandSwitch, failure);
  const record = buildRecord(hookContext, { text: lesson.text, why: lesson.why, kind: 'lesson', quote: prompt.slice(0, 300), via: 'chat-correction' }, {
    ...(lesson.enforce ? { enforce: lesson.enforce, strikes: 2 } : {}),
    evidence: failure ? [{ at: hookContext.clock.now().toISOString(), what: `${failure.command} failed: ${failure.errorLine}` }] : [],
  });
  const [outcome] = saveRecords(hookContext, [record], { hasReplacementCue: hasReplacementCue(prompt), isRestatement: false });
  hookContext.capturedRecordIds.add(outcome.record.id);
  if (!failure || !lesson.enforce) return { contexts: [receiptFor(outcome, hookContext.cliCommand)] };
  // The failure is answered now, so a later success must not pair with it a second time.
  hookContext.session.failures = hookContext.session.failures.filter((earlier) => earlier.normalized !== failure.normalized);
  return { contexts: [`${receiptFor(outcome, hookContext.cliCommand)} Next time \`${failure.normalized}\` is blocked with this advice.`] };
}

module.exports = { captureCommandSwitch };
