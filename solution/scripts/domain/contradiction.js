// @ts-check
// Decides whether a newer rule replaces an older one: same place, and either the user
// signalled a change, the polarity flipped on nearly the same words, or both pick a
// different tool from the same category (npm versus pnpm). Pure. It must never call
// two rules about different folders or tasks a replacement.
'use strict';

const { textSimilarity } = require('./similarity');
const { globsOverlap } = require('./glob');
const { TOOL_CATEGORIES } = require('./patterns/categories');

const RELATED_SIMILARITY = 0.3;
const FLIP_SIMILARITY = 0.5;
const POSITIVE = /\b(always|use|uses|prefer|must|run|stick with|go with|switch(ed)? to)\b/i;
const NEGATIVE = /\b(never|don'?t|do not|avoid|stop using|no more|leave .+ alone)\b/i;
const CHOICE_VERB = /\b(use|uses|prefer|go with|stick with|switch(ed)? to)\b/i;

/** @param {import('./types').RecordScope} first @param {import('./types').RecordScope} second */
function scopesOverlap(first, second) {
  if (first.global || second.global) return first.global && second.global;
  const sharesTag = first.tags.some((tag) => second.tags.includes(tag));
  const sharesPath = first.paths.some((one) => second.paths.some((other) => globsOverlap(one, other)));
  return sharesTag || sharesPath;
}

/** @param {string} text */
function polarityOf(text) {
  if (NEGATIVE.test(text)) return 'negative';
  return POSITIVE.test(text) ? 'positive' : null;
}

/** @param {string} text @returns {Map<string, Set<string>>} category -> members named */
function namedChoices(text) {
  const words = new Set(String(text).toLowerCase().match(/[a-z0-9]+/g) || []);
  const choices = new Map();
  for (const [category, members] of Object.entries(TOOL_CATEGORIES)) {
    const named = members.filter((member) => words.has(member));
    if (named.length) choices.set(category, new Set(named));
  }
  return choices;
}

/** True when both texts pick from the same category but not the same thing. */
function changesSameChoice(/** @type {string} */ oldText, /** @type {string} */ newText) {
  const oldChoices = namedChoices(oldText);
  for (const [category, newMembers] of namedChoices(newText)) {
    const oldMembers = oldChoices.get(category);
    if (oldMembers && [...newMembers].some((member) => !oldMembers.has(member))) return true;
  }
  return false;
}

/**
 * @param {import('./types').MemoryRecord} older
 * @param {import('./types').MemoryRecord} newer
 * @param {boolean} hasReplacementCue
 */
function replaces(older, newer, hasReplacementCue) {
  const isSameFamily = (older.kind === 'lesson') === (newer.kind === 'lesson');
  if (!isSameFamily || !scopesOverlap(older.scope, newer.scope)) return false;
  const similarity = textSimilarity(older.text, newer.text);
  const flipsPolarity = polarityOf(older.text) !== null && polarityOf(newer.text) !== null && polarityOf(older.text) !== polarityOf(newer.text);
  // A flipped polarity alone needs a closer match than the design's 0.3: "we use pnpm,
  // not npm" and "never run npm" agree with each other although one is positive.
  if (similarity >= RELATED_SIMILARITY && hasReplacementCue) return true;
  if (similarity > FLIP_SIMILARITY && flipsPolarity) return true;
  const bothChoose = CHOICE_VERB.test(older.text) && CHOICE_VERB.test(newer.text);
  return changesSameChoice(older.text, newer.text) && (hasReplacementCue || bothChoose);
}

module.exports = { scopesOverlap, polarityOf, replaces };
