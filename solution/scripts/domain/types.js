// @ts-check
// Shared JSDoc types for the whole plugin. Nothing runs here; the file exists so
// editors can check shapes and so a reader finds the record schema in one place.
// It must never grow runtime code: other modules only require it for the types.
'use strict';

/**
 * @typedef {'decision'|'rule'|'lesson'|'fact'} RecordKind
 * @typedef {'active'|'expired'|'stale'|'superseded'|'retired'} RecordStatus
 *
 * @typedef {Object} RecordSource
 * @property {string} who            Always "user" today; kept for assistant-made records later.
 * @property {string|null} name      git user.name at capture time, if known.
 * @property {string} via            chat | tool-failure | chat-correction | assistant-proposal-confirmed | cli
 * @property {string} quote          The scrubbed sentence the record came from, at most 300 chars.
 * @property {string|null} session
 * @property {string} at             UTC ISO time.
 * @property {string|null} commit    Short HEAD sha at capture time.
 *
 * @typedef {Object} RecordScope
 * @property {boolean} global
 * @property {string[]} paths        Project-relative globs with forward slashes.
 * @property {string[]} tags         Task tags from patterns/tags.js.
 *
 * @typedef {Object} RecordExpiry
 * @property {string} kind           none | branch-merged | pr-merged | date | path-removed | path-exists | version | manual
 * @property {string|null} arg
 * @property {string|null} text      The phrase the user said, shown back to them.
 * @property {string|null} [at]      Absolute UTC time for date conditions.
 * @property {string[]} [alreadyMerged]  Branches and merge shas that matched at capture time.
 *
 * @typedef {Object} RecordEnforce
 * @property {'Edit'|'Bash'} tool
 * @property {string|null} glob
 * @property {string|null} cmd       Regex source tested against each segment of a Bash command.
 * @property {string|null} alt       What to do instead, shown in the deny message.
 * @property {'block'|'warn'|'off'} mode
 *
 * @typedef {Object} MemoryRecord
 * @property {string} id
 * @property {RecordKind} kind
 * @property {string} text
 * @property {string|null} why
 * @property {RecordSource} source
 * @property {RecordScope} scope
 * @property {RecordExpiry} expires
 * @property {string[]} anchors
 * @property {RecordEnforce|null} enforce
 * @property {RecordStatus} status
 * @property {string|null} statusReason
 * @property {number} strikes
 * @property {{at: string, session: string|null, action: string}[]} violations
 * @property {number} restated
 * @property {{at: string, what: string}[]} evidence
 * @property {string[]} supersedes
 * @property {string|null} supersededBy
 * @property {{count: number, last: string|null}} surfaced
 */

/**
 * What a hook step hands back. Steps return a partial output or nothing, and the
 * handler merges them: contexts are joined under the budget, one deny wins.
 * @typedef {Object} StepOutput
 * @property {string[]} [contexts]
 * @property {string|null} [denyReason]
 */

/**
 * Outcome of checking one tool call against the enforceable rules.
 * @typedef {Object} EnforceDecision
 * @property {'allow'|'remind'|'deny'} verdict
 * @property {MemoryRecord|null} record
 */

/**
 * Per-session scratch state, stored in .claude/nsit/state/<session>.json.
 * @typedef {Object} SessionState
 * @property {Record<string, number>} shown          Record id -> tool call count when last shown.
 * @property {number} toolCalls
 * @property {string[]} touchedFiles
 * @property {{command: string, normalized: string, errorLine: string, atCall: number}[]} failures
 * @property {{text: string, why: string|null}[]} proposals
 * @property {string[]} pendingContext                 Used only by the PostToolUse fallback.
 * @property {string|null} lastFailureLine
 */

/**
 * Everything a hook step may use. Built once per process in infra/context.js.
 * Domain code never sees this object; services pass it plain values instead.
 * @typedef {Object} HookContext
 * @property {string} eventName
 * @property {any} input
 * @property {string} projectRoot
 * @property {string} cliCommand       Ready-to-paste `node "<abs>/cli.js"` prefix for receipts.
 * @property {Record<string, any>} settings
 * @property {any} store
 * @property {any} git
 * @property {any} files
 * @property {{now: () => Date}} clock
 * @property {{error: (where: string, err: unknown) => void, debug: (message: string) => void}} log
 * @property {SessionState} session
 * @property {string|null} sessionId
 * @property {Set<string>} capturedRecordIds  Records saved by this very hook call.
 */

module.exports = {};
