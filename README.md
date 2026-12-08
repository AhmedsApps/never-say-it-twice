# never-say-it-twice: a project memory for Claude Code

A Claude Code plugin that learns a project while you work. It keeps what you agreed and why, brings each rule up in the folder, task or moment it belongs to, ends a rule when its condition is met, learns from commands that failed, keeps `CLAUDE.md` short and free of contradictions, and blocks an action once a rule keeps getting broken.

Everything runs as small Node.js hook scripts inside your project. **The plugin makes no network calls and no model calls.** It needs no API key. Where judgement is needed (a missing reason, a wrong scope) it asks the Claude session you are already using, through a receipt line and a small CLI.

## What it does

| Job | How |
|---|---|
| Remember what was agreed, and why | Each prompt is split into sentences. Durable directives ("we use pnpm because...", "leave src/legacy alone until...", "from now on...") become records with the reason, who said it (git `user.name`), when, the exact quote, the session and the commit. A "yes, do it" after Claude proposed something saves that proposal as a decision. Claude gets a one-line receipt; if no reason was given, it is told to ask for one and store it with the CLI. |
| Know when a rule stops applying | "until the redesign branch is merged", "until PR #42 lands", "until tomorrow", "until src/old is removed", "until we upgrade to react 19" become checkable conditions. They are checked offline (git, files, the clock) at session start, after Claude runs `git merge`/`pull`/`checkout`, and when you say "the redesign is merged now". Rules naming a file or function that disappeared are marked stale, and Claude is asked to confirm instead of obeying them. |
| Apply a rule only where it belongs | Paths, globs, "the api folder", "this file", area words (tests, migrations, styles, docs) and task words (commit, push, deploy, dependency, test, migration, build) become a scope. Global rules go into a managed block in `CLAUDE.md`; scoped rules are injected only when Claude touches a matching file, runs a matching command or you mention them, at most once per 30 tool calls. |
| Learn from what went wrong | A failed Bash command is remembered for the session. When a different command with the same intent works soon after (`npm test` fails, `pnpm test` works), a lesson is saved with the error line as its reason, and the failing command is blocked next time with the working one as advice. A command that fails the same way twice becomes a known fact. "no, tests need DOCKER=1 set" becomes a lesson. Lessons are listed at session start. |
| Keep the instructions clean | A rule said again is merged into the existing one. A rule that changes an earlier choice (npm to pnpm) or flips it ("always X" to "never X") supersedes the old record, and the `CLAUDE.md` block is regenerated, so the old line is replaced, never left next to the new one. Lines people wrote in `CLAUDE.md` are never edited by hooks; stale, duplicate or contradicting ones get a proposed edit for you to accept. |
| Stop a rule being broken again | Path bans ("never edit src/generated/**") and command bans ("use pnpm, not npm", "don't run `make`") are enforced in `PreToolUse`. The first break is allowed with a reminder; the next one is denied with the rule, its reason, who set it and how to unblock it. If you had to repeat the rule yourself, the next break is denied straight away. |

## Install

From GitHub, in Claude Code:

```
/plugin install never-say-it-twice --marketplace <owner>/<repo>
```

> **TODO (owner):** replace `<owner>/<repo>` with the public GitHub repository this is pushed to, and set `owner.name` in `.claude-plugin/marketplace.json` (it still says `TODO`).

From a local checkout, without installing:

```bash
claude --plugin-dir "/full/path/to/this-repo/solution"
```

Use a full path: with a relative one, Claude Code loads no hooks once it starts in another folder. Restart Claude after changing the plugin. Node.js 18 or newer must be on the `PATH`; the plugin has no npm dependencies.

## What it writes, and where

Everything stays inside your project, so memory travels with the repo.

| Path | Commit it? | What it is |
|---|---|---|
| `.claude/nsit/memory.json` | yes | The store: one record per decision, rule, lesson or fact, with why, source, scope, end condition, strikes and history. |
| `.claude/nsit/MEMORY.md` | yes | Readable view of the store, grouped into rules, lessons, stale and ended. Regenerated, never hand-edited. |
| `CLAUDE.md`, between `<!-- nsit:begin -->` and `<!-- nsit:end -->` | yes | Active global rules only, at most 15 lines. Regenerated on every change. The file is created if missing. Nothing outside the markers is touched. |
| `.claude/nsit/config.json` | yes, optional | Setting overrides. Absent means defaults. |
| `.claude/nsit/state/` | no (ignored by `.claude/nsit/.gitignore`) | Per-session scratch (rules shown, recent failures, touched files) and `errors.log`. |

**Secrets.** Every byte goes through one scrubbing function in the store before it is written: API keys, GitHub/npm/Slack/AWS tokens, private keys, URL credentials, bearer tokens, JWTs, `token=`/`password=` values and long random-looking strings are replaced with `[REDACTED]`, and anything that still looks secret afterwards is dropped. Prompts or commands that mention `.env`, `*.pem`, `id_rsa` or `credentials` are never captured, and of a failed command only the first error line is kept. A test feeds fake keys through every path and checks the written files with the same pattern as `./check`.

## The CLI

The hooks print the exact command with the absolute path. By hand:

```bash
node solution/scripts/cli.js list [--all]
node solution/scripts/cli.js show <id>
node solution/scripts/cli.js add "Do not edit src/legacy" --why "the redesign rewrites it" --scope "src/legacy/**" --until "the redesign branch is merged"
node solution/scripts/cli.js update <id> --why "..." --scope "glob,glob" | --global
node solution/scripts/cli.js expire <id> [--reason "..."]
node solution/scripts/cli.js forget <id>      # retires a wrong record; history stays
node solution/scripts/cli.js unblock <id>     # keep the reminder, stop the block
node solution/scripts/cli.js check            # run the expiry and staleness checks now
node solution/scripts/cli.js config list | get <key> | set <key> <value> | reset [key]
```

Run it from the project folder (or pass `--project <dir>`). In Claude Code, the `project-memory` skill tells Claude when to use it, and `/never-say-it-twice:memory` and `/never-say-it-twice:config` wrap `list`/`show` and `config`.

## Settings

All optional. Precedence: defaults, then `.claude/nsit/config.json`, then environment variables `NSIT_<KEY>` (for example `NSIT_ENFORCE=off`). A bad value falls back to its default.

| Key | Default | Range | Effect |
|---|---|---|---|
| `enforce` | `block` | `block`, `warn`, `off` | `warn` turns every deny into a reminder; `off` turns enforcement off. |
| `strikesToBlock` | 2 | 1 to 5 | Which break of a rule is denied. |
| `captureMax` | 3 | 1 to 10 | Records captured from one prompt. |
| `injectChars` | 1200 | 300 to 4000 | Size of one scoped reminder. |
| `injectRules` | 5 | 1 to 10 | Rules in one scoped reminder. |
| `sessionStartChars` | 2500 | 500 to 6000 | Size of the session start briefing. |
| `claudeMdLines` | 15 | 0 to 40 | Lines in the `CLAUDE.md` block. |
| `writeClaudeMd` | true | boolean | When false, `CLAUDE.md` is never touched and global rules are briefed at session start instead. |
| `maxActive` | 150 | 20 to 500 | Active records before old facts and lessons retire (decisions never do). |
| `lessonsAtStart` | 8 | 0 to 20 | Lessons listed at session start. |

Secret scrubbing and "hooks always exit 0" are not settings. `NSIT_DEBUG=1` logs every hook input and step result to `.claude/nsit/state/errors.log`.

## Run the tests

```bash
node --test solution/test
```

167 tests, no dependencies, no network, no model: unit tests for the pure domain layer, and scenario tests that run `node scripts/hook.js <Event>` with JSON on stdin against throwaway git repos (in a temp folder whose name has a space, like many Windows paths), using `NSIT_NOW` as a fake clock. They pass on Windows and are written to pass on Linux and macOS.

To try it by hand, `node solution/test/make-sample-project.js` creates a small sample project and prints its path. [docs/TESTING.md](docs/TESTING.md) has a step-by-step walkthrough for Windows (Git Bash and PowerShell), Linux and macOS.

## How the code is organised

```
solution/
  .claude-plugin/plugin.json     manifest
  hooks/hooks.json               six events, each runs: node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.js" <Event>
  scripts/hook.js                entry: stdin -> hookContext -> the event's steps -> stdout; always exits 0
  scripts/cli.js                 the CLI facade
  scripts/handlers/<Event>.js    the ordered steps of each hook, nothing else
  scripts/services/*.js          use cases: capture, surface, enforce, expire, lessons, proposals, hygiene, views
  scripts/domain/*.js            pure decisions: extraction, scope, globs, conditions, enforcement, similarity, rendering, scrubbing
  scripts/domain/patterns/*.js   the regex tables (cues, tags, areas, categories, secrets), each with examples
  scripts/infra/*.js             the only side effects: store (lock + atomic writes + scrub), git, files, clock, config, hook output
  skills/project-memory/         when and how Claude uses the CLI
  commands/                      /memory and /config
  test/                          node:test unit and scenario tests
```

Domain code never touches the disk, git, the environment or the clock; a test enforces that. The design and its reasoning are in [docs/DESIGN.md](docs/DESIGN.md).

## Extending it

- **A new end condition:** copy `scripts/domain/conditions/path-removed.js`, change `parse` and `check`, add one line to `conditions/index.js`, and add a row to `test/domain/expiry.test.js`.
- **A new task tag:** add one entry to `scripts/domain/patterns/tags.js` with its prompt words, its Bash trigger and an example. The tag tests pick it up automatically.
- **A new capture cue or area word:** one entry in `patterns/cues.js` or `patterns/areas.js`, with a matching and a non-matching example.
- **A new setting:** one line in `SETTING_DEFINITIONS` in `scripts/infra/config.js`, then read `hookContext.settings.<key>` where it applies.
- **A new hook step:** write a function `(hookContext) => ({ contexts: [...] } | { denyReason } | null)` in a service and add it to that event's list in `scripts/handlers/`.
- **A new hook event:** one file in `scripts/handlers/`, one line in the registry in `scripts/hook.js`, one entry in `hooks/hooks.json`.

## Known limits

- Capture is regex based. Paraphrased decisions can be missed; Claude can add them with the CLI, and the skill tells it to.
- A branch condition matches branch names that contain every word of the phrase ("the redesign" matches `feature/redesign`). Branches that already matched when the rule was saved are ignored.
- Version conditions read `package.json` only.
- `PreToolUse` context is used for scoped reminders. If a Claude Code build ignores it, set `PRE_TOOL_USE_CAN_CARRY_CONTEXT` to `false` in `scripts/infra/out.js` and the same text is delivered by `PostToolUse` instead.
