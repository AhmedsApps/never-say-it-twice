---
name: project-memory
description: Use when the user states a convention, decision, correction or restriction for this project ("we use X", "never touch Y", "from now on...", "leave Z alone until..."), when a never-say-it-twice receipt says a reason or scope is missing or wrong, or when the user asks what the project memory holds.
---

# Project memory (never-say-it-twice)

The never-say-it-twice hooks already capture most decisions from chat on their own and answer with a receipt line that starts with `nsit saved`. Use this skill to fix what the regex capture got wrong or missed. Every command below prints what it stored.

The CLI lives at `${CLAUDE_PLUGIN_ROOT}/scripts/cli.js`. Receipts print the same command with the absolute path filled in; prefer copying that one. Run it from the project folder.

## When a receipt says `why: MISSING`

Ask the user why in one short question, or take the reason from the conversation if it is already clear, then:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" update <id> --why "the reason, in the user's words"
```

## When the scope is wrong

Scopes are project-relative globs with forward slashes. A folder is `folder/**`.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" update <id> --scope "src/api/**,src/server/**"
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" update <id> --global
```

## When the user stated a rule the hooks did not catch

Paraphrased decisions slip past the capture. Add them yourself, with the reason and, if it ends, the condition:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" add "Do not edit src/legacy/**" --why "the redesign rewrites it" --scope "src/legacy/**" --until "the redesign branch is merged"
```

`--kind` is `rule` (default), `decision`, `lesson` (how the project really works) or `fact`.

## When a rule no longer applies, or was wrong

Ask the user first. Then:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" expire <id> --reason "what changed"
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" forget <id>
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" unblock <id>
```

`expire` ends a rule whose condition is met, `forget` retires a record that was captured by mistake, and `unblock` keeps the reminder but stops the block. Never run these to get past a block on your own: a block means the user asked for this rule.

## Seeing what is stored

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" list
node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" show <id>
```

The readable view is `.claude/nsit/MEMORY.md`; the data is `.claude/nsit/memory.json`. Do not edit either by hand: the hooks regenerate MEMORY.md and the block between `<!-- nsit:begin -->` and `<!-- nsit:end -->` in CLAUDE.md.

## Proposed CLAUDE.md edits

At session start the plugin may print `nsit proposes a CLAUDE.md edit: line N ...`. Show the proposal to the user and apply it with Edit only if they accept. Never edit lines outside the managed block without asking.
