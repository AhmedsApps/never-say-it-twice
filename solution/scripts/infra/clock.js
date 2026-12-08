// @ts-check
// The only place the plugin asks what time it is. NSIT_NOW (an ISO date or epoch
// milliseconds) freezes the clock, which is how tests check "until tomorrow" rules.
// Nothing else in the plugin may call Date.now() or new Date() without arguments.
'use strict';

/**
 * @param {Record<string, string|undefined>} environment
 * @returns {{now: () => Date}}
 */
function createClock(environment) {
  const frozen = environment.NSIT_NOW;
  if (frozen) {
    const asNumber = Number(frozen);
    const fixed = Number.isFinite(asNumber) ? new Date(asNumber) : new Date(frozen);
    if (!Number.isNaN(fixed.getTime())) return { now: () => new Date(fixed.getTime()) };
  }
  return { now: () => new Date() };
}

module.exports = { createClock };
