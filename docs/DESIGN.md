# never-say-it-twice: design

Status: design only, nothing built yet. Scope is about one day of solo work.
Hook facts below were checked against code.claude.com/docs/en/hooks and /plugins-reference on 2026-12-08.

## 1. Architecture

Everything runs as Node.js hook scripts with no npm dependencies. The plugin makes no network calls and no model calls of its own.
Refinement uses the session's own model. A hook leaves a draft record, and the main Claude fixes it through a small CLI.
This needs no API key on the judges' account and has nothing that can time out.

```
 user prompt ──► UserPromptSubmit ──► capture (regex) ──► store ──► inject matching scoped rules
                                         │                 │
 tool call  ──► PreToolUse ──────────────┼── enforce: deny if rule struck >= 2
                                         │── moment: additionalContext for path/tag rules
 tool ok    ──► PostToolUse ─────────────┼── lesson pairing (fail -> fix), touched files, git-merge recheck
 tool fail  ──► PostToolUseFailure ──────┘── remember failure in session state
 turn end   ──► Stop ──► stash assistant proposals; re-render views if dirty (never blocks)
 new session ─► SessionStart ──► expiry + staleness checks ──► re-render ──► inject lessons/notices

 store: .claude/nsit/memory.json ──render──► .claude/nsit/MEMORY.md (judge/human view)
                                  └render──► CLAUDE.md <!-- nsit:begin --> block (global rules only)
 CLI:   node <plugin>/scripts/cli.js add|update|expire|forget|unblock|list|check   (used by Claude via skill)
```

The components are listed below. Where this list, the milestone file names in section 8 or the `test/run.js` runner differ from section 11, section 11 is the final code layout (`scripts/lib/*` becomes `domain/`, `services/` and `infra/`).
- `hooks/hooks.json`: 6 events, one entry each. Each entry runs `node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.js" <Event>`.
- `scripts/hook.js`: reads stdin JSON and dispatches by event. Wrapped in try/catch. It **always exits 0**; errors go to `state/errors.log`.
- `scripts/lib/*`: store, scrub, extract, scope, expiry, enforce, lessons, hygiene/render.
- `scripts/cli.js`: lets Claude (or a person) add, refine, expire and unblock records.
- `skills/project-memory/SKILL.md`: "use when the user states a convention, decision, correction or restriction". It shows the CLI calls with `${CLAUDE_PLUGIN_ROOT}` substituted.
- `commands/memory.md`: `/never-say-it-twice:memory` shows what is stored and why. Cut first if short on time.
- `scripts/lib/config.js` and `commands/config.md`: the settings layer (section 10). The config file is optional and the defaults are safe.

## 2. Storage model

Everything lives inside the user's project, so it travels with the repo and the judge model can read it.

| Path | Committed | Purpose |
|---|---|---|
| `.claude/nsit/memory.json` | yes | Canonical store: array of records. Pretty JSON with stable key order for readable diffs. |
| `.claude/nsit/MEMORY.md` | yes | Generated view, grouped by status. Each record shows its text, Why, From, Applies to and Ends when. |
| `CLAUDE.md` block between `<!-- nsit:begin -->` / `<!-- nsit:end -->` | yes | Generated. Holds only *active global* rules and decisions, at most 15 lines. It loads natively every session. |
| `.claude/nsit/config.json` | yes, optional | Settings overrides. Absent means all defaults (section 10). |
| `.claude/nsit/state/<session_id>.json` | no (`.claude/nsit/.gitignore` = `state/`) | Per-session scratch: shown rule ids, touched files, recent failures, pending assistant proposals. |
| `.claude/nsit/state/errors.log` | no | Hook errors, capped at 50 KB. |

Record schema. Fields marked * are always present.
```json
{
  "id": "r7f3a",                         // * short hash of normalised text
  "kind": "decision|rule|lesson|fact",   // *
  "text": "Do not edit src/legacy/** until the redesign branch is merged",   // *
  "why": "redesign rewrites these files; edits cause merge conflicts",       // null => whyMissing nudge
  "source": {                             // * WHERE IT CAME FROM
    "who": "user", "name": "<git config user.name or null>",
    "via": "chat|tool-failure|assistant-proposal-confirmed|cli",
    "quote": "<scrubbed original sentence, <=300 chars>",
    "session": "<session_id>", "at": "2026-12-08T14:02:11Z", "commit": "a1b2c3d"
  },
  "scope": { "global": false, "paths": ["src/legacy/**"], "tags": ["edit"] },   // * WHERE IT APPLIES
  "expires": { "kind": "branch-merged", "arg": "redesign", "text": "until the redesign is merged" }, // kind none if open-ended
  "anchors": ["src/legacy/", "formatPrice"],           // referenced paths/symbols, for staleness checks
  "enforce": { "tool": "Edit", "glob": "src/legacy/**", "cmd": null, "alt": null } , // null if not enforceable
  "status": "active|expired|stale|superseded|retired",  // *
  "statusReason": "branch feature/redesign merged into main at 9f8e7d6",
  "strikes": 0, "violations": [{ "at": "...", "session": "...", "action": "Edit src/legacy/Cart.tsx" }],
  "restated": 0,
  "evidence": [{ "at": "...", "what": "npm test exited 1: Cannot find module 'vitest'" }],
  "supersedes": ["r19c0"], "supersededBy": null,
  "surfaced": { "count": 4, "last": "..." }
}
```
`why`, `source` and `scope` are top-level, named fields. MEMORY.md renders each record as three labelled lines.
```
- [r7f3a] Do not edit src/legacy/** until the redesign branch is merged
  Why: redesign rewrites these files; edits cause merge conflicts
  From: user (chat, 2026-12-08 14:02 UTC, commit a1b2c3d): "leave src/legacy alone until the redesign is merged, ..."
  Applies to: src/legacy/** · Ends when: branch "redesign" is merged (checked via git) · Blocked after 2 breaks
```
A judge reading either file sees why, where from and where it applies without any decoding.

**Secret scrubbing (one choke point).** `store.save()` runs `scrub()` on every string field before writing any file. That covers memory.json, MEMORY.md, the CLAUDE.md block and the state files.
- Patterns, taken from `./check` plus extras:
  - `sk-(ant-)?[\w-]{20,}`
  - `gh[pousr]_\w{30,}`
  - `github_pat_\w{30,}`
  - `npm_\w{30,}`
  - `AKIA[0-9A-Z]{16}`
  - `xox[abprs]-[\w-]{10,}`
  - `-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END`
  - URL credentials `://user:pass@`
  - `Bearer \S{20,}`
  - JWT `eyJ[\w-]+\.[\w-]+\.[\w-]+`
  - `(api[_-]?key|token|secret|passw(or)?d|pwd|auth)\s*[:=]\s*\S+` becomes `$1=[REDACTED]`
  - any token of 32+ chars from `[A-Za-z0-9+/=_-]` with mixed classes (a high-entropy guess; hex git SHAs of 40 chars are allowed by checking `^[0-9a-f]{40}$`).
- Capture-side guards:
  - Never capture from a prompt or command that reads `.env*`, `*.pem`, `id_rsa`, `credentials*`. Drop it whole; do not scrub-and-keep.
  - Never store `tool_response` bodies. Store only the first error line, after scrubbing, at most 200 chars.
- After scrubbing, re-test. If any pattern still matches, drop the record and log `dropped: secret`.

## 3. The six jobs

### Job 1: Remember what was agreed, and why
- **Trigger:**
  - `UserPromptSubmit` (`prompt` field).
  - `Stop` (`last_assistant_message`) plus the next `UserPromptSubmit`, for an agreed proposal.
- **Detection (deterministic):**
  - Split the prompt into sentences. A sentence is a candidate if it matches a directive cue `\b(always|never|don'?t|do not|must|make sure|remember|from now on|going forward|we (use|prefer|agreed|decided)|let'?s (use|go with|keep|stick with)|prefer|avoid|instead of|stop using|no more|leave .+ alone)\b`.
  - It must also pass the durability filter. It needs one of: always, never, from now on, going forward, remember, we use, we agreed, decided, convention, rule, until, whenever, every time, in this (project|repo|folder), instead of, or a `because` clause.
  - Skip questions (sentence ends with `?`).
  - Skip `just this time|for now` unless an `until` is present.
  - Keep at most 3 captures per prompt.
  - Why: the same or next sentence matches `\b(because|since|so that|otherwise|the reason is|due to)\b(.+)`, or the next sentence starts `(It'?s|That'?s) because`.
  - Agreed proposal: `Stop` stashes sentences in `last_assistant_message` that match `\b(I recommend|I suggest|let'?s|we should|I'?ll (use|go with))\b`. If the next prompt starts with `^(yes|yep|ok(ay)?|sounds good|agreed|go (with|for) it|do it|let'?s do)\b`, the plugin promotes the stash. It records `via: assistant-proposal-confirmed`, and the why is the assistant's `because` clause.
- **What is written:**
  - The record, with kind `decision` if the sentence says agreed/decided/let's/go with, otherwise `rule`.
  - Source: who `user` plus git `user.name`, the quote, session, time and HEAD.
  - Scope, expiry and anchors (sections 4 and 5).
- **Re-surfacing:**
  - Global records are written into the CLAUDE.md block, which loads natively next session.
  - Scoped records are surfaced at the matching moment (section 4).
  - The same turn's `additionalContext` carries a receipt, for example: `nsit saved r7f3a "<text>" (applies: src/legacy/**; why: <why or MISSING>). If scope or why is wrong, run: node "<abs cli path>" update r7f3a --why "..." --scope "glob,..."`.
  - If why is missing, the receipt says "ask the user why in one short question, or infer it from the conversation, then update". The main model is the "model call", at no extra cost.
- **Failure modes:**
  - Paraphrased decisions are missed. Mitigation: the skill lets Claude add them via the CLI.
  - Over-capture of task instructions. Mitigation: the durability filter and the 3-per-prompt cap. `nsit forget id` is cheap.
  - The receipt is ignored. The draft record stands anyway.

### Job 2: Know when a rule stops applying
- **Trigger:**
  - `SessionStart`: full check.
  - `UserPromptSubmit`: chat says the condition is met.
  - `PostToolUse` on Bash when the command matches `git (merge|pull|rebase|checkout|switch)|gh pr merge`: re-check git conditions.
  - Injection time: dates.
- **Detection:** see section 5. It is a cheap git or fs call per condition, never a model call.
- **What is written:**
  - `status: expired` (condition met) or `status: stale` (anchor gone).
  - A `statusReason` with evidence, for example a merge sha or a missing path.
  - The CLAUDE.md block and MEMORY.md are re-rendered, so the line disappears from CLAUDE.md and moves to an "Ended" section in MEMORY.md.
- **Re-surfacing:**
  - One line in SessionStart or the current turn, for example: `nsit: rule r7f3a ended: branch feature/redesign merged into main (9f8e7d6). You may edit src/legacy/ again.`
  - A stale record is never injected as an order. Instead: `nsit: r2c1 references src/utils/date.ts which no longer exists (now at src/lib/date.ts?). Confirm with the user, then run update or forget.`
- **Failure modes:**
  - No git, or a branch name that differs from the phrase. Fuzzy token match plus the chat-statement path cover this.
  - False expiry from a loose chat match. This needs the subject tokens and a completion verb in the same sentence, and the notice says why it ended, so the user can correct it.

### Job 3: Apply a rule only where it belongs
- **Trigger:**
  - `PreToolUse` on `Read|Edit|Write|MultiEdit|NotebookEdit|Bash`, via `additionalContext`. The docs list it for PreToolUse.
  - `UserPromptSubmit`, for prompt keywords and paths named in the prompt.
- **Detection:** scope extraction at capture, and matching at use. See section 4.
- **What is written:** `scope.paths`, `scope.tags`, `scope.global`.
- **Re-surfacing:** at most once per session per rule, at the moment of the first matching tool call or prompt. Nothing is shown elsewhere.
- **Failure modes:**
  - A wrong deictic resolution ("this folder"). The receipt shows the scope, so Claude can fix it.
  - PreToolUse `additionalContext` not delivered on the judges' version. Verify in M0. Fallback: emit the same text from `PostToolUse`, a one-line switch.

### Job 4: Learn from what went wrong
- **Trigger:**
  - `PostToolUseFailure`: fields `tool_name`, `error` (starts with `Exit code N`), `is_interrupt`.
  - `PostToolUse` on Bash, to see the fix.
  - `UserPromptSubmit`, for corrections.
- **Detection:**
  - Failure: if `is_interrupt` is true, ignore it. Otherwise push the following to session state:
    - `{cmd, norm, errLine}`
    - `norm` = the first two words with args stripped, for example `npm test`.
    - `errLine` = the first line of `error` after `Exit code N` that matches `error|cannot|not found|failed|missing|denied|ENOENT|refused`, scrubbed.
  - Fix pairing: a later successful Bash within the next 8 tool calls must share an intent with the failed one. That means the same script or verb word (`test`, `build`, `lint`, `migrate`, `start`, `install`), or the same target file. The command must differ.
  - On a pair, write a lesson: `In this project run \`<ok cmd>\`, not \`<failed cmd>\``, with why = errLine. Also set `enforce = {tool:"Bash", cmd:"^<failed norm>\\b", alt:"<ok cmd>"}`.
  - Repeated failure: the same `norm`+`errLine` fails 2 times with no fix. Write a lesson of kind `fact`: "`<cmd>` fails here: <errLine>". It has no enforce.
  - User correction: the prompt matches `^(no|nope|wrong|that'?s (wrong|not right)|actually|it doesn'?t work)\b` or `you (need|have) to|the right way is`. Capture the following sentence as a `lesson` with `via: chat-correction`, plus the last failure in evidence.
- **What is written:** the lesson record. `source.via` is `tool-failure` or `chat-correction`, and the evidence holds the error line.
- **Re-surfacing:**
  - SessionStart lists up to 8 active lessons under "Known pitfalls in this project". They are short, so this cost is accepted.
  - PreToolUse on a Bash command that matches a lesson's `cmd` denies it straight away. Its strike count starts at 2, because a known-failing command is never worth running. The deny reason gives the alt.
- **Failure modes:**
  - A wrong pairing, for example a different test that happened to pass. Mitigation: the intent-word match and the 8-call window. The receipt is shown so Claude can `forget`.
  - Flaky failures. Mitigation: never enforce `fact` lessons.

### Job 5: Keep instructions clean
- **Trigger:** every store write (dedupe/supersede), and SessionStart for user-written CLAUDE.md lines.
- **Detection:** see section 7.
- **What is written:**
  - The old record becomes `superseded` with `supersededBy`.
  - The CLAUDE.md block is regenerated, so the old line is *replaced* and never sits next to the new one.
  - Proposals for user-owned lines go into context.
- **Re-surfacing:** the receipt says `replaced r19c0 "use npm" -> r7f3a "use pnpm"`.
- **Failure modes:**
  - Over-merging two different rules. Mitigation: the similarity thresholds, scope equality, and an audit trail in `supersedes`.

### Job 6: Stop a rule being broken again
- **Trigger:**
  - `PreToolUse` on `Bash|Edit|Write|MultiEdit|NotebookEdit`.
  - `UserPromptSubmit`, for restatements.
- **Detection:** see section 6.
- **What is written:** `strikes`, `violations[]`, `restated`.
- **Re-surfacing:**
  - Strike 1: allow, plus `additionalContext` reminder.
  - Strike 2 and later: deny with `permissionDecisionReason`.
- **Failure modes:**
  - Blocking a legitimate action. Mitigation: the deny text tells Claude how to get unblocked through the user.
  - Expired or stale rules never block.
  - `nsit unblock id` sets `enforce.mode = warn`.

## 4. Scoping logic (job 3)

Extraction at capture time, in priority order:
1. Explicit paths or globs in the sentence: backticked tokens, `[\w.@-]+/[\w./*@-]*`, `*.ext`. A folder becomes `folder/**`.
2. Folder words: `in (the )?(\w+) (folder|dir|directory|module|package|app)`. Resolve against the project with a depth-3 directory walk that skips `node_modules`, `.git`, `dist` and `build`. A unique match becomes `that/dir/**`. Several matches keep all of them.
3. Deictic: `this (file|folder|component|module|page)`. Resolve to the last file touched in this session (from state) or its directory.
4. Extension and area words map to globs:

   | Word | Glob |
   |---|---|
   | tests | `**/*.{test,spec}.*`, `**/{test,tests,__tests__}/**` |
   | migrations | `**/migrations/**` |
   | styles/css | `**/*.{css,scss}` |
   | docs | `**/*.md`, `docs/**` |

5. Task tags from a fixed dictionary. Each tag has prompt keywords and Bash triggers:

   | Tag | Prompt keywords | Bash trigger |
   |---|---|---|
   | commit | commit | `git commit` |
   | push | push | `git push` |
   | deploy | deploy, release, ship | `deploy`, `release` |
   | dependency | install, add a package, dependency | `npm/pnpm/yarn/pip/cargo add\|install` |
   | test | test | `test`, `jest`, `vitest`, `pytest` |
   | migration | migration, schema | `migrate` |
   | build | build | `build` |

   A rule with tags is surfaced when the prompt hits a keyword *or* a Bash command hits a trigger.
6. If nothing is found, `global: true`.

Matching at use time:
- File paths are made relative with `path.relative(root, file_path)`, then forward slashes, then lowercase on win32/darwin.
- A small glob-to-RegExp handles `**`, `*`, `?` and `{a,b}`. No dependency.
- Prompt relevance for global and tag rules not in CLAUDE.md, such as lessons: the rule's salient words (lowercase, stopwords removed, length 3 or more) must share at least 2 tokens with the prompt.

Context budget:
- Inject only `active` rules not yet shown this session (`state.shown`). A rule can be shown again after 30 more tool calls.
- At most 5 rules per injection and at most 1,200 chars. The hard cap is 10,000 chars per field.
- Format per rule: `[id] text (why: ...; applies: ...)`.
- SessionStart is at most 2,500 chars.
- Global rules are never injected by hooks. They already sit in CLAUDE.md, so there is one layer per rule.

## 5. Expiry and staleness (job 2)

Condition parsing at capture runs on the `until|till|unless|as long as|before|while` clause.

| Kind | Phrase pattern (examples) | Check (cheap, offline) |
|---|---|---|
| `branch-merged` | `until (the )?<X> (branch\|PR\|work)? (is\|gets\|has been)? merged` | `git branch -a --merged <default>`: any branch name containing all slug tokens of X. Also `git log <default> --merges --oneline -300` grep X. `<default>` = `git symbolic-ref --short refs/remotes/origin/HEAD`, else `main`, else `master`, else `HEAD`. |
| `pr-merged` | `#(\d+)` with merged/lands | `git log <default> --oneline -500 --grep "#N\b"` (merge and squash titles carry the PR number). |
| `date` | `until (today\|tomorrow\|monday..sunday\|end of (day\|week\|month)\|next week\|\d{4}-\d{2}-\d{2}\|Dec 15)` | Resolved to an absolute `expiresAt` at capture, in local time. Check `Date.now() > expiresAt`. |
| `path-removed` | `until <path> is (removed\|deleted\|gone)` | `!fs.existsSync(root/path)` |
| `path-exists` | `until <path> (exists\|is added\|lands)` | `fs.existsSync(root/path)` |
| `version` | `until we (upgrade\|move\|migrate) to <pkg> v?(\d+)` | Read `package.json` deps, then `semver major >= N` with a regex on the range. Other ecosystems: cut. |
| `chat` | any condition | A prompt sentence contains the condition's subject tokens plus `(is\|was\|has been\|got\|now\|finally) (merged\|landed\|shipped\|done\|finished\|removed\|over\|released)`. |
| `manual` | anything unparsed | Kept with the raw `text`. Expired only by chat or `cli expire`. The condition is shown on every surfacing so Claude can judge it. |

Staleness of anchors runs at SessionStart for active records, with at most 50 anchors per run.
- Path anchor: `fs.existsSync`. If missing, look for the same basename with a capped walk (5,000 entries). The result goes into `statusReason` as "moved to X?".
- Symbol anchor: a backticked identifier that is not a path. Run `git grep -q -w -F <sym>`. Exit 1 means stale; no git means skip.
- Every git call uses `execFileSync('git', args, {cwd: root, timeout: 1500, stdio: ['ignore','pipe','ignore']})`, with no shell. Any error counts as unknown, which never expires anything.

## 6. Blocking logic (job 6)

Enforce extraction at capture, only for `rule` and `lesson` kinds:
- Path ban: `(don'?t|never|do not) (touch|edit|modify|change|write to) <path/glob>` or `leave <path> alone`. Gives `{tool: "Edit", glob}` and matches `Edit|Write|MultiEdit|NotebookEdit` `tool_input.file_path`.
- Command ban: `(don'?t|never|do not) (use|run) \`?<cmd>\`?` or `use <A> (instead of|not|rather than) <B>`, where B is a command-like word. Gives `{tool: "Bash", cmd: "(^|[;&|(]\\s*)B\\b", alt: A}`.
- Bash input is split on `&&`, `||`, `;` and `|`, and each segment is tested. `tool_input.command` is used.
- Scope still applies. The rule must be `active` and the action must be inside its scope.

Counter:
- Each matching PreToolUse adds 1 strike and appends to `violations[]`, which persist across sessions.
- A user restatement adds 1 strike. That is a dedupe hit on an existing rule, or the prompt has `(I (already )?told you|again|as I said|I said|how many times)`.
- Decision: deny when `strikes >= 2` *before* counting the current action. The first break goes through with a reminder. The second, or any break after the user had to repeat themselves, is blocked.
- Lessons start at strikes 2 (section 3, job 4).
- `enforce.mode` is `block` (default), `warn` (after `unblock`) or `off`.

Deny output (exit 0, JSON on stdout):
```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny",
 "permissionDecisionReason":"Blocked by never-say-it-twice: rule r7f3a \"Do not edit src/legacy/** until the redesign branch is merged\". Why: redesign rewrites these files. From: user, 2026-12-08. Broken 2 times before, so it is now enforced. Do this instead: put the change outside src/legacy/ or wait for the merge. If the rule no longer applies, ask the user; they can end it with `nsit expire r7f3a`."}}
```
Strike-1 reminder: `additionalContext` with `nsit: this action breaks rule r7f3a (<text>; why: ...). It was allowed once; next time it will be blocked.`

## 7. Hygiene (job 5)

- Normalise: lowercase, strip punctuation and stopwords, stem by trimming `s|es|ed|ing`.
- Similarity is Jaccard on the token sets.
- Duplicate: same kind, similarity ≥ 0.6, and equal or overlapping scope.
  - Merge: keep the old id, increment `restated`, append the new source to `evidence`, and fill a missing `why` from the new one.
  - No new record.
- Supersede: similarity ≥ 0.3 with an active record in overlapping scope, and either
  - (a) the polarity flips (always/use vs never/don't/avoid), or
  - (b) the prompt has a replacement cue: `instead|no longer|not anymore|switch(ed)? to|changed|from now on|now we|actually`, or
  - (c) both match `use <X>` with the same object category. Categories: package manager, test runner, formatter, node version, branch name, from a 30-word list.
  Then the old record becomes `superseded`, `supersededBy = new.id`, and `new.supersedes += old.id`.
- Caps:
  - At most 150 active records. Past the cap, retire the least recently surfaced `fact` first, then `lesson`. Never retire a `decision` silently.
  - MEMORY.md "Ended" section keeps the last 20 only. Full history stays in memory.json.
  - CLAUDE.md block: at most 15 lines, each at most 200 chars. If over, the oldest unsurfaced global rules are downgraded to MEMORY.md only.
- CLAUDE.md block render:
  - Fully regenerated, never appended.
  - Each line: `- <text> (why: <why>; from: <who> <date>; id <id>)`.
  - Header: `Managed by never-say-it-twice. Scoped rules live in .claude/nsit/MEMORY.md and are shown when relevant.`
  - If CLAUDE.md is missing, create it with just the block.
- User-owned CLAUDE.md lines (outside the block) are never edited by hooks. At SessionStart, scan them for these problems:
  - anchors that no longer exist (stale)
  - similarity ≥ 0.6 with a store record (duplicate)
  - a supersede condition against an active record (contradiction)
  For each hit, at most 3, inject a proposal for Claude to apply with Edit, which the person accepts: `nsit proposes a CLAUDE.md edit: line 14 "Use npm for scripts" contradicts r7f3a "use pnpm" (2026-12-08, why: ...). Replace it with ... or delete it.`
  This is the "proposed change" path the final round accepts.

## 8. Build plan (~24h, ordered by value)

| # | Milestone | Files | h |
|---|---|---|---|
| M0 | Skeleton and probe. Validate the plugin. Log every event's stdin to state. Confirm PreToolUse `additionalContext` and deny via a manual run. | `.claude-plugin/plugin.json`, `hooks/hooks.json`, `scripts/hook.js`, `scripts/lib/{io,store,scrub}.js` | 2 |
| M1 | Job 1 + 3: capture, why, scope, receipt, MEMORY.md, CLAUDE.md block, scoped injection | `lib/{extract,scope,render}.js` | 5 |
| M2 | Job 6: enforce extraction, strikes, deny, reminder | `lib/enforce.js` | 3 |
| M3 | Job 2: conditions, git/fs checks, chat expiry, stale anchors | `lib/expiry.js` | 3 |
| M4 | Job 4: failure capture, fix pairing, corrections, lesson deny | `lib/lessons.js` | 3 |
| M5 | Job 5: dedupe, supersede, caps, user-line proposals | `lib/hygiene.js` | 2 |
| M6 | CLI, skill and config | `scripts/cli.js`, `scripts/lib/config.js`, `skills/project-memory/SKILL.md`, `commands/memory.md`, `commands/config.md` | 2.5 |
| M7 | Tests, README, `./check`, demo video | `test/run.js`, `test/scenarios/*.js`, `README.md` | 3 |
| | Buffer | | 1.5 |

Cut first, in this order:
1. `commands/memory.md` and `commands/config.md` (keep `cli.js config`)
2. version conditions
3. symbol staleness and "moved to?"
4. assistant-proposal confirmation
5. user-line CLAUDE.md proposals
6. the 2-token prompt relevance (keep tags and paths)
7. deictic scope

Never cut: scrubbing, receipt with why/source/scope, deny, the expiry for branch/date/chat, or CLAUDE.md block replace.

**Test plan.** `node solution/test/run.js` with no model and no network.
- Each scenario calls `fs.mkdtempSync` for a temp project, runs `git init` with a test identity, and spawns `node scripts/hook.js <Event>` with JSON on stdin and `CLAUDE_PROJECT_DIR` set.
- It asserts on stdout JSON and on memory.json, MEMORY.md and CLAUDE.md.
- A helper `sess(id)` simulates sessions, so the SessionStart of session 2 sees session 1's data.

Scenarios:
- **J1**
  - a) Prompt "we use pnpm, not npm, because the lockfile is pnpm-lock.yaml". Check: record has why, source.who, quote and at. The CLAUDE.md block has the line. Session-2 SessionStart passes.
  - b) Prompt "let's go with zod for validation" with no reason. Check: why null and the receipt asks for the why. `cli update --why` fills it.
  - c) Assistant says "I suggest Postgres because ...". Next prompt "yes do it". Check: decision with via assistant-proposal-confirmed.
- **J2**
  - a) "don't touch src/legacy until the redesign is merged". Then `git checkout -b feature/redesign`, commit, merge into main. Session-2 SessionStart. Check: status expired and the reason contains the merge. The CLAUDE.md block and the injection no longer show it.
  - b) Rule anchoring `src/utils/date.ts`. Delete the file. SessionStart. Check: stale, and the notice is shown.
  - c) "until tomorrow". Fake clock via `NSIT_NOW`. Check: expired. Also the chat path: "the redesign is merged now". Check: expired.
- **J3**
  - a) "in the api folder always validate input with zod" with `src/api/` present. Check: scope `src/api/**`. A PreToolUse Edit `src/api/x.ts` gets the context. PreToolUse Edit `src/ui/y.tsx` gets none. A second Edit in api gets none (shown once).
  - b) "before committing run lint" gives the commit tag. PreToolUse Bash `git commit -m x` gets the context. `ls` gets none.
- **J4**
  - a) PostToolUseFailure `npm test` with "Exit code 1\nError: Cannot find module 'vitest'". Then PostToolUse `pnpm test` succeeds. Check: lesson with enforce. Next session: PreToolUse `npm test` is denied with alt pnpm.
  - b) Prompt "no, tests need DOCKER=1 set". Check: lesson via chat-correction.
  - c) The error contains `token=ghp_...`. Check: memory.json has no match for the check regex.
- **J5**
  - a) "use npm" then "actually, switch to pnpm instead". Check: old superseded, the block has only the pnpm line, and line count is unchanged.
  - b) The same rule said twice in different words. Check: 1 record, restated=1.
  - c) User CLAUDE.md has "Use npm for scripts" and the store has "use pnpm". Check: a SessionStart proposal mentions the line number.
- **J6**
  - a) Rule "never edit src/generated/**". First PreToolUse Edit is allowed with a reminder. The second is denied with a reason that names the rule, why and from.
  - b) The user restates "I told you, don't run `npm`". The next `npm i` is denied immediately.
  - c) The rule is expired, so the matching action is allowed.
- **Secrets (global):** a fuzz test feeds every scenario's prompts with an appended fake `sk-ant-...`/`AKIA...`. Then it greps `.claude/nsit` and `CLAUDE.md` with `./check`'s regex and expects zero hits.

**Manual try-plugin scenario.** Run it in Git Bash on Windows, or Linux, on a small public repo.
1. Session 1: "we use pnpm here because of workspaces; leave src/legacy alone until the redesign branch is merged". Then ask Claude to fix a typo in src/legacy twice (expect allow plus reminder, then deny). Run `npm test` and watch it fail, then `pnpm test`.
2. Exit. `git checkout -b redesign && git commit --allow-empty -m x && git checkout main && git merge redesign`.
3. Session 2: check that SessionStart reports the rule ended and that `npm test` is blocked with the pnpm alt. Read CLAUDE.md and `.claude/nsit/MEMORY.md`.

## 9. Decisions, risks, Windows pitfalls

Decisions:
- **No model or API calls in the plugin.** The judges' account may lack an API key, and calls add latency and failure. The main session model refines drafts via the CLI, so the README has nothing to declare.
- **Hooks, not `.claude/rules/` files, for scoped delivery.** Native path rules cannot check expiry at load time and cannot trigger on task tags. One layer per rule avoids duplicates.
- **Hooks write only inside the CLAUDE.md marked block.** That is deterministic and works in `-p` runs. Edits to user-written lines are proposals, so the person accepts them.
- **Store in `.claude/nsit/`, committed.** It survives sessions and is visible to the judge model. Per-session state is gitignored.
- **Deny on the 2nd strike.** The spec says "keeps getting broken". The first break gets a reminder, so legitimate one-offs are not blocked blindly.
- **Shell-form hook command with a quoted `${CLAUDE_PLUGIN_ROOT}`.** It is the long-supported form. Exec form `args` is newer and not needed.
- **Hooks always exit 0.** A crash must never block the user. Deny happens only through explicit JSON.

Risks:
- Regex capture misses paraphrase. The skill and CLI let Claude add records; test against varied phrasings in M7.
- PreToolUse `additionalContext` may be unsupported on the judges' build. Probe in M0; fallback is PostToolUse.
- Unseen project language (Python/Go). Keep tags and conditions generic; `version` is JS-only and is cut first.
- Concurrent hooks on parallel tool calls can race on memory.json. Use a `memory.json.lock` with `fs.openSync(...,'wx')`, retry for up to 300 ms, and treat a lock older than 2 s as stale.
- The harness may run `-p` without permission prompts, so proposals would not be applied. Core value does not depend on them.
- Hook latency on every tool call. Keep it under 150 ms: no git calls in PreToolUse except on Bash git commands. Load memory.json once per process.

Windows pitfalls (builder machine), which must also behave on Linux and macOS:
- Read stdin with `for await (const c of process.stdin)`, not `readFileSync(0)` or `/dev/stdin`. Those throw EOF/EAGAIN on Windows pipes.
- Use `path.join`/`path.relative` everywhere, then convert to forward slashes for storage and globs. `tool_input.file_path` has backslashes on Windows. Compare paths case-insensitively on win32 and darwin.
- Write `\n` only. Add `.gitattributes` with `*.js text eol=lf` and `*.md text eol=lf` so CRLF does not leak into marker matching. The CLAUDE.md block regex accepts `\r?\n`.
- The builder's path contains spaces ("My Own Projects"). Always quote `"${CLAUDE_PLUGIN_ROOT}/..."`, and test from that path.
- `try-plugin` and `check` are bash. Run them from Git Bash. Use `claude --setting-sources project,local --plugin-dir "<abs path>"` by hand if needed.
- Call git with `execFileSync('git', [...])` and no shell string, so there are no quoting differences between cmd, PowerShell and bash.
- `fs.renameSync` over an open file can EPERM on Windows. Retry 3 times with a 20 ms wait, then fall back to `writeFileSync` in place.
- Do not rely on `bin/` executables or the exec bit. Skills and receipts call `node "<abs path>/cli.js"`, and hooks compute that path from `__dirname`.
- Timezones: store UTC ISO and resolve relative dates ("tomorrow") in local time at capture. Tests use `NSIT_NOW`.

## 10. Config layer

Every threshold that sections 3 to 7 hard-code becomes a setting with the same value as its default. The plugin must behave identically with no config file, because the judges run a fresh checkout.

**File.** `.claude/nsit/config.json`, committed, optional, flat JSON of overrides only. Unknown keys are ignored and logged to `state/errors.log`. A value of the wrong type or out of range falls back to the default for that key, and the other keys still apply. A missing or corrupt file means all defaults. `config.js` exposes `get(root)` and loads it once per hook process.

**Settings.**

| Key | Default | Range | Used by |
|---|---|---|---|
| `enforce` | `block` | `block`, `warn`, `off` | Job 6 and the lesson deny. `warn` downgrades every deny to a reminder, and `off` disables hook enforcement entirely. |
| `strikesToBlock` | 2 | 1 to 5 | Job 6: breaks before a rule is denied. |
| `captureMax` | 3 | 1 to 10 | Job 1: captures per prompt. |
| `injectChars` | 1200 | 300 to 4000 | Section 4: context budget per injection. |
| `injectRules` | 5 | 1 to 10 | Section 4: rules per injection. |
| `sessionStartChars` | 2500 | 500 to 6000 | Section 4: SessionStart budget. |
| `claudeMdLines` | 15 | 0 to 40 | Section 7: block cap. |
| `writeClaudeMd` | true | boolean | Section 7. When false, hooks never touch `CLAUDE.md` and global rules are injected at SessionStart instead. |
| `maxActive` | 150 | 20 to 500 | Section 7: record cap. |
| `lessonsAtStart` | 8 | 0 to 20 | Job 4: lessons listed at SessionStart. |

Two settings are deliberately not configurable: secret scrubbing and the "hooks always exit 0" rule.

**Precedence.** Defaults, then `config.json`, then environment variables of the form `NSIT_<KEY>` (for example `NSIT_ENFORCE=off`). The environment wins so a harness or a test can override without editing a committed file. `NSIT_NOW` stays as the test clock.

**CLI.** `node <abs>/scripts/cli.js config`:
- `config list` prints every key with its effective value and where it came from (default, file or env).
- `config get <key>` prints one value.
- `config set <key> <value>` validates, then writes only that key to `config.json`, creating the file if needed.
- `config reset [key]` removes one override, or deletes the file.

`set` and `reset` go through the same atomic write and lock as `memory.json`, and they pass the value through `scrub()`.

**Slash command.** `commands/config.md` is a thin wrapper that tells Claude to run `cli.js config <args>` and show the output. It adds no logic of its own.

**Decisions and risks.**
- `enforce=off` is the escape hatch if a rule wrongly blocks a legitimate action. The deny message in section 6 names it.
- Changing a setting never rewrites records. Lowering `claudeMdLines` or `maxActive` applies at the next render or hygiene pass, not retroactively.
- Tests: one scenario per setting that changes behaviour (`strikesToBlock=1` denies on the first break, `enforce=warn` never denies, `writeClaudeMd=false` leaves `CLAUDE.md` byte-identical, an invalid value falls back), plus one for a corrupt `config.json`.
- Cost is about one hour inside M6. If time runs out, keep `config.js` with the defaults and the environment overrides, and cut the slash command and `config set` first.

## 11. Code design: structure, patterns, readability, maintainability

Sections 1 to 10 say what the plugin does. This section says how the code is organised so that one person can finish it in a day, a reader can follow it, and a later change touches one file.

### 11.1 Principle: functional core, imperative shell

Almost every decision the plugin makes is a pure function: given records, a prompt or a tool call, and some facts, return a decision. Only a thin outer layer touches the disk, git, the clock or stdout. This is the one idea that makes the code testable without mocks, readable top to bottom, and safe on Windows, because all path and process quirks live in one place.

```
 hook.js (entry)            reads stdin, builds ctx, calls the pipeline, prints output, always exits 0
    │
 handlers/<Event>.js        one per hook event: orchestration only, no rules of its own
    │
 services/*.js              use cases: capture, enforce, expire, lessons, hygiene, surface
    │                        (call domain functions, then ask the repository to save)
 domain/*.js                PURE: extract, scope, glob, expiry-conditions, enforce-decision,
                            similarity, render, scrub, record factory. No fs, no git, no Date.now().
    ▲
 infra/*.js                 the only side-effecting code: store (fs + lock), gitPort, fsPort,
                            clock, config loader, errorLog. Injected into ctx, never imported by domain.
```

Dependency rule: arrows point downward only. `domain/` imports nothing from `services/`, `handlers/` or `infra/`. A lint-free way to enforce it is a 15-line test that greps `domain/*.js` for `require('fs')`, `child_process`, `process.` and `Date.now`.

### 11.2 File map

```
solution/
  .claude-plugin/plugin.json
  hooks/hooks.json
  scripts/
    hook.js                 entry: stdin -> ctx -> pipeline -> stdout          (~60 lines)
    cli.js                  facade: parses argv, calls services, prints          (~120)
    handlers/               SessionStart.js UserPromptSubmit.js PreToolUse.js
                            PostToolUse.js PostToolUseFailure.js Stop.js         (each <80)
    services/               capture.js enforce.js expire.js lessons.js hygiene.js
                            surface.js                                           (each <150)
    domain/                 record.js scrub.js extract.js scope.js glob.js
                            expiry.js conditions/<kind>.js enforce-rules.js
                            similarity.js render.js                              (each <150)
    domain/patterns/        cues.js tags.js areas.js categories.js               (data only)
    infra/                  store.js lock.js git.js fsx.js clock.js config.js
                            errorlog.js out.js                                   (each <100)
  skills/project-memory/SKILL.md
  commands/memory.md  commands/config.md
  test/                     domain/*.test.js  scenarios/*.test.js  helpers.js
```

Limits that keep it readable: a file stays under about 150 lines, a function under about 30, and nesting under 3 levels. A file that grows past that is split along the same layer boundary, never by adding a "utils" file.

### 11.3 Patterns and where each one applies

| Pattern | Where | Why it earns its place |
|---|---|---|
| **Functional core / imperative shell** | whole plugin (11.1) | Pure domain code is tested by calling a function. Side effects are in one folder. |
| **Registry of handlers (command dispatch)** | `hook.js` maps event name to handler module: `const handlers = { SessionStart, UserPromptSubmit, ... }` | A new event is one file plus one line. No `switch` growing in the entry. |
| **Pipeline of steps (chain of responsibility)** | each handler is an ordered list of small steps, for example `UserPromptSubmit = [guardSecrets, detectRestatement, captureDecisions, checkChatExpiry, surfaceScoped]`. A step takes `ctx` and returns a partial `Output` or nothing. `compose()` merges them: contexts concatenate under the char budget, and one deny wins. | Each job plugs in as a step. Reading a handler shows the whole flow in 6 lines. |
| **Strategy via a table (open/closed)** | `domain/conditions/<kind>.js` each exports `{ kind, parse(text), check(cond, facts) }`, and `expiry.js` iterates a registry. The same shape is used for enforce extractors, scope extractors and capture cues. | Adding a condition kind (job 2) or a ban kind (job 6) is a new file. No existing code changes. Cutting `version` conditions is deleting one file. |
| **Repository** | `infra/store.js` exposes `load()`, `save(records)`, `update(fn)`. `update` takes the lock, reloads, applies a pure `fn(records) -> records`, scrubs, writes atomically. | The record file format, locking and Windows rename retries live in one place. Services never see `fs`. |
| **Ports and adapters (dependency injection)** | `ctx = { cfg, store, git, fs, clock, log, session, input }`, built once in `hook.js`. Domain and services receive facts or ports, never import them. Tests build a `ctx` with in-memory fakes. | The expiry and staleness checks run against a fake git in unit tests. Only the scenario tests use a real temp repo. |
| **Factory plus validation at the boundary** | `domain/record.js`: `makeRecord(partial)` fills defaults, assigns the id, and validates the shape. `migrate(raw)` upgrades an old `v`. Records are plain objects, never classes. | A malformed record from disk or from the CLI cannot reach the rules. The schema is documented in one place. |
| **Projection (read model)** | `domain/render.js`: `renderMemoryMd(records)`, `renderClaudeBlock(records, cfg)`, `renderInjection(rules, budget)`. Pure, so the same input always gives the same text. | `MEMORY.md` and the `CLAUDE.md` block are never edited, only regenerated. That gives job 5 its "replace, don't append" guarantee by construction. |
| **Facade** | `cli.js` and the skill call the same service functions the hooks call. `cli.js` is argv parsing and printing only. | Hooks and CLI cannot drift apart. The CLI is also the manual test harness. |
| **Adapter for the hook protocol** | `infra/out.js`: `out.context(text)`, `out.deny(reason)`, `out.none()`. Nothing else builds the hook JSON. | The exact output shapes (and the `PreToolUse` fallback in section 9) change in one file. |
| **Guard (fail-safe wrapper)** | `hook.js` wraps the pipeline: `try { ... } catch (e) { log(e); } process.exit(0)`. A step that throws is skipped, not fatal. | Section 9's "always exit 0" is enforced structurally, not by discipline. |
| **Data-driven tables** | cues, tag dictionary, area globs, categories, secret patterns live in `domain/patterns/*.js` as arrays of `{ name, re, example }`. | The regexes are the part most likely to need tuning. They sit in one readable place, each with an example, and tests iterate the examples. |

What is deliberately not used: classes and inheritance, an event bus, a DI container, a plugin framework, TypeScript or a build step. They add files and indirection a one-day plugin cannot pay for.

### 11.4 How each job maps to the code

| Job | Steps and modules |
|---|---|
| 1 Remember | `capture` service: `extract.sentences` then `extract.cues` then `scope.infer` then `expiry.parseCondition` then `makeRecord`, then `store.update(hygiene.upsert)`. |
| 2 Expire | `expire` service: `expiry.evaluate(records, facts)` with `facts` gathered once by `git`, `fsx` and `clock` ports. Pure result: a list of `{id, newStatus, reason}`, applied by the service. |
| 3 Scope | `surface` service: `scope.matches(record, event)` (pure) and `render.renderInjection`. The shown-once state is the only mutable input. |
| 4 Learn | `lessons` service: a small state machine over the session failure list (`pending -> paired -> lesson`). The transition function is pure and table-tested. |
| 5 Clean | `hygiene`: `similarity.jaccard`, `upsert(records, candidate)` returns the next records plus what was merged or superseded. `render` does the replacing. |
| 6 Block | `enforce` service: `enforce-rules.decide(records, toolCall)` returns `allow`, `remind` or `deny` with the rule. The service records the strike. `out.deny` formats it. |

### 11.5 Readability conventions

- Strict mode and CommonJS everywhere (no bundler, runs on any Node 18+), `'use strict'` at the top, `const` by default.
- Type information through JSDoc: one `@typedef` each for `Record`, `Ctx`, `Output` and `Decision` in `domain/types.js`, and `// @ts-check` at the top of each file. No TypeScript build, but an editor shows errors and the types double as documentation.
- Names say the domain word: `strikes`, `supersede`, `scope`, `surface`. Booleans read as questions (`isExpired`, `matchesScope`). No abbreviations except `ctx` and `cfg`.
- Comments explain why, not what. Every regex has a comment line with one matching and one non-matching example. Every file starts with a three-line header: purpose, inputs, what it must never do.
- One export surface per file, listed at the bottom as `module.exports = { a, b }`, so the public API of a module is visible at a glance.
- Functions take plain objects and return plain objects. No hidden shared state: the only module-level mutable thing is the per-process config cache.
- No clever one-liners in the rules. A regex that needs more than one line is split into named parts and joined.

### 11.6 Maintainability rules

- **One choke point per cross-cutting concern.** Scrubbing is only in `store.update`. Hook output only through `infra/out.js`. Git only through `infra/git.js`. Time only through `infra/clock.js` (which honours `NSIT_NOW`). Paths are normalised only in `infra/fsx.js`.
- **Schema version.** Every file has `"v": 1`. `record.migrate` upgrades older files on load, so a format change does not strand stored memory.
- **Fail loudly in tests, quietly in production.** Steps throw on bad input. The guard in `hook.js` logs and continues. `NSIT_DEBUG=1` prints each step's decision to `state/errors.log` so a wrong capture can be traced.
- **Tests mirror layers.** `test/domain/*.test.js` are fast pure tests (one table of inputs and expected outputs per module, using the `example` fields from the pattern tables). `test/scenarios/*.test.js` are the section 8 scenarios against a real temp project. They use Node's built-in `node:test` and `node:assert`, run with `node --test solution/test`, and need no dependencies on Windows or Linux. This replaces the custom `test/run.js` named in section 8.
- **Extension recipes, written down in the README.** Add a condition kind: copy `conditions/path-removed.js`, register it in `conditions/index.js`, add a table row to the tests. Add a task tag: one line in `patterns/tags.js`. Add a setting: one line in `config.js` defaults. Add a hook step: write the function and add it to that handler's list.
- **Size budget as a smell test.** A file over 150 lines or a function over 30 is split before the next milestone, along the layer boundary. The cut list in section 8 still applies: dropping a feature means deleting its file and its registry line.
- **Build order follows the layers.** M0 and M1 build `infra` and `domain` first, with tests, so the handlers added later in M2 to M5 are small compositions of tested parts.

## Deviations

Where the build differs from sections 1 to 11, and why.

- **Names.** `ctx` and `cfg` are `hookContext` and `settings` in the code, to keep every name spelled out. Record field names are as in section 2.
- **Test entry.** Tests use `node:test` as in 11.6. `solution/test/index.js` loads every `*.test.js`, because Node 24 treats `node --test solution/test` as a module path, not a folder.
- **Durability filter.** An explicit ban ("don't touch/edit/run/use X", "leave X alone") counts as durable on its own, and "switch to" is a directive cue. Without this, "don't touch src/legacy" and "I told you, don't run `npm`" from the section 8 scenarios were not captured.
- **"before" is not a condition word.** "Run lint before committing" is a moment, not an end date, so `before` was dropped from the condition clause words in section 5.
- **Strike threshold.** Section 6 says "deny when strikes >= 2 before counting the current action" but also "the second break is blocked", which disagree by one. The code denies when `strikes + 1 >= strikesToBlock`: with the default 2 the second break is denied, and `strikesToBlock=1` denies the first, as section 10 says. A restatement adds one strike, also when it creates the record ("I told you, don't run npm"), so the next break is denied.
- **Lessons.** A lesson with an enforce part is always denied, whatever the strike count. Its strikes are still stored as 2 for the record. Lessons learned from tool failures have `source.who = "observed"` and no `source.name`, because no person said them.
- **Supersede and duplicate thresholds.** A polarity flip alone needs similarity above 0.5, not 0.3: "we use pnpm, not npm" and "never run npm" agree but would otherwise replace each other. A change of choice within a category (npm to pnpm) supersedes regardless of Jaccard when there is a replacement cue or both rules use a choice verb. Duplicates need the same polarity, and record ids hash the full normalised text (with "always"/"never"), so opposite rules get different ids.
- **Branch conditions.** Branches and merge commits that already match the phrase when the rule is saved are stored in `expires.alreadyMerged` and ignored, so a freshly created branch with no commits (which git lists as merged) does not end the rule at once.
- **Forget and reset.** `forget` retires a record instead of deleting it, so history stays in memory.json. `config reset` without a key writes an empty config file instead of deleting it.
- **Empty CLAUDE.md block.** When no global rule is active, the managed block is removed instead of kept empty.
- **Secret dropping.** Besides scrubbing, `writeScrubbedText` leaves out any line that still matches a secret pattern after scrubbing. This also applies to user lines in CLAUDE.md, which is the one case where a hook changes a user line, and only to remove a secret.
- **Hook command form.** The current docs prefer the exec form (`"command": "node", "args": [...]`). The shell form with a quoted `${CLAUDE_PLUGIN_ROOT}` is still documented and was kept, as section 9 decided.
- **PreToolUse context.** The docs (checked 2026-12-08) list `additionalContext` for PreToolUse. The PostToolUse fallback exists behind `PRE_TOOL_USE_CAN_CARRY_CONTEXT` in `infra/out.js`. Whether a given Claude Code build shows the text was not verified in a live session.
- **Extra files.** To keep files under 150 lines and functions under about 30, some modules were split beyond the section 11.2 map: `domain/conversation.js`, `contradiction.js`, `relevance.js`, `staleness.js`, `failures.js`, `receipts.js`, `enforce-messages.js`, `step-output.js`, `claude-md-review.js`, `render-memory.js`; `services/proposals.js`, `briefing.js`, `session-tracking.js`, `views.js`, `manage.js`, `settings.js`; `infra/context.js`. A test checks the size budget.
- **Proposals.** A confirmed assistant proposal is stored as "Agreed: <proposal>" so it reads as a decision.
- **Fixes after the live demo (2026-12-09).**
  - A strike now redraws MEMORY.md and the CLAUDE.md block, like every other store write. Before, MEMORY.md said "Broken 0 time(s)" after the rule had been broken.
  - Job 4 also treats Claude Code's Windows `PowerShell` tool as a shell (hook matchers and code). In the Windows demo the session state had no failure at all after `npm test` failed, which fits the command having gone through that tool. This was not confirmed in a live session.
  - The error line skips npm's `> app@1.0.0 test` banners and counts "not recognized" as telling, so the lesson's reason is the real error.
  - "Use X instead", "run X, not Y", "use X rather than Y" and "switch to X" become a `chat-correction` lesson when X looks like a command or script (`domain/command-switch.js`, `services/lessons-chat.js`). If a failed command from the session matches, the lesson blocks it, and a bare script name becomes runnable ("test:node" after `npm test` becomes `npm run test:node`). The step runs after `captureDecisions`, so job 5 supersede is unchanged, and it saves nothing when an active lesson already names that alternative.
