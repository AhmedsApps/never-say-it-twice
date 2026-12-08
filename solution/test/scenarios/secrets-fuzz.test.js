// @ts-check
// Secret safety across every way text gets in: each scenario prompt with fake keys
// appended, Claude's proposals, failed command output and the CLI. Afterwards every
// file the plugin wrote is searched with the same pattern the repo's ./check uses,
// and nothing may match. Fake keys are assembled at runtime so this file itself
// never trips ./check.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { makeTemporaryProject, removeProject, runHook, runCli, readRecords, prompt, bashCall } = require('../helpers');

const FAKE_SECRETS = [
  ['sk-', 'ant-', 'api03-', 'Zq9'.repeat(12)].join(''),
  ['AK', 'IA', 'IOSFODNN7EXAMPLE'].join(''),
  ['gh', 'p_', 'R4nd0mT0k3n'.repeat(4)].join(''),
  ['github', '_pat_', '11ABCDEFG'.repeat(4)].join(''),
  ['npm', '_', 'n9P8m7T6k5'.repeat(4)].join(''),
  ['xo', 'xb-', '1234567890-abcdefghij'].join(''),
  ['Bear', 'er ', 'eyAbCdEfGhIjKlMnOpQrStUv'].join(''),
  ['https://', 'deploy', ':hunter2', '@git.example.com/app.git'].join(''),
  ['-----BEGIN ', 'OPENSSH PRIVATE', ' KEY-----', '\nb3BlbnNzaC1rZXk\n', '-----END OPENSSH PRIVATE KEY-----'].join(''),
  ['pass', 'word=', 'Tr0ub4dor&3'].join(''),
];

const SCENARIO_PROMPTS = [
  'we use pnpm, not npm, because the lockfile is pnpm-lock.yaml',
  "let's go with zod for validation from now on",
  "don't touch src/legacy until the redesign is merged",
  'in the api folder always validate input with zod',
  'always run lint before committing',
  'never edit src/generated/** because it is rebuilt',
  "I told you, don't run `npm` in this repo",
  'no, tests need DOCKER=1 set',
  'actually, from now on we use pnpm for scripts instead',
  'never deploy until tomorrow',
];

// The same pattern ./check uses on every file of the repo.
const CHECK_PATTERN = new RegExp([
  'sk-(ant-)?[A-Za-z0-9_-]{20,}', '(ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{30,}', 'github_pat_[A-Za-z0-9_]{30,}',
  'npm_[A-Za-z0-9]{30,}', 'AKIA[0-9A-Z]{16}', 'xox[abprs]-[A-Za-z0-9-]{10,}', '-----BEGIN [A-Z ]*PRIVATE KEY-----',
  '[a-z][a-z0-9+.-]*://[^/\\s:@]+:[^/\\s@]+@', '[Bb]earer [A-Za-z0-9._~+/-]{20,}',
].join('|'));

/** @param {string} directory @returns {string[]} */
function listFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(entryPath) : [entryPath];
  });
}

/** @param {string} project */
function feedEverythingWithSecrets(project) {
  SCENARIO_PROMPTS.forEach((text, index) => {
    const secret = FAKE_SECRETS[index % FAKE_SECRETS.length];
    runHook(project, 'UserPromptSubmit', prompt(`${text} (key ${secret})`));
  });
  for (const secret of FAKE_SECRETS) {
    runHook(project, 'Stop', { last_assistant_message: `I suggest we store ${secret} in the config because it is handy.` });
    runHook(project, 'UserPromptSubmit', prompt('yes do it'));
    runHook(project, 'PreToolUse', bashCall(`curl -H "${secret}" localhost`));
    runHook(project, 'PostToolUseFailure', { ...bashCall('npm test'), error: `Exit code 1\nError: auth failed ${secret}` });
    runHook(project, 'PostToolUse', { ...bashCall('pnpm test'), tool_response: { stdout: secret } });
  }
  runCli(project, ['add', `Always sign requests ${FAKE_SECRETS[0]}`, '--why', `the gateway wants ${FAKE_SECRETS[2]}`]);
}

test('no file the plugin writes ever holds a secret, whatever path it came in by', () => {
  const project = makeTemporaryProject({ 'src/legacy/Cart.tsx': '', 'src/api/index.ts': '', 'src/generated/a.ts': '' });
  try {
    feedEverythingWithSecrets(project);
    assert.ok(readRecords(project).length >= 5, 'the scenarios should still have been captured');
    const written = [...listFiles(path.join(project, '.claude', 'nsit')), path.join(project, 'CLAUDE.md')].filter((file) => fs.existsSync(file));
    const leaks = written.filter((file) => {
      const text = fs.readFileSync(file, 'utf8');
      return CHECK_PATTERN.test(text) || FAKE_SECRETS.some((secret) => text.includes(secret.split('\n')[0]));
    });
    assert.deepStrictEqual(leaks.map((file) => path.relative(project, file)), []);
  } finally {
    removeProject(project);
  }
});
