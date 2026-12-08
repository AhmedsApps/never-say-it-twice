// @ts-check
// Reads the back-and-forth of a conversation rather than single directives: what
// Claude proposed, whether the user said yes to it, and whether the user corrected
// how things work. Pure. A proposal only counts once the user confirms it.
'use strict';

const { CUES } = require('./patterns/cues');
const { splitSentences, splitReason, tidy, capitalise } = require('./extract');

/**
 * Sentences in Claude's reply that propose something, for "yes, do it" to confirm.
 * @param {string} message
 * @returns {{text: string, why: string|null}[]}
 */
function findProposals(message) {
  return splitSentences(message)
    .filter((sentence) => CUES.proposal.re.test(sentence) && !CUES.question.re.test(sentence))
    .slice(0, 3)
    .map((sentence) => {
      const { body, why } = splitReason(sentence);
      const text = tidy(body.replace(/^.*?\b(I recommend|I suggest|we should|I'?ll)\b\s*(that\s+)?(we\s+)?/i, ''));
      return { text: capitalise(text || tidy(body)), why };
    });
}

/** @param {string} prompt */
function isConfirmation(prompt) {
  return CUES.confirmation.re.test(prompt);
}

/**
 * The corrected fact in "no, tests need DOCKER=1 set", or null if this is not a correction.
 * @param {string} prompt
 */
function findCorrection(prompt) {
  if (!CUES.correction.re.test(prompt)) return null;
  const first = splitSentences(prompt).find((sentence) => !CUES.question.re.test(sentence));
  if (!first) return null;
  const { body, why } = splitReason(first);
  const text = tidy(body.replace(/^\s*(that'?s (wrong|not right)|it doesn'?t work|wrong)\b[,.:]?\s*/i, ''));
  // A correction must say how things are; "no worries, thanks" says nothing to keep.
  const statesSomething = /\b(need|needs|must|should|has to|have to|use|run|requires?|is|are|only|instead|works?)\b/i.test(text);
  return text.length >= 6 && statesSomething ? { text: capitalise(text), why } : null;
}

module.exports = { findProposals, isConfirmation, findCorrection };
