// @ts-check
// Finds the sentences in a prompt that are worth remembering, and the reason given
// for each. Deterministic: regex cues from patterns/cues.js, no model. It prefers
// missing a paraphrase over storing a one-off task instruction as a permanent rule,
// because Claude can always add a missed record through the CLI. Pure.
'use strict';

const { CUES } = require('./patterns/cues');

// Lead-ins that carry no meaning of their own once the sentence is stored.
// "I told you, don't run npm" is stored as "don't run npm".
// "no more X" keeps its "no": there it is the rule, not a lead-in.
const LEAD_IN = /^\s*(?:(?:no(?!\s+more)|nope|ok(?:ay)?|so|also|and|actually|again|please|I (?:already )?told you|as I said|I said)\b[,:]?\s*)+/i;

/**
 * Splits text into sentences on . ! ? ; and line breaks, but not inside file names
 * such as "pnpm-lock.yaml", because those have no space after the dot.
 * @param {string} text
 * @returns {string[]}
 */
function splitSentences(text) {
  return String(text)
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/**
 * Separates "we use pnpm because of workspaces" into the rule and its reason.
 * @param {string} sentence
 * @returns {{body: string, why: string|null}}
 */
function splitReason(sentence) {
  const match = CUES.why.re.exec(sentence);
  if (!match || match.index === 0) return { body: sentence, why: null };
  return { body: sentence.slice(0, match.index), why: tidy(match[2]) };
}

/** @param {string} text */
function tidy(text) {
  return text.replace(LEAD_IN, '').replace(/[\s,;:.!]+$/, '').replace(/^[\s,;:]+/, '').trim();
}

/**
 * True when the sentence states something meant to last, not a one-off request.
 * @param {string} sentence
 */
function isDurableDirective(sentence) {
  if (CUES.question.re.test(sentence)) return false;
  if (!CUES.directive.re.test(sentence)) return false;
  const isTemporary = CUES.temporary.re.test(sentence) && !/\buntil\b/i.test(sentence);
  if (isTemporary) return false;
  return CUES.durable.re.test(sentence) || CUES.restatement.re.test(sentence);
}

/**
 * The reason for sentence `index`: its own "because" clause, or a follow-up sentence
 * like "It's because the lockfile is pnpm".
 * @param {string[]} sentences
 * @param {number} index
 */
function reasonFor(sentences, index) {
  const own = splitReason(sentences[index]);
  if (own.why) return own;
  const next = sentences[index + 1] || '';
  const followUp = CUES.whyFollowUp.re.exec(next) || /^because\s+(.+)$/i.exec(next);
  return { body: own.body, why: followUp ? tidy(followUp[1]) : null };
}

/**
 * @typedef {{sentence: string, text: string, why: string|null, kind: 'decision'|'rule'}} Candidate
 */

/**
 * The sentences of a prompt that should become records, at most `limit` of them.
 * @param {string} prompt
 * @param {number} limit
 * @returns {Candidate[]}
 */
function findCandidates(prompt, limit) {
  const sentences = splitSentences(prompt);
  /** @type {Candidate[]} */
  const candidates = [];
  sentences.forEach((sentence, index) => {
    if (candidates.length >= limit || !isDurableDirective(sentence)) return;
    const { body, why } = reasonFor(sentences, index);
    const text = tidy(body);
    if (text.length < 4) return;
    const kind = CUES.decisionWords.re.test(sentence) ? 'decision' : 'rule';
    candidates.push({ sentence, text: capitalise(text), why, kind });
  });
  return candidates;
}

/** @param {string} text */
function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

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

/** @param {string} prompt */
function isRestatement(prompt) {
  return CUES.restatement.re.test(prompt);
}

/** @param {string} text */
function mentionsSensitiveFile(text) {
  return CUES.sensitiveFile.re.test(text);
}

/** @param {string} text */
function hasReplacementCue(text) {
  return CUES.replacement.re.test(text);
}

module.exports = {
  splitSentences, splitReason, findCandidates, findProposals, isConfirmation,
  findCorrection, isRestatement, mentionsSensitiveFile, hasReplacementCue, isDurableDirective,
};
