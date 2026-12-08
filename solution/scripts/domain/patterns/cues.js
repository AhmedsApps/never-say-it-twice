// @ts-check
// The wording cues that turn chat into memory: directives, reasons, confirmations,
// corrections and so on. Data only, each with a matching and a non-matching example
// that the tests iterate. These regexes are the part most likely to need tuning, so
// they live here and nowhere else. Never put logic in this file.
'use strict';

/** @typedef {{name: string, re: RegExp, example: string, counterExample: string}} Cue */

/** @type {Record<string, Cue>} */
const CUES = {
  directive: {
    name: 'directive',
    re: /\b(always|never|don'?t|do not|must|make sure|remember|from now on|going forward|we (use|prefer|agreed|decided)|let'?s (use|go with|keep|stick with)|prefer|avoid|instead of|stop using|no more|leave .+ alone|switch(ed)? to)\b/i,
    example: 'we use pnpm, not npm',
    counterExample: 'can you look at the cart page',
  },
  durable: {
    name: 'durable',
    re: /\b(always|never|from now on|going forward|remember|we use|we agreed|decided|convention|rule|until|whenever|every time|in this (project|repo|folder)|instead( of)?|because|leave .+ alone|don'?t (touch|edit|modify|change|run|use)|do not (touch|edit|modify|change|run|use))\b/i,
    example: 'from now on run the linter first',
    counterExample: 'please use the other variable here',
  },
  temporary: {
    name: 'temporary',
    re: /\b(just this time|for now)\b/i,
    example: 'skip the tests for now',
    counterExample: 'skip nothing',
  },
  why: {
    name: 'why',
    re: /[,;]?\s*\b(because|since|so that|otherwise|the reason is|due to)\b\s*(.+)$/i,
    example: 'we use pnpm because of workspaces',
    counterExample: 'we use pnpm',
  },
  whyFollowUp: {
    name: 'whyFollowUp',
    re: /^(?:it'?s|that'?s) because\s+(.+)$/i,
    example: "It's because the lockfile is pnpm",
    counterExample: 'Because I said so',
  },
  decisionWords: {
    name: 'decisionWords',
    re: /\b(agreed|decided|let'?s|go with)\b/i,
    example: "let's go with zod",
    counterExample: 'never use eval',
  },
  proposal: {
    name: 'proposal',
    re: /\b(I recommend|I suggest|let'?s|we should|I'?ll (use|go with))\b/i,
    example: 'I suggest Postgres because it handles JSON well',
    counterExample: 'Postgres is installed',
  },
  confirmation: {
    name: 'confirmation',
    re: /^\s*(yes|yep|yeah|ok(ay)?|sounds good|agreed|go (with|for) it|do it|let'?s do)\b/i,
    example: 'yes do it',
    counterExample: 'no, use MySQL',
  },
  correction: {
    name: 'correction',
    re: /^\s*(no|nope|wrong|that'?s (wrong|not right)|actually|it doesn'?t work)\b|\byou (need|have) to\b|\bthe right way is\b/i,
    example: 'no, tests need DOCKER=1 set',
    counterExample: 'nice work',
  },
  restatement: {
    name: 'restatement',
    re: /\b(I (already )?told you|again|as I said|I said|how many times)\b/i,
    example: "I told you, don't run npm",
    counterExample: 'run npm install',
  },
  replacement: {
    name: 'replacement',
    re: /\b(instead|no longer|not anymore|switch(ed)? to|changed|from now on|now we|actually)\b/i,
    example: 'actually, switch to pnpm instead',
    counterExample: 'use pnpm',
  },
  completion: {
    name: 'completion',
    re: /\b(is|was|has been|got|now|finally|are|have been)\s+(merged|landed|shipped|done|finished|removed|over|released|deleted|gone)\b/i,
    example: 'the redesign is merged now',
    counterExample: 'merge the redesign',
  },
  sensitiveFile: {
    name: 'sensitiveFile',
    re: /(^|[\s"'`/\\])(\.env[\w.-]*|[\w.-]*\.pem|id_rsa[\w.]*|credentials[\w.-]*)(?=$|[\s"'`])/i,
    example: 'cat .env.local',
    counterExample: 'read the environment docs',
  },
  question: {
    name: 'question',
    re: /\?\s*$/,
    example: 'should we use pnpm?',
    counterExample: 'we use pnpm.',
  },
};

module.exports = { CUES };
