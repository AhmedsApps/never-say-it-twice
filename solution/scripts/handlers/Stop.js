// @ts-check
// The Stop hook: keep the proposals in Claude's last reply so a "yes, do it" in the
// next prompt can save them. It never blocks Claude from stopping.
'use strict';

const { rememberProposals } = require('../services/proposals');

const steps = [
  rememberProposals,
];

module.exports = { steps };
