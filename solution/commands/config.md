---
description: List or change never-say-it-twice settings for this project
argument-hint: "list | get <key> | set <key> <value> | reset [key]"
allowed-tools: Bash(node:*)
---

Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/cli.js" config $ARGUMENTS` (use `config list` when no arguments were given) and show the user the output as it is. Add no logic of your own: the CLI validates values and refuses bad ones.

Settings are saved in `.claude/nsit/config.json`, which is meant to be committed. Environment variables named `NSIT_<KEY>` (for example `NSIT_ENFORCE=off`) override the file.
