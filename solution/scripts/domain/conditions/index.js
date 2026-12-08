// @ts-check
// Registry of condition kinds, tried in this order when a rule is captured. Each kind
// is one file exporting { kind, parse(clause, now), check(expires, facts) }. Adding a
// kind is a new file plus one line here; cutting one is deleting both.
'use strict';

const CONDITION_KINDS = [
  require('./pr-merged'),
  require('./branch-merged'),
  require('./path-removed'),
  require('./path-exists'),
  require('./version'),
  require('./date'),
];

// Kinds whose check needs git, re-run after a git merge, pull or checkout.
const GIT_KINDS = new Set(['branch-merged', 'pr-merged']);

module.exports = { CONDITION_KINDS, GIT_KINDS };
