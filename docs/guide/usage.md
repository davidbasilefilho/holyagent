# Using HolyAgent

This guide covers everyday work with HolyAgent: what you can ask for, how a session runs, what settings setup configures in Claude Code, how to scope or undo changes, where task records live, and how to override defaults.

Four terms appear throughout the docs:

- The **root** is the main coding agent you talk to.
- A **specialist** is an agent the root brings in to do one focused task.
- An **Intent** is the saved record of your overall goal.
- An **Assignment** is the saved record of one specialist's task under that Intent.

## Install and update

Follow the setup guide for the coding agent you use:

- [Claude Code](../install/claude-code.md) (local and Anthropic cloud)
- [T3 Code with Pi](../install/t3-pi.md)
- [Native Codex](../install/codex-native.md)
- [Antigravity CLI (`agy`)](../install/antigravity.md)
- [Managed Codex Cloud](../install/codex-cloud.md) (experimental and untested)
- [Browser and desktop controls](setup-surfaces.md)

If you installed the npm `holyagent` CLI, these four commands handle most day-to-day maintenance:

| Command                    | What it does                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `holyagent setup`          | Opens the interactive setup screen for Pi, Claude Code, and Codex (alias: `install`) |
| `holyagent setup <target>` | Configures one host (`pi`, `claude`, `codex`, `agy`, or `t3-code`)                   |
| `holyagent doctor`         | Checks T3 Code, Pi, Bun, `ctx7`, and any enabled council members                     |
| `holyagent update`         | Updates the global CLI and Pi package together (`--version <0.x.y>`, `--dry-run`)    |

Every setup command supports `--dry-run` to preview changes without writing anything, and `--non-interactive` for scripts. For Pi-specific details, see [Using HolyAgent on Pi](pi.md) and [HolyAgent in T3 Code](t3-code.md).

## What to ask for

Talk to your agent normally. The root sizes each request before acting: small, low-risk changes happen right away without ceremony, while complex, risky, or parallel work brings in specialists and independent reviews.

- **Small fix or focused edit:** the root handles it directly and runs the right check.
- **Unexplained bug:** a debugging specialist isolates the root cause and fixes it. If you already reproduced the bug and know the fix, an implementation specialist handles it.
- **Codebase or documentation question:** read-only Explorers search your code, and Librarians look up external documentation and web sources.
- **Reviewing a branch or pull request:** independent code, security, testing, audit, or artifact reviewers inspect a committed range of changes.
- **Mechanical refactor:** a mechanical worker applies the pattern consistently across files, and an independent reviewer checks the result.
- **UI or visual work:** a visual worker builds the interface and captures screenshots of key states, an independent visual reviewer inspects those captures against HolyAgent's design skills, and the root verifies the final result.
- **Larger delivery:** parallel writers work on separate files in Git worktrees and land reviewed commits together in one pull request (stacking a second pull request only when it genuinely depends on an unmerged one).

If you send a follow-up request while work is already running, HolyAgent folds it into the ongoing work instead of discarding what is in progress.

## How a session works

For larger work, the root follows five steps:

1. **Record your goal.** Before making the first commit, push, pull request, or deploy, the root creates an Intent capturing your requirements—concrete numbers, conditions, exceptions, and reasons—as concise points rather than copied chat quotes.
2. **Break work into Assignments.** Each Assignment defines an objective, scope, constraints, owned files, and clear acceptance criteria (both blocking and advisory).
3. **Run independent tasks in parallel.** Specialists whose files do not overlap run at the same time (using an inline [workflow](../reference/cache-and-workflows.md) when the host supports it), while dependent or overlapping work waits its turn.
4. **Require concrete evidence.** Before accepting a specialist's work, the root checks that its report backs up every blocking criterion with concrete evidence such as command output or exact file and line references.
5. **Commit, review, verify, and push.** Commits go out under your identity via [`holyagent-cli vcs`](commit-authorship.md), reviewers check committed diffs, fixes get re-reviewed, checks pass once on the final code, and then the branch is pushed.

If a session resumes or compacts its context mid-task, the root checks open work and reconciles running specialists automatically (via [hooks](hooks.md) on Claude Code and Pi). It only marks a running Assignment as interrupted once it has confirmed the specialist is no longer running.

## User settings

In Claude Code, plugins cannot write your user preferences on their own. On your first session after installing the plugin, a session-start notice tells the root to run `/holyagent:setup` to fill in missing recommended settings without asking (installing the plugin opts you in). You can also run `holyagent setup claude` or `/holyagent:setup` yourself with `--dry-run`, `--scope`, or `--undo`.

Setup preserves any value you already configured, with one exception: a plain `holyagent setup claude` resets [the root's effort levels](#the-roots-effort-and-window) unless you pass `--keep-effort`. Report lines use `+` for added, `=` for already set, `~` for kept or informational notes, `-` for removed, and `!` for failures.

| Claude Code setting                                                                          | Value setup writes                                                              |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `attribution.commit`, `attribution.pr`                                                       | `""` (empty, so commits and PRs carry no AI trailers)                           |
| `attribution.sessionUrl`                                                                     | `false`                                                                         |
| `agent`                                                                                      | `holyagent:holyagent` (only when unset)                                         |
| `subagentPromptCacheTtl`                                                                     | `"1h"` (updates an older setup value; keeps any custom value you set)           |
| `autoCompactWindow`                                                                          | `400000`                                                                        |
| `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`                                                        | `"97"`                                                                          |
| `env.CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT`                                              | `"1"` (never written to shared `project` settings)                              |
| `modelSettings.claude-opus-5-6.effortLevel`                                                  | `"medium"` (reset on plain setup unless `--keep-effort` is passed)              |
| `modelSettings.claude-opus-5-5.effortLevel`, `modelSettings.claude-fable-5-2.effortLevel`    | `"high"` (reset on plain setup unless `--keep-effort` is passed)                |
| `modelSettings.claude-sonnet-5-6.effortLevel`, `modelSettings.claude-sonnet-5-5.effortLevel` | `"xhigh"` (reset on plain setup unless `--keep-effort` is passed)               |
| `extraKnownMarketplaces.holyagent`, `enabledPlugins["holyagent@holyagent"]`                  | GitHub `davidbasilefilho/holyagent`, `true` (cloud: only on `next`/`dev`/exact) |

### The root agent

Because Claude Code is retiring plugin-declared default agents, setup sets `agent: "holyagent:holyagent"` whenever `agent` is unset. Even before setup runs, the `session-start` hook points the main agent to HolyAgent's root rules.

### Context usage and time pauses

Setting `CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT` to `"1"` lets the root see live token usage so it can plan reads and save progress before compaction. Set it to `"0"` if you prefer to hide it. When five minutes or more pass between your replies, HolyAgent's `root-rules` hook also adds a one-line timestamp showing how long the pause lasted ([hooks](hooks.md#when-you-come-back-after-a-while)).

### The root's effort and window

Claude Code ignores the `effort` setting inside an agent file for the main conversation, so setup writes per-model `effortLevel` settings in `user` and `local` scopes (never into shared `project` settings).

- Change effort for a session anytime with `/effort`. To keep your custom effort settings across future setup runs, pass `--keep-effort` (session-start repairs and `doctor --fix` pass this automatically).
- Running a plain `holyagent setup claude` resets effort back to HolyAgent's recommended levels.
- Avoid setting `CLAUDE_CODE_EFFORT_LEVEL` globally, because it overrides every specialist's effort too and causes the plugin's `doctor` check to fail.

### The compaction window

Setup sets `autoCompactWindow` to `400000` and `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` to `"97"`, so Claude Code compacts around 367,000 tokens (matching Claude Code's Auto experiment observed on 2.1.337). Changes take effect on your next session.

- If your own settings override compaction above 400,000 (`modelSettings.<model>.autoCompactWindow`, `autoCompactEnabled: false`, or `CLAUDE_CODE_AUTO_COMPACT_WINDOW`), session start prints a reminder suggesting `/autocompact auto all`, or `holyagent setup claude --compaction keep` to silence the reminder.
- In shared `--scope project` settings, setup leaves compaction untouched unless you pass `--compaction apply` or `--compaction keep`.
- Any unchanged older `modelSettings["claude-opus-5-5"].autoCompactWindow: 450000` written by an earlier HolyAgent version is cleaned up automatically.

### Claude Code's git instructions and conversation history

- **Built-in git instructions:** Claude Code's own git instructions stay enabled by default. Where they conflict with HolyAgent's delivery habits (such as using `holyagent-cli vcs`, worktrees, or pull request templates), HolyAgent's rules win while keeping all git safety rules intact. Pass `--git-instructions apply` if you want setup to set `includeGitInstructions: false`, or `--git-instructions keep` to record keeping them on.
- **Conversation history:** Claude Code deletes local transcripts after 30 days. Setup asks once whether to keep them longer—recommending 180 days (`cleanupPeriodDays`)—so [hillclimbs](hillclimbs.md#learn-from-past-conversations) can learn from past sessions. Pass `--history-days <days>` directly if you prefer (never written to `project` scope or cloud sessions).
- **Telemetry:** setup asks three telemetry questions once, or accepts `--telemetry`, `--telemetry-remote`, and `--telemetry-autosync` ([choosing telemetry at setup](telemetry.md#choosing-at-setup)).

## Scope and undo

Pass `--scope user`, `--scope project`, or `--scope local` to `holyagent setup` and `holyagent doctor`:

| Scope            | Claude Code settings file               | Pi settings file            | Who it affects                     |
| ---------------- | --------------------------------------- | --------------------------- | ---------------------------------- |
| `user` (default) | `~/.claude/settings.json`               | `~/.pi/agent/settings.json` | You, across every project          |
| `project`        | `.claude/settings.json` (committed)     | `.pi/settings.json`         | Everyone who clones the repository |
| `local`          | `.claude/settings.local.json` (ignored) | `.pi/settings.json`         | You, in this repository only       |

To try HolyAgent inside a single repository without touching your global settings, install both the plugin and setup at `local` scope:

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install holyagent@holyagent --scope local
holyagent setup claude --scope local
```

When you omit `--scope`, `holyagent setup pi` and terminal `holyagent doctor` always default to `user`. `holyagent setup claude` and the plugin's doctor use `local` only if the current repository has an untracked `.claude/settings.local.json` that enables HolyAgent; otherwise they use `user`.

### Undo

To remove unchanged settings that setup added:

```sh
holyagent setup claude --undo --dry-run   # preview what will be removed
holyagent setup claude --undo             # remove recorded unchanged keys
```

Undo removes only keys that setup recorded adding and that still hold setup's value (plus the user-scope background telemetry job and any legacy setup-added `WebSearch` or `WebFetch` denies). Settings you edited yourself, `ctx7`, and Pi packages stay intact. Pass `--scope` if you are undoing a `project` or `local` setup.

## Turning an integration off

You can disable any integration (`claude`, `pi`, `codex`, or `agy`) and undo its recorded setup in one command:

```sh
holyagent settings set pi.enable false --dry-run
holyagent settings set pi.enable false
```

To turn it back on later, run `holyagent setup <integration>`. Shared items—the `holyagent` CLI, `ctx7`, your state branch, and your telemetry repository—stay untouched. For exact per-host details, see [What turning an integration off takes back](setup-surfaces.md#what-turning-an-integration-off-takes-back).

## Where your task records live

HolyAgent stores Intents, Assignments, and saved hillclimbs under `.holyagent/` in one of three **state modes**:

| Mode     | Where records live                                                                        |
| -------- | ----------------------------------------------------------------------------------------- |
| `local`  | Inside `.holyagent/` in your work tree, hidden via `.git/info/exclude` (default)          |
| `branch` | On a dedicated `holyagent/state` branch in a shared worktree across all clone worktrees   |
| `work`   | Inside `.holyagent/` in your work tree, committed alongside your code (repo-owner opt-in) |

Inspect or change the mode with `holyagent-cli state mode`, `state mode <branch|work|local>`, `state mode --choose`, and `state branch [name]`. In `branch` mode, sync changes with `holyagent-cli state sync` ([state files](state.md#carrying-the-state-branch)).

The active mode is chosen in this order: (1) your clone's Git config (`holyagent.stateMode` / `stateBranch`), (2) your global Git config for that remote URL, and (3) `vcs.stateMode` / `vcs.stateBranch` in `.holyagent/config.json` read strictly from `origin/HEAD` (never from an unmerged branch).

When you leave `branch` for `local` or `work`, the records go with you: `local` puts them in every work tree of the clone, `work` in the one you are in. HolyAgent refuses mode switches that would strand existing records (such as entering `branch` while `work` or `local` records exist, or switching to `local` while Git tracks `.holyagent/`). Files under `.holyagent/local/` are always kept out of Git. Because `branch` and `work` records may be public, HolyAgent keeps [personal facts](state.md#what-stays-out-of-shared-records) out of them and stores requests as points rather than chat quotes.

## Defaults and how to override them

HolyAgent comes with opinionated defaults (explained in [Decisions](../reference/decisions.md)), all of which you can change:

- **Root active by default:** gives every session the same workflow; install with `--scope local` to limit it to one repository.
- **Web tools stay enabled:** Claude Code's built-in `WebSearch` and `WebFetch` remain available to the root and specialists (except visual inspectors); setup never disables them.
- **Root thinks harder than specialists:** the root runs Opus 5.6 at `medium` (Opus 5.5 or Fable 5.2 at `high`, Sonnet at `xhigh`), while specialists run at `low`, on Sonnet for the `default` tier and on Opus for `heavy` ([routing](routing.md)).
- **400K compaction window:** keeps prompt-cache reread costs in check; override with `/autocompact`, `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, or `CLAUDE_CODE_DISABLE_1M_CONTEXT=1`.
- **Conventional branches, atomic commits, squash merges:** any convention written in your repository's `AGENTS.md`, `CLAUDE.md`, or `CONTRIBUTING` always wins over HolyAgent's defaults.
- **No AI attribution:** setup clears Claude Code's attribution keys, and `vcs commit` and `commit-msg` strip AI trailers ([commit authorship](commit-authorship.md)).
- **Daily cleanup:** in Claude Code, merged work trees that agents committed in and folders such as `node_modules` in ended sessions' scratch folders are removed once a day; `holyagent settings set leftovers.enable false` keeps them ([rules](hooks.md#the-daily-cleanup)).
- **1-hour specialist cache:** prevents 5-minute prompt caches from expiring during long test runs; pass `--subagent-cache-ttl 5m` if your commands always finish quickly ([cache and workflows](../reference/cache-and-workflows.md)).

## Run the root on Sonnet

If you prefer Claude Code's `opus` alias to run on Sonnet 5.6 (which also moves `heavy` specialists to Sonnet), add this to `~/.claude/settings.json` or `.claude/settings.local.json` and restart:

```json
{ "env": { "ANTHROPIC_DEFAULT_OPUS_MODEL": "claude-sonnet-5-6" } }
```

For just one session, run `/model sonnet`.

## claude.ai cloud sessions

In Anthropic's cloud sessions, add the setup line from [Claude Code in the cloud](../install/claude-code.md#the-environments-setup-script) so your settings are in place before Claude Code starts.

- **Keeping the session panel clean:** HolyAgent develops work branches in Git worktrees and leaves the platform-assigned main checkout (`claude/<name>`) untouched so the session panel stays clean. If that checkout ever switches away, `session-start` and `status` print the `git switch` command to restore it.
- **Branch push limits:** if the cloud proxy blocks pushing a non-`claude/*` branch, the root stops and asks whether to push to the assigned branch instead.

## Migrate legacy state

If you have older `.holyclaude/` or `.holycodex/` records, convert them into `.holyagent/` with:

```sh
holyagent-cli migrate --dry-run   # inspect what will be converted and check for blockers
holyagent-cli migrate             # convert atomically and verify by reading back
```

Migration requires no active running Assignments, no pending HolyCodex transactions, and no existing `.holyagent/` target files. Delete the old folders yourself once you have checked the result.

## Under the hood

- **Setup record file:** Claude Code setup records keys it adds in `CLAUDE_CONFIG_DIR/holyagent/setup-records.json` (else `~/.claude/holyagent/setup-records.json`, mode `0600`) so `--undo` only removes what setup wrote.
- **Scope safety:** symlinked `.claude` folders and suspicious `core.worktree` roots are refused when inferring local scope. In read-only `.git/config` sandboxes, `local` state mode still runs and reports `notPersisted`.
- **Agent commands:** the root calls [`holyagent-cli`](agent-cli-output.md) (or [native `holyagent_*` tools](native-tools.md) on Pi) to dispatch, record, close, and start Assignments.
