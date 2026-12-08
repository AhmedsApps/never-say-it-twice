// @ts-check
// The repository for everything the plugin keeps: memory.json, the rendered views,
// the CLAUDE.md block, session state and config. It is the single choke point for
// secrets: every byte written by the plugin passes through scrub here first.
// It must never write a file that still matches a secret pattern.
'use strict';

const path = require('path');
const { scrubDeep, scrubText, deepContainsSecret, containsSecret } = require('../domain/scrub');
const { migrateStoredMemory, SCHEMA_VERSION } = require('../domain/record');
const { readTextIfPresent, readJsonIfPresent, writeTextAtomically } = require('./fsx');
const { withLock } = require('./lock');

const IGNORED_FILES = 'state/\n*.lock\n*.tmp\n';

/**
 * The one way to put text on disk. Lines that still look secret after scrubbing are
 * left out entirely rather than written.
 * @param {string} nsitDirectory
 * @param {string} filePath
 * @param {string} text
 */
function writeScrubbedText(nsitDirectory, filePath, text) {
  const ignorePath = path.join(nsitDirectory, '.gitignore');
  if (readTextIfPresent(ignorePath) === null) writeTextAtomically(ignorePath, IGNORED_FILES);
  const safeText = scrubText(text).split('\n').filter((line) => !containsSecret(line)).join('\n');
  writeTextAtomically(filePath, safeText);
}

/**
 * Scrubs each record and drops any that still look secret after scrubbing.
 * @param {import('../domain/types').MemoryRecord[]} records
 * @param {(message: string) => void} reportDropped
 */
function cleanRecords(records, reportDropped) {
  const kept = [];
  for (const record of records) {
    const scrubbed = scrubDeep(record);
    if (deepContainsSecret(scrubbed)) reportDropped(`dropped: secret in record ${record.id}`);
    else kept.push(scrubbed);
  }
  return kept;
}

/**
 * @param {string} memoryPath
 * @param {string} nowIso
 * @param {{error: (where: string, error: unknown) => void}} log
 */
function readRecordsFromDisk(memoryPath, nowIso, log) {
  const text = readTextIfPresent(memoryPath);
  if (!text) return [];
  try {
    return migrateStoredMemory(JSON.parse(text), nowIso);
  } catch (error) {
    log.error('store.load', error);
    return [];
  }
}

/**
 * Re-reads memory.json, applies the change, scrubs and writes. Called under the lock.
 * @param {string} memoryPath
 * @param {(records: import('../domain/types').MemoryRecord[]) => import('../domain/types').MemoryRecord[]} change
 * @param {{nowIso: string, log: {error: (where: string, error: unknown) => void}, writeJson: (filePath: string, value: unknown) => void}} tools
 */
function saveChange(memoryPath, change, tools) {
  const current = readRecordsFromDisk(memoryPath, tools.nowIso, tools.log);
  const next = cleanRecords(change(current), (message) => tools.log.error('store.save', message));
  tools.writeJson(memoryPath, { v: SCHEMA_VERSION, records: next });
  return next;
}

/** @param {string} stateDirectory @param {string} sessionId */
function sessionStatePath(stateDirectory, sessionId) {
  return path.join(stateDirectory, `${sessionId.replace(/[^\w-]/g, '_')}.json`);
}

/**
 * @param {string} projectRoot
 * @param {{error: (where: string, error: unknown) => void, debug: (message: string) => void}} log
 * @param {() => string} nowIso
 */
function createStore(projectRoot, log, nowIso) {
  const nsitDirectory = path.join(projectRoot, '.claude', 'nsit');
  const memoryPath = path.join(nsitDirectory, 'memory.json');
  const stateDirectory = path.join(nsitDirectory, 'state');
  const write = (/** @type {string} */ filePath, /** @type {string} */ text) => writeScrubbedText(nsitDirectory, filePath, text);
  const writeJson = (/** @type {string} */ filePath, /** @type {unknown} */ value) => write(filePath, `${JSON.stringify(value, null, 2)}\n`);
  /** @type {import('../domain/types').MemoryRecord[]|null} */
  let cachedRecords = null;

  /** Takes the lock, re-reads the file, applies a pure change and saves the result. */
  function updateRecords(/** @type {(records: import('../domain/types').MemoryRecord[]) => import('../domain/types').MemoryRecord[]} */ change) {
    cachedRecords = withLock(`${memoryPath}.lock`, () => saveChange(memoryPath, change, { nowIso: nowIso(), log, writeJson }));
    return cachedRecords;
  }

  return {
    stateDirectory,
    memoryMarkdownPath: path.join(nsitDirectory, 'MEMORY.md'),
    claudeMdPath: path.join(projectRoot, 'CLAUDE.md'),
    loadRecords: () => cachedRecords || (cachedRecords = readRecordsFromDisk(memoryPath, nowIso(), log)),
    updateRecords,
    writeScrubbedText: write,
    readText: (/** @type {string} */ filePath) => readTextIfPresent(filePath),
    readSessionState: (/** @type {string} */ sessionId) => readJsonIfPresent(sessionStatePath(stateDirectory, sessionId)),
    writeSessionState: (/** @type {string} */ sessionId, /** @type {object} */ state) => writeJson(sessionStatePath(stateDirectory, sessionId), state),
    writeConfig: (/** @type {Record<string, unknown>} */ values) => writeJson(path.join(nsitDirectory, 'config.json'), values),
    withConfigLock: (/** @type {() => any} */ work) => withLock(path.join(nsitDirectory, 'config.json.lock'), work),
  };
}

module.exports = { createStore };
