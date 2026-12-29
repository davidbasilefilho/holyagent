# Hooks

In Claude Code, HolyAgent runs small automatic hook programs at key moments in a session—for example when a session starts, when a specialist launches, before a `git push`, or when the main agent stops. [HolyAgent's native program](components.md#the-native-program) answers most of them; the rest need [Bun](../install/requirements.md) on Claude Code's `PATH`.

| Hook                                   | When it runs                                                  | What it does                                                                       |
| -------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [`session-start`](#session-start)      | Session startup, resume, clear, or compaction                 | Loads open work, setup notices, and root rules when the root agent is not active   |
| [`stop-reminder`](#stop-reminder)      | Main agent stops                                              | Reminds the root of running specialists, unrecorded messages, or unsynced state    |
| [`agent-launch`](#agent-launch)        | After `Agent` or T3 `delegate_task` runs                      | Records the launched specialist's id, tier, model, and effort                      |
| [`workflow`](#workflow)                | Before an inline `Workflow` runs                              | Auto-approves safe inline specialist scripts without prompting you every time      |
| [`push-check`](#push-check)            | Before `git push`                                             | Pauses once if the open GitHub PR has labels, auto-merge, or collaborator comments |
| [`root-rules`](#root-rules)            | When you send a prompt (and before tools in cloud/T3 threads) | Delivers late rules, update notices, pause timestamps, and T3 specialist guards    |
| [`work-tree`](#work-tree)              | After `git worktree add`                                      | Writes down the work tree, so the daily cleanup knows an agent made it             |
| [`cloud-child`](#child-cloud-sessions) | After remote Claude cloud session tools run                   | Tracks active child cloud sessions so `stop-reminder` waits for them               |

Only `push-check` (once per unchanged pull request state) and T3 specialist tool guards ever block a tool call. Every hook has a 10-second timeout and exits quietly when nothing applies. A separate Git hook, [`commit-msg`](#commit-msg), checks plain `git commit` messages.

## `session-start`

When a session starts, resumes, clears, or compacts, `session-start` injects your open Intents (sorted by ship timing), running Assignments, and finished Assignments waiting for review. On resume or compaction, it also includes start times and the active Intent's requirements.

- **Work from other sessions:** shows up to 5 open Intents from other sessions with their last activity time, noting parked Intents, Intents idle for 7+ days, and missing ship timings when `intents.requireShip` is enabled.
- **Notices:** warns about missing `ctx7`, incomplete setup or open setup questions, overridden compaction windows, unset state mode or an unfetched state branch, legacy `.holyclaude`/`.holycodex` folders, and available plugin updates.
- **Cloud sessions:** adds human commit-identity instructions, cloud setup failure reports, compaction-window notices, and warnings if the platform-assigned main checkout moved.
- **If the root agent is not active:** points the main agent to HolyAgent's root rules so the workflow still loads.

## `stop-reminder`

When the main agent finishes a turn while idle (no active background tasks, session crons, or live child cloud sessions), `stop-reminder` reminds the root—at most once per stop and at least 30 seconds apart—about:

- Running Assignments started or touched by this session (excluding closed or parked Intents).
- Messages you sent since the session last updated its Intent (at most every 30 minutes).
- Unpushed `branch`-mode state commits when this session changed records (at most every 30 minutes).

In a T3 Code specialist thread, `stop-reminder` silently saves the specialist's final message so `assignment close --from-agent` can read it.

- **Snooze reminders for an Assignment:** `holyagent-cli assignment snooze <id> --stops <1..100> --user-answer <words>`.
- **Park an Intent until later:** `holyagent-cli intent park [id] --reason <text> --user-answer <words>` (resume with `intent resume [id]`).

### Child cloud sessions

The `cloud-child` hook watches remote cloud session tools (`create_session`, `archive_session`, `get_session`, `list_sessions`) so `stop-reminder` stays quiet while a child cloud session is running (expiring once archived, completed, failed, or after 12 hours).

## `agent-launch`

Whenever the root launches an `Agent` or T3 `delegate_task` using a prompt from `assignment dispatch`, `agent-launch` records the launched specialist's id, tier, model, and effort, verifies the agent kind matches, and notes if the tier exceeds the dispatched tier without `assignment raise`. Workflow agents are recorded manually via `assignment record`.

## `workflow`

To avoid interrupting you with permission prompts for routine parallel specialist scripts, the `workflow` hook parses inline `Workflow` scripts without running them and auto-approves only when the script passes strict safety checks:

- Only inline `script` (and optional `args`) is passed—no `scriptPath`, saved workflow `name`, or `resumeFromRunId`.
- The script calls `agent()` at least once using only HolyAgent's ten base agents (`holyagent:<base-agent>`), and `export const meta` contains plain literals only.
- Only safe control flow, built-in helpers (`parallel`, `pipeline`, `phase`, `log`, `args`, `budget`, `JSON`, `Math`, `Number`, `Object`, `Array`, `Promise`), and bounded loops (`for` up to 1,000 iterations, nested up to 10,000; no `while`, `do`, or recursion; script up to 1M characters) are used.

If a script contains anything outside those bounds—or if the hook itself fails (`onFailure: "block"`)—Claude Code falls back to asking you as usual. Pi uses the same check for `SubagentWorkflow`.

## `push-check`

Before `git push` runs on a branch with an open GitHub pull request, `push-check` checks GitHub via `gh` (with an 8-second timeout). If the pull request has labels, auto-merge enabled, or recent comments from another collaborator (up to the last 3), the hook pauses the push once per session for that PR state so the agent reads them before pushing again. It stays silent on non-GitHub remotes, when `gh` is absent, or on timeouts.

## `work-tree`

After an agent's `git worktree add`, `work-tree` notes the new work tree in `~/.holyagent/leftovers/`. Once a day, `session-start` then starts a cleanup in the background, on by default, that removes:

- such a work tree, once GitHub merged its pull request and nothing exists only there. Its branch stays.
- folders that tools make again, such as `node_modules`, in the scratch folders of ended sessions and in those merged work trees.

Nothing goes that changed in the last 3 days, and work trees in T3 Code's own folder (`~/.t3`) are left to T3 Code. `~/.holyagent/leftovers/log.jsonl` lists what was removed, and `holyagent settings set leftovers.enable false` turns the cleanup off ([every rule and limit](../../pkg/leftovers/README.md)). Without the native program, nothing is removed.

## `root-rules`

- **Late rule delivery:** delivers the root rules once if `session-start` missed or arrived late in cloud sessions.
- **T3 specialist threads:** injects specialist rules and blocks agent-launching, user-asking, and (for readers) file-editing tools.
- **Plugin update notice:** when you send a prompt after Claude Code updates the plugin in the background, warns once per update that restarting loads the new version.

### When you come back after a while

When five minutes or more have passed since the last reply in your conversation, `root-rules` adds a single timestamp line showing the local time and how long you were away—for example: `Now 2026-12-27 14:33 (UTC-03:00) (3 hours 5 minutes since last reply).`

## `commit-msg`

A Git hook (`scripts/holyagent.js hook commit-msg <message-file>`) that strips AI attribution trailers and rejects agent or user phrasing on every plain `git commit` ([Commit authorship](commit-authorship.md#the-commit-msg-hook)).

## On other hosts

- **Pi:** HolyAgent's Pi extension handles session start, compaction, launch recording, workflow checks, stop reminders, pause timestamps, and update notices directly inside Pi ([Using HolyAgent on Pi](pi.md)).
- **Antigravity (`agy`):** installs `agy-session-start` (plus `agy-tool-gate` and `agy-stop` for T3 specialist threads); the root runs `holyagent-cli status` itself.

### Codex hooks

HolyAgent installs no Codex hooks because Codex requires manual `/hooks` approval. The root runs `holyagent-cli status` and `reconcile` itself; there is no stop reminder or update notice.

## Under the hood: how the hooks start

`session-start`, `root-rules`, `push-check`, `work-tree`, and `stop-reminder` start with `sh scripts/start-hook.sh`, which runs the native program when it is ready and JavaScript otherwise. The program hands some cases to JavaScript: for `session-start`, those are cloud sessions, an unfinished setup or telemetry setup, and records that are damaged or must first be moved, renamed, or hidden from Git. The check before each tool starts with `sh scripts/rules-gate.sh`, which ends at once outside a cloud session or a specialist's thread. Claude Code starts the other hooks with `bun` directly:

```text
bun --no-env-file --config=${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml ${CLAUDE_PLUGIN_ROOT}/scripts/<script>.js hook <name>
```

`--no-env-file` and `empty-bunfig.toml` keep a repository's `.env` or `bunfig.toml` from altering hook behavior. High-frequency hooks use small dedicated entry bundles (`root-rules.js`, `workflow-hook.js`), and [ahead-of-time builds](../maintain/aot-builds.md) of them start faster once downloaded.

To invoke the plugin's bundled agent CLI manually:

```sh
bun --no-env-file --config="<plugin>/scripts/empty-bunfig.toml" "<plugin>/scripts/holyagent-cli.js" <command>
```

- **Context budget:** `session-start` caps its output at 9,400 characters (below Claude Code's 10,000-character silent truncation), trimming other-session rows, long objectives, and requirements in order while reserving at least 1,000 characters for current status.
- **Session files:** `session-start` exports `holyagent-cli` and `holyagent` to `CLAUDE_ENV_FILE` and stores session markers in `holyagent-sessions-<uid>/` inside the OS temp directory (mode `0700`). `agent-launch` writes lock-free notes to `.holyagent/local/launches/<id>.json`, and snooze/cloud-child markers live under `.holyagent/local/reminders/`.
- **Missing Bun:** if `bun` is missing from Claude Code's `PATH`, the hooks that start with it fail with OS errors and `Workflow` blocks. Every hook run also appends one local [telemetry](telemetry.md) line.
