// @ts-check
// Condition "until tomorrow", "until Friday", "until end of week", "until 2026-12-15".
// The phrase is turned into an absolute time when the rule is captured, in the
// user's local time, and stored as UTC. Pure: "now" is passed in, never read.
'use strict';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** @param {Date} day @param {number} offsetDays */
function startOfDay(day, offsetDays) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offsetDays);
}

/** @param {string} phrase @param {Date} now @returns {Date|null} */
function resolveRelative(phrase, now) {
  if (/^today\b/.test(phrase) || /^end of (the )?day\b/.test(phrase)) return startOfDay(now, 1);
  if (/^tomorrow\b/.test(phrase)) return startOfDay(now, 1);
  if (/^next week\b/.test(phrase)) return startOfDay(now, ((8 - now.getDay()) % 7) || 7);
  if (/^end of (the )?week\b/.test(phrase)) return startOfDay(now, ((8 - now.getDay()) % 7) || 7);
  if (/^end of (the )?month\b/.test(phrase)) return new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const weekday = WEEKDAYS.findIndex((name) => phrase.startsWith(name));
  if (weekday >= 0) return startOfDay(now, ((weekday - now.getDay() + 7) % 7) || 7);
  return null;
}

/** @param {string} phrase @param {Date} now @returns {Date|null} */
function resolveCalendar(phrase, now) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(phrase);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const monthFirst = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})\b/.exec(phrase);
  const dayFirst = /^(\d{1,2})\s+([a-z]{3})[a-z]*\b/.exec(phrase);
  const monthName = monthFirst ? monthFirst[1] : dayFirst ? dayFirst[2] : null;
  const dayNumber = monthFirst ? Number(monthFirst[2]) : dayFirst ? Number(dayFirst[1]) : 0;
  const month = monthName ? MONTHS.indexOf(monthName) : -1;
  if (month < 0) return null;
  const thisYear = new Date(now.getFullYear(), month, dayNumber);
  return thisYear.getTime() > now.getTime() ? thisYear : new Date(now.getFullYear() + 1, month, dayNumber);
}

/**
 * @param {string} clause  The words after "until", e.g. "tomorrow".
 * @param {Date} now
 */
function parse(clause, now) {
  const phrase = clause.toLowerCase().trim();
  const endsAt = resolveRelative(phrase, now) || resolveCalendar(phrase, now);
  return endsAt ? { kind: 'date', arg: null, text: `until ${clause}`, at: endsAt.toISOString() } : null;
}

/**
 * @param {import('../types').RecordExpiry} expires
 * @param {any} facts
 */
function check(expires, facts) {
  const endsAtMs = Date.parse(String(expires.at));
  if (Number.isNaN(endsAtMs) || facts.nowMs < endsAtMs) return null;
  return { isMet: true, reason: `the date passed (${expires.text}, ${String(expires.at).slice(0, 16).replace('T', ' ')} UTC)` };
}

module.exports = { kind: 'date', parse, check };
