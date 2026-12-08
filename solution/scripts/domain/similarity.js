// @ts-check
// Word-level similarity between two rules, used to spot duplicates and replacements,
// and to judge whether a prompt is about a rule. Plain Jaccard over normalised word
// sets: cheap, predictable and easy to explain. Pure; no I/O.
'use strict';

const STOPWORDS = new Set((
  'a an the and or but of to in on at for with by from as is are was were be been being it its ' +
  'this that these those we you i he she they them our your my me us do does did not no yes ' +
  'please can could should would will shall may might just so then than there here what which ' +
  'who when where why how all any some each every into onto about over under again also only ' +
  'very too more most such own same other before after up down out off if else let lets let\'s ' +
  'always never don\'t dont must make sure remember now going forward instead actually ' +
  'use using used run running file files folder thing things'
).split(/\s+/));

/**
 * Trims common English endings so "commits", "committing" and "commit" compare equal.
 * Deliberately crude: it only has to agree with itself.
 * @param {string} word
 */
function stem(word) {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3).replace(/(.)\1$/, '$1');
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2).replace(/(.)\1$/, '$1');
  if (word.length > 4 && word.endsWith('es')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/**
 * The meaningful words of a text: lowercase, stopwords dropped, stemmed.
 * "We always commit with signed commits" gives {commit, sign}.
 * @param {string} text
 * @returns {Set<string>}
 */
function meaningfulWords(text) {
  const words = String(text).toLowerCase().match(/[a-z0-9][a-z0-9'._-]*/g) || [];
  const kept = new Set();
  for (const raw of words) {
    const word = raw.replace(/[._'-]+$/, '');
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    kept.add(stem(word));
  }
  return kept;
}

/**
 * Jaccard similarity of two word sets, from 0 (nothing shared) to 1 (same words).
 * @param {Set<string>} first
 * @param {Set<string>} second
 */
function jaccard(first, second) {
  if (first.size === 0 && second.size === 0) return 0;
  let shared = 0;
  for (const word of first) if (second.has(word)) shared += 1;
  return shared / (first.size + second.size - shared);
}

/**
 * Similarity of two texts.
 * @param {string} firstText
 * @param {string} secondText
 */
function textSimilarity(firstText, secondText) {
  return jaccard(meaningfulWords(firstText), meaningfulWords(secondText));
}

/**
 * How many meaningful words two texts share.
 * @param {string} firstText
 * @param {string} secondText
 */
function sharedWordCount(firstText, secondText) {
  const second = meaningfulWords(secondText);
  let shared = 0;
  for (const word of meaningfulWords(firstText)) if (second.has(word)) shared += 1;
  return shared;
}

module.exports = { meaningfulWords, jaccard, textSimilarity, sharedWordCount, stem };
