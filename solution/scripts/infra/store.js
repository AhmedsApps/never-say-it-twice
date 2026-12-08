// @ts-check
// The repository for everything the plugin keeps: memory.json, the rendered views,
// the CLAUDE.md block, session state and config. It is the single choke point for
// secrets: every byte written by the plugin passes through scrub here first.
// It must never write a file that still matches a secret pattern.
'use strict';

const path = require('path');
const { scrubDeep, scrubText, deepContainsSecret, containsSecret } = require('../domain/scrub');
const { migrateStoredMemory, SCHEMA_VERSION } = require('../domain/record');
const { readTextIfPresent, writeTextAtomically } = require('./fsx');
const { withLock } = require('./lock');

const IGNORED_FILES = 'state/\n*.lock\n*.tmp\n';

/**
 * @param {string} projectRoot
 * @param {{error: (where: string, error: unknown) => void, debug: (message: string) => void}} log
 * @param {() => string} nowIso
 */
function createStore(projectRoot, log, nowIso) {
  const nsitDirectory = path.join(projectRoot, '.claude', 'nsit');
  const memoryPath = path.join(nsitDirectory, 'memory.json');
  const lockPath = path.join(nsitDirectory, 'memory.json.lock');
  /** @type {import('../domain/types').MemoryRecord[]|null} */
  let cachedRecords = null;

  function readRecordsFromDisk() {
    const text = readTextIfPresent(memoryPath);
    if (!text) return [];
    try {
      return migrateStoredMemory(JSON.parse(text), nowIso());
    } catch (error) {
      log.error('store.load', error);
      return [];
    }
  }

  /** Records as they are on disk, read once per process. */
  function loadRecords() {
    if (!cachedRecords) cachedRecords = readRecordsFromDisk();
    return cachedRecords;
  }

  /**
   * Scrubs each record and drops any that still look secret after scrubbing.
   * @param {import('../domain/types').MemoryRecord[]} records
   */
  function cleanRecords(records) {
    const kept = [];
    for (const record of records) {
      const scrubbed = scrubDeep(record);
      if (deepContainsSecret(scrubbed)) log.error('store.save', `dropped: secret in record ${record.id}`);
      else kept.push(scrubbed);
    }
    return kept;
  }

  /**
   * Takes the lock, re-reads the file, applies a pure change and saves the result.
   * @param {(records: import('../domain/types').MemoryRecord[]) => import('../domain/types').MemoryRecord[]} change
   */
  function updateRecords(change) {
    return withLock(lockPath, () => {
      const next = cleanRecords(change(readRecordsFromDisk()));
      writeScrubbedText(memoryPath, JSON.stringify({ v: SCHEMA_VERSION, records: next }, null, 2) + '\n');
      cachedRecords = next;
      return next;
    });
  }

  /**
   * The one way to put text on disk. Lines that still look secret after scrubbing are
   * left out entirely rather than written.
   * @param {string} filePath
   * @param {string} text
   */
  function writeScrubbedText(filePath, text) {
    ensureIgnoreFile();
    const safeText = scrubText(text).split('\n').filter((line) => !containsSecret(line)).join('\n');
    writeTextAtomically(filePath, safeText);
  }

  function ensureIgnoreFile() {
    const ignorePath = path.join(nsitDirectory, '.gitignore');
    if (readTextIfPresent(ignorePath) === null) writeTextAtomically(ignorePath, IGNORED_FILES);
  }

  /** @param {string} sessionId */
  function sessionStatePath(sessionId) {
    return path.join(nsitDirectory, 'state', `${sessionId.replace(/[^\w-]/g, '_')}.json`);
  }

  return {
    nsitDirectory,
    stateDirectory: path.join(nsitDirectory, 'state'),
    memoryMarkdownPath: path.join(nsitDirectory, 'MEMORY.md'),
    claudeMdPath: path.join(projectRoot, 'CLAUDE.md'),
    configPath: path.join(nsitDirectory, 'config.json'),
    loadRecords,
    updateRecords,
    writeScrubbedText,
    /** @param {string} filePath */
    readText: (filePath) => readTextIfPresent(filePath),
    /** @param {string} sessionId */
    readSessionState(sessionId) {
      const text = readTextIfPresent(sessionStatePath(sessionId));
      try {
        return text ? JSON.parse(text) : null;
      } catch {
        return null;
      }
    },
    /** @param {string} sessionId @param {object} state */
    writeSessionState(sessionId, state) {
      writeScrubbedText(sessionStatePath(sessionId), JSON.stringify(state, null, 2) + '\n');
    },
    /** @param {Record<string, unknown>} values */
    writeConfig(values) {
      writeScrubbedText(path.join(nsitDirectory, 'config.json'), JSON.stringify(values, null, 2) + '\n');
    },
    withConfigLock: (/** @type {() => any} */ work) => withLock(path.join(nsitDirectory, 'config.json.lock'), work),
  };
}

module.exports = { createStore };
