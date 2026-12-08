// @ts-check
// Condition "until the redesign branch is merged". Checked against git: a merge
// commit on the default branch that names the branch, or a branch whose name holds
// every word of the phrase and is merged into the default branch. Pure: git answers
// arrive through the facts object. Unknown git state never ends a rule.
'use strict';

// "the redesign branch is merged", "feature/redesign gets merged", "the redesign is merged".
const PHRASE = /^(?:the\s+)?([\w./-]+?)(?:\s+(?:branch|pr|work|feature|changes))?\s+(?:is\s+|gets\s+|has been\s+|was\s+|are\s+)?merged\b/i;
const IGNORED_BRANCHES = /^(?:origin\/)?(?:HEAD|main|master|develop)$|^origin$/i;

/** @param {string} name */
function nameWords(name) {
  return name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 1 && !['the', 'branch'].includes(word));
}

/** @param {string} candidate @param {string[]} words */
function containsAllWords(candidate, words) {
  const lowered = candidate.toLowerCase();
  return words.length > 0 && words.every((word) => lowered.includes(word));
}

/** @param {string} clause */
function parse(clause) {
  const match = PHRASE.exec(clause);
  return match ? { kind: 'branch-merged', arg: match[1], text: `until ${clause}` } : null;
}

/**
 * @param {import('../types').RecordExpiry & {alreadyMerged?: string[]}} expires
 * @param {any} facts
 * @returns {{isMet: boolean, reason: string}|null}
 */
function check(expires, facts) {
  const words = nameWords(String(expires.arg));
  const target = facts.defaultBranch() || 'the default branch';
  // Branches and merge commits that already matched when the rule was saved are ignored,
  // so a branch that exists but has not moved yet does not end the rule on day one.
  const alreadyMerged = new Set(expires.alreadyMerged || []);
  const mergeLine = (facts.mergeCommitLines() || [])
    .filter((line) => !alreadyMerged.has(line.split(' ')[0]))
    .find((line) => containsAllWords(line.replace(/^\w+\s/, ''), words));
  if (mergeLine) {
    const [sha, ...subject] = mergeLine.split(' ');
    return { isMet: true, reason: `merged into ${target} at ${sha} (${subject.join(' ')})` };
  }
  const merged = (facts.mergedBranchNames() || [])
    .filter((branch) => !IGNORED_BRANCHES.test(branch) && !alreadyMerged.has(branch))
    .find((branch) => containsAllWords(branch, words));
  return merged ? { isMet: true, reason: `branch ${merged} is merged into ${target}` } : null;
}

module.exports = { kind: 'branch-merged', parse, check, nameWords, containsAllWords, IGNORED_BRANCHES };
