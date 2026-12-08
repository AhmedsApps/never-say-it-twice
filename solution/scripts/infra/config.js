// @ts-check
// The settings layer: defaults, then .claude/nsit/config.json, then NSIT_<KEY>
// environment variables. With no file and no variables the plugin behaves exactly as
// designed, which is what a fresh checkout gets. A bad value falls back to its default
// and never stops a hook. Secret scrubbing and "always exit 0" are not settings.
'use strict';

const path = require('path');
const { readTextIfPresent } = require('./fsx');

/** @typedef {{defaultValue: any, type: 'number'|'boolean'|'choice', minimum?: number, maximum?: number, choices?: string[], meaning: string}} SettingDefinition */

/** @type {Record<string, SettingDefinition>} */
const SETTING_DEFINITIONS = {
  enforce: { defaultValue: 'block', type: 'choice', choices: ['block', 'warn', 'off'], meaning: 'block denies repeat breaks, warn only reminds, off turns enforcement off' },
  strikesToBlock: { defaultValue: 2, type: 'number', minimum: 1, maximum: 5, meaning: 'breaks allowed before a rule is enforced' },
  captureMax: { defaultValue: 3, type: 'number', minimum: 1, maximum: 10, meaning: 'records captured from one prompt at most' },
  injectChars: { defaultValue: 1200, type: 'number', minimum: 300, maximum: 4000, meaning: 'characters per injected reminder' },
  injectRules: { defaultValue: 5, type: 'number', minimum: 1, maximum: 10, meaning: 'rules per injected reminder' },
  sessionStartChars: { defaultValue: 2500, type: 'number', minimum: 500, maximum: 6000, meaning: 'characters in the session start briefing' },
  claudeMdLines: { defaultValue: 15, type: 'number', minimum: 0, maximum: 40, meaning: 'rule lines in the CLAUDE.md block' },
  writeClaudeMd: { defaultValue: true, type: 'boolean', meaning: 'when false, CLAUDE.md is never touched' },
  maxActive: { defaultValue: 150, type: 'number', minimum: 20, maximum: 500, meaning: 'active records kept before old facts retire' },
  lessonsAtStart: { defaultValue: 8, type: 'number', minimum: 0, maximum: 20, meaning: 'lessons listed at session start' },
};

/**
 * Checks one raw value (from JSON or from the environment) against its definition.
 * @param {string} key
 * @param {unknown} rawValue
 * @returns {{isValid: true, value: any} | {isValid: false, problem: string}}
 */
function validateSettingValue(key, rawValue) {
  const definition = SETTING_DEFINITIONS[key];
  if (!definition) return { isValid: false, problem: `unknown setting "${key}"` };
  if (definition.type === 'boolean') {
    if (typeof rawValue === 'boolean') return { isValid: true, value: rawValue };
    if (/^(true|1|yes)$/i.test(String(rawValue))) return { isValid: true, value: true };
    if (/^(false|0|no)$/i.test(String(rawValue))) return { isValid: true, value: false };
    return { isValid: false, problem: `${key} must be true or false` };
  }
  if (definition.type === 'choice') {
    const choice = String(rawValue).toLowerCase();
    const choices = definition.choices || [];
    return choices.includes(choice) ? { isValid: true, value: choice } : { isValid: false, problem: `${key} must be one of ${choices.join(', ')}` };
  }
  const number = Number(rawValue);
  const isInRange = Number.isInteger(number) && number >= (definition.minimum ?? -Infinity) && number <= (definition.maximum ?? Infinity);
  return isInRange ? { isValid: true, value: number } : { isValid: false, problem: `${key} must be a whole number from ${definition.minimum} to ${definition.maximum}` };
}

/** @param {string} projectRoot */
function configFilePath(projectRoot) {
  return path.join(projectRoot, '.claude', 'nsit', 'config.json');
}

/**
 * @param {string} projectRoot
 * @returns {Record<string, unknown>}
 */
function readConfigFile(projectRoot) {
  const text = readTextIfPresent(configFilePath(projectRoot));
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Effective settings plus where each one came from, for `config list`.
 * @param {string} projectRoot
 * @param {Record<string, string|undefined>} environment
 * @param {(problem: string) => void} reportProblem
 */
function loadSettings(projectRoot, environment, reportProblem) {
  /** @type {Record<string, any>} */
  const values = {};
  /** @type {Record<string, 'default'|'file'|'env'>} */
  const sources = {};
  for (const [key, definition] of Object.entries(SETTING_DEFINITIONS)) {
    values[key] = definition.defaultValue;
    sources[key] = 'default';
  }
  const fileValues = readConfigFile(projectRoot);
  for (const [key, rawValue] of Object.entries(fileValues)) applyOverride(key, rawValue, 'file');
  for (const key of Object.keys(SETTING_DEFINITIONS)) {
    // Both NSIT_STRIKESTOBLOCK and NSIT_STRIKES_TO_BLOCK work; people type either.
    const snakeName = key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase();
    const environmentValue = environment[`NSIT_${key.toUpperCase()}`] ?? environment[`NSIT_${snakeName}`];
    if (environmentValue !== undefined && environmentValue !== '') applyOverride(key, environmentValue, 'env');
  }
  return { values, sources };

  /** @param {string} key @param {unknown} rawValue @param {'file'|'env'} origin */
  function applyOverride(key, rawValue, origin) {
    const result = validateSettingValue(key, rawValue);
    if (!result.isValid) {
      reportProblem(`config ${origin}: ${result.problem}; using the default`);
      return;
    }
    values[key] = result.value;
    sources[key] = origin;
  }
}

module.exports = { SETTING_DEFINITIONS, validateSettingValue, loadSettings, readConfigFile, configFilePath };
