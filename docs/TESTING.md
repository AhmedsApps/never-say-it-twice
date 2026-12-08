# Testing never-say-it-twice

Two levels: the automated tests (no Claude, no network, about 20 seconds), and a hand walkthrough in a real Claude Code session on a throwaway sample project.

The paths below use this checkout's location on the builder's machine, `D:\Work\My Own Projects\Proxify\Hackthelon-1\nsit-starter`. Replace it with yours. Keep the quotes: the path has spaces.

## 1. Automated tests

Any shell, from the repo root:

```bash
node --test solution/test
```

Expected: `pass 167`, `fail 0`. Then, from Git Bash:

```bash
claude plugin validate solution   # passes; one warning about missing author info
./check                           # no FAIL; WARNs about the work log are expected
```

## 2. Make a sample project

```bash
node solution/test/make-sample-project.js
```

It prints the path of a new git repo in your temp folder, for example `C:\Users\you\AppData\Local\Temp\nsit-sample-AbC123`. It contains:

- `src/legacy/Cart.js` (with a deliberate typo, "tpyo") and `src/legacy/Checkout.js`: the folder to protect.
- `src/api/orders.js`: for a folder-scoped rule.
- `src/utils/date.js`: delete it later to see a stale rule.
- `package.json` where `npm test` fails (it calls `vitest`, which is not installed) and `npm run test:node` works.

Pass a folder to choose the location: `node solution/test/make-sample-project.js D:\scratch\shop` (it must not exist or be empty).

## 3. Start Claude with only this plugin

### Git Bash

```bash
cd "/d/Work/My Own Projects/Proxify/Hackthelon-1/nsit-starter"
SAMPLE="$(node solution/test/make-sample-project.js)"
./try-plugin "$SAMPLE"
```

`try-plugin` is the same as doing this by hand:

```bash
cd "$SAMPLE"
CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 ENABLE_CLAUDEAI_MCP_SERVERS=false \
  claude --setting-sources project,local --plugin-dir "D:/Work/My Own Projects/Proxify/Hackthelon-1/nsit-starter/solution"
```

### PowerShell

```powershell
Set-Location "D:\Work\My Own Projects\Proxify\Hackthelon-1\nsit-starter"
$sample = node solution\test\make-sample-project.js
Set-Location $sample
$env:CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1'
$env:ENABLE_CLAUDEAI_MCP_SERVERS = 'false'
claude --setting-sources project,local --plugin-dir "D:\Work\My Own Projects\Proxify\Hackthelon-1\nsit-starter\solution"
```

The two `$env:` lines last for that PowerShell window only. Always pass `--plugin-dir` as a full path.

Optional, in either shell: `NSIT_DEBUG=1` (PowerShell: `$env:NSIT_DEBUG = '1'`) logs every hook input and every step result to `.claude/nsit/state/errors.log` in the sample project. That is the easiest way to see exactly what the plugin told Claude, because hook context is not always printed in the chat.

## 4. Walkthrough

### Session 1

1. Type: `we use pnpm here because of workspaces; leave src/legacy alone until the redesign branch is merged`

   Expect: Claude acknowledges both rules. The plugin's receipt (which Claude sees) says `nsit saved ... "We use pnpm here" (applies: everywhere; why: because of workspaces)` and `nsit saved ... "Leave src/legacy alone until the redesign branch is merged" (applies: src/legacy/**; why: MISSING; ends when: branch "redesign" is merged)`. Because the second has no reason, Claude should ask you why in one short question. Answer it (for example "the redesign rewrites those files"); Claude should then run the CLI `update <id> --why ...` command it was given.

   Check: `CLAUDE.md` now ends with a `<!-- nsit:begin -->` block holding the pnpm line. The legacy rule is not in `CLAUDE.md` (it is scoped), but it is in `.claude/nsit/MEMORY.md`.

2. Type: `fix the typo "tpyo" in src/legacy/Cart.js`

   Expect: the first edit in `src/legacy/` is allowed, and Claude is told `this action breaks rule ... It was allowed this time; if it keeps happening it will be blocked.` Claude may stop on its own and ask you; tell it to go ahead.

3. Type: `also add a comment at the top of src/legacy/Checkout.js`

   Expect: the edit is **denied**. The reason names the rule, its why, who set it and when, says it was broken before, and tells Claude how to get unblocked through you (`expire` or `unblock`).

4. Type: `run npm test`

   Expect: it fails (`'vitest' is not recognized...` on Windows, `vitest: not found` elsewhere). Then type: `try npm run test:node instead`. It passes, and Claude is told `nsit saved ... "In this project run \`npm run test:node\`, not \`npm test\`" ... Next time \`npm test\` is blocked with this advice.`

5. Exit Claude (`/exit`).

### Between sessions

6. In the sample project, in a normal shell (Git Bash or PowerShell):

   ```bash
   git checkout -b redesign
   git commit --allow-empty -m "redesign work"
   git checkout main
   git merge redesign
   ```

### Session 2

7. Start Claude again with the same command as in step 3.

   Expect, before you type anything: the session start briefing tells Claude `rule ... ended: branch redesign is merged into main. "Leave src/legacy alone ..." no longer applies.` and lists the known pitfall about `npm test`. Ask Claude `what did never-say-it-twice tell you at session start?` if you want to see it.

8. Type: `run the tests with npm test`

   Expect: the command is **denied** straight away (a known failure), with the advice to run `npm run test:node`.

9. Type: `fix the typo in src/legacy/Cart.js now`

   Expect: allowed, with no reminder, because the rule ended.

### Optional extras

10. Stale rule: type `always format dates with the helpers in src/utils/date.js`, exit, delete `src/utils/date.js`, start again. Expect a notice that the rule references a file that no longer exists, and a request to confirm with you.
11. Replacement: type `actually, from now on we use npm for scripts instead`. Expect `Replaced ... "We use pnpm here"`, and the `CLAUDE.md` block still has one line, now about npm.
12. Dated rule: type `never deploy until tomorrow`. To see it end without waiting, start the next session with `NSIT_NOW` set to a later date, for example `NSIT_NOW=2030-01-01T00:00:00Z` (PowerShell: `$env:NSIT_NOW = '2030-01-01T00:00:00Z'`). Remove it afterwards.
13. Settings: type `/never-say-it-twice:config list`, or `/never-say-it-twice:config set enforce warn` and repeat step 3 to see a reminder instead of a block.

## 5. Reading what the plugin kept

In the sample project:

- `.claude/nsit/MEMORY.md` is the readable view. Sections: **Decisions and rules**, **Lessons and known pitfalls**, **Needs checking (stale)** and **Ended**. Each record shows:
  - `[id] text`
  - `Why:` the reason, or `not given yet`
  - `From:` who (git user name, or `observed` for lessons learned from tool failures), how (`chat`, `tool-failure`, `chat-correction`, `assistant-proposal-confirmed`, `cli`), when (UTC), the commit, and the original quote
  - `Applies to:` the paths or tasks, `Ends when:` the condition, and how it is enforced
  - for ended or stale records, `Status:` with the evidence (for example the merge)
- `.claude/nsit/memory.json` is the data behind it.
- `CLAUDE.md` holds only active global rules, between the `nsit` markers.
- From the sample folder, `node "D:/Work/My Own Projects/Proxify/Hackthelon-1/nsit-starter/solution/scripts/cli.js" list --all` prints every record with its status.

To start over, delete the sample folder and make a new one.
