// @ts-check
// Where hook errors go, since a hook must never show a stack trace to the user or
// fail the session. The log is capped at about 50 KB and is scrubbed like everything
// else, because an error message can quote a command that held a token.
'use strict';

const fs = require('fs');
const path = require('path');
const { scrubText } = require('../domain/scrub');

const MAX_LOG_BYTES = 50 * 1024;

/**
 * @param {string} stateDirectory
 * @param {boolean} isDebugEnabled
 * @param {{now: () => Date}} clock
 */
function createErrorLog(stateDirectory, isDebugEnabled, clock) {
  const logPath = path.join(stateDirectory, 'errors.log');

  /** @param {string} line */
  function append(line) {
    try {
      fs.mkdirSync(stateDirectory, { recursive: true });
      trimIfTooLarge();
      fs.appendFileSync(logPath, scrubText(line) + '\n', 'utf8');
    } catch {
      // If we cannot even log, stay silent: the hook must still exit cleanly.
    }
  }

  function trimIfTooLarge() {
    if (!fs.existsSync(logPath) || fs.statSync(logPath).size < MAX_LOG_BYTES) return;
    const text = fs.readFileSync(logPath, 'utf8');
    fs.writeFileSync(logPath, text.slice(Math.floor(text.length / 2)), 'utf8');
  }

  return {
    /** @param {string} where @param {unknown} error */
    error(where, error) {
      const detail = error instanceof Error ? error.stack || error.message : String(error);
      append(`${clock.now().toISOString()} ${where}: ${detail}`);
    },
    /** @param {string} message */
    debug(message) {
      if (isDebugEnabled) append(`${clock.now().toISOString()} debug: ${message}`);
    },
  };
}

module.exports = { createErrorLog };
