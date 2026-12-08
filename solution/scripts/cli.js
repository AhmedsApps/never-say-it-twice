#!/usr/bin/env node
// @ts-check
// Command line for people and for Claude (through the project-memory skill and the
// receipts): add, update, expire, forget, unblock, list, show, check and config.
// A facade only: it parses arguments, calls the same services the hooks use and
// prints the result. It must never hold rules of its own.
'use strict';

const path = require('path');
const { createHookContext } = require('./infra/context');
const { createGit } = require('./infra/git');
const manage = require('./services/manage');
const settings = require('./services/settings');
const { checkAllConditionsAtStart } = require('./services/expire');
const { receiptFor } = require('./domain/receipts');
const { describeScope } = require('./domain/render');
const { renderRecord } = require('./domain/render-memory');

const USAGE = `Usage: node cli.js <command> [options]
  add "<text>" [--why ".."] [--kind rule|decision|lesson|fact] [--scope "glob,glob"] [--global] [--until ".."]
  update <id> [--text ".."] [--why ".."] [--kind ..] [--scope "glob,glob"] [--global] [--until ".."]
  expire <id> [--reason ".."]     end a rule whose condition is met
  forget <id>                     retire a wrong record (history stays in memory.json)
  unblock <id>                    keep reminding about a rule but stop blocking it
  list [--all]                    active records (or every record)
  show <id>                       one record in full
  check                           run the expiry and staleness checks now
  config list | get <key> | set <key> <value> | reset [key]
Options: --project <dir> picks the project folder (default: CLAUDE_PROJECT_DIR, else the git root).`;

/** @param {string[]} argv */
function parseArguments(argv) {
  /** @type {string[]} */
  const positional = [];
  /** @type {Record<string, any>} */
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith('--')) { positional.push(argument); continue; }
    const name = argument.slice(2);
    const isFlag = ['global', 'all'].includes(name) || index + 1 >= argv.length;
    options[name] = isFlag ? true : argv[++index];
  }
  return { positional, options };
}

/** @param {Record<string, any>} options */
function resolveProjectRoot(options) {
  if (options.project) return path.resolve(options.project);
  if (process.env.CLAUDE_PROJECT_DIR) return path.resolve(process.env.CLAUDE_PROJECT_DIR);
  return createGit(process.cwd()).run(['rev-parse', '--show-toplevel']) || process.cwd();
}

/** @param {import('./domain/types').MemoryRecord} record */
function summaryLine(record) {
  return `[${record.id}] ${record.status.padEnd(10)} ${record.kind.padEnd(8)} ${record.text} (applies: ${describeScope(record.scope)}; why: ${record.why || 'MISSING'})`;
}

/** @param {import('./domain/types').MemoryRecord[]} records @param {string} recordId */
function findRecordOrFail(records, recordId) {
  const found = records.find((record) => record.id === recordId);
  if (!found) throw new Error(`no record with id ${recordId}; run "list --all" to see the ids`);
  return found;
}

/** @param {any} hookContext @param {string[]} positional @param {Record<string, any>} options */
function runConfig(hookContext, positional, options) {
  const [action = 'list', key, value] = positional;
  if (action === 'list') return settings.listSettings(hookContext, process.env).map((item) => `${item.key} = ${item.value}  (${item.source}) ${item.meaning}`).join('\n');
  if (action === 'get') return String(settings.listSettings(hookContext, process.env).find((item) => item.key === key)?.value ?? `unknown setting "${key}"`);
  if (action === 'set') return `${key} = ${settings.setSetting(hookContext, key, value)} (saved to .claude/nsit/config.json)`;
  if (action === 'reset') { settings.resetSetting(hookContext, key); return key ? `${key} reset to its default` : 'all settings reset to their defaults'; }
  throw new Error(`unknown config action "${action}"\n${USAGE}`);
}

/** @param {any} hookContext @param {string} command @param {string[]} positional @param {Record<string, any>} options */
function runCommand(hookContext, command, positional, options) {
  const [first] = positional;
  const records = () => hookContext.store.loadRecords();
  switch (command) {
    case 'add': return receiptFor(manage.addRecord(hookContext, { ...options, text: positional.join(' ') }), hookContext.cliCommand);
    case 'update': return `updated\n${renderRecord(manage.updateRecord(hookContext, first, options))}`;
    case 'expire': return `ended\n${renderRecord(manage.setStatus(hookContext, first, 'expired', options.reason || 'ended by the user via the CLI'))}`;
    case 'forget': return `forgotten\n${renderRecord(manage.setStatus(hookContext, first, 'retired', 'forgotten by the user via the CLI'))}`;
    case 'unblock': return `now only reminded, never blocked\n${renderRecord(manage.unblockRecord(hookContext, first))}`;
    case 'list': return records().filter((record) => options.all || record.status === 'active').map(summaryLine).join('\n') || 'no records yet';
    case 'show': return renderRecord(findRecordOrFail(records(), first));
    case 'check': return (checkAllConditionsAtStart(hookContext)?.contexts || ['nothing ended or went stale']).join('\n');
    case 'config': return runConfig(hookContext, positional, options);
    default: return USAGE;
  }
}

function main() {
  const [command = 'help', ...rest] = process.argv.slice(2);
  const { positional, options } = parseArguments(rest);
  try {
    const hookContext = createHookContext({ eventName: 'cli', input: {}, environment: process.env, projectRoot: resolveProjectRoot(options) });
    process.stdout.write(`${runCommand(hookContext, command, positional, options)}\n`);
  } catch (error) {
    process.stderr.write(`nsit: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

main();
