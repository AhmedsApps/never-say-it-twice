// @ts-check
// Use cases behind `cli.js config`: list, get, set and reset settings. Writes go
// through the store, so they share its lock and scrubbing. A value is validated
// before it is written; a bad value is refused, never stored.
'use strict';

const { SETTING_DEFINITIONS, validateSettingValue, loadSettings, readConfigFile } = require('../infra/config');

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {Record<string, string|undefined>} environment
 */
function listSettings(hookContext, environment) {
  const { values, sources } = loadSettings(hookContext.projectRoot, environment, () => {});
  return Object.keys(SETTING_DEFINITIONS).map((key) => ({
    key, value: values[key], source: sources[key], meaning: SETTING_DEFINITIONS[key].meaning,
  }));
}

/** @param {string} key */
function requireKnownKey(key) {
  if (!SETTING_DEFINITIONS[key]) throw new Error(`unknown setting "${key}"; known: ${Object.keys(SETTING_DEFINITIONS).join(', ')}`);
}

/**
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string} key
 * @param {string} rawValue
 */
function setSetting(hookContext, key, rawValue) {
  requireKnownKey(key);
  const result = validateSettingValue(key, rawValue);
  if (!result.isValid) throw new Error(result.problem);
  hookContext.store.withConfigLock(() => {
    hookContext.store.writeConfig({ ...readConfigFile(hookContext.projectRoot), [key]: result.value });
  });
  return result.value;
}

/**
 * Removes one override, or every override when no key is given.
 * @param {import('../domain/types').HookContext} hookContext
 * @param {string|undefined} key
 */
function resetSetting(hookContext, key) {
  if (key) requireKnownKey(key);
  hookContext.store.withConfigLock(() => {
    const current = readConfigFile(hookContext.projectRoot);
    if (key) delete current[key];
    hookContext.store.writeConfig(key ? current : {});
  });
}

module.exports = { listSettings, setSetting, resetSetting };
