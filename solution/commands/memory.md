---
description: Show what never-say-it-twice remembers for this project, and why
argument-hint: "[--all | <record id>]"
allowed-tools: Bash(node:*)
---

Run the never-say-it-twice CLI and show the user its output as it is, without adding rules of your own:

- With no arguments: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" list`
- With `--all`: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" list --all`
- With a record id: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" show <id>`

Arguments given: $ARGUMENTS

After the output, say in one line where the full view lives: `.claude/nsit/MEMORY.md`. If any record says `why: MISSING`, offer to ask the user for the reason and store it with `update <id> --why "..."`.
