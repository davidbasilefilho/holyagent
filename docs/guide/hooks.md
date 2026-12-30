# Hooks

In Claude Code, HolyAgent runs three small programs at key moments of a session: when it starts, when you send a prompt, and when the main agent stops. Each one costs every session time, so there are no more than these. [HolyAgent's native program](components.md#the-native-program) answers most of them; the rest need [Bun](../install/requirements.md) on Claude Code's `PATH`.

| Hook                              | When it runs                                                          | What it does                                                                     |
| --------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [`session-start`](#session-start) | Session startup, resume, fork, clear, or compaction                   | Loads open work, setup notices, and root rules when the root agent is not active |
| [`root-rules`](#root-rules)       | When you send a prompt, and before the tools a specialist may not use | Delivers late rules, update notices, and pause timestamps; limits T3 specialists |
| [`stop-reminder`](#stop-reminder) | Main agent stops                                                      | Reminds the root of running specialists, unrecorded messages, or unsynced state  |

A tool call is blocked only when a T3 specialist uses a tool it may not, or when the main agent would [wait long in the foreground](#long-waits). Every hook has a 10-second timeout and exits quietly when nothing applies. A separate Git hook, [`commit-msg`](#commit-msg), checks plain `git commit` messages.

## `session-start`

When a session starts, resumes, clears, or compacts, `session-start` injects your open Intents (sorted by ship timing), running Assignments, and finished Assignments waiting for review. On resume or compaction, it also includes start times and the active Intent's requirements. In T3 Code it adds the rules for working there, except on resume, where the conversation still holds them.

- **Work from other sessions:** shows up to 5 open Intents from other sessions with their last activity time, noting parked Intents, Intents idle for 7+ days, and missing ship timings when `intents.requireShip` is enabled.
- **Notices:** warns about missing `ctx7`, incomplete setup or open setup questions, overridden compaction windows, unset state mode or an unfetched state branch, legacy `.holyclaude`/`.holycodex` folders, and available plugin updates.
- **Cloud sessions:** adds human commit-identity instructions, cloud setup failure reports, compaction-window notices, and warnings if the platform-assigned main checkout moved.
- **If the root agent is not active:** points the main agent to HolyAgent's root rules so the workflow still loads.

## `stop-reminder`

When the main agent finishes a turn while idle (no active background tasks or session crons), `stop-reminder` reminds the root of each of these at most every 30 minutes:

- Running Assignments started or touched by this session whose specialist was launched (excluding closed or parked Intents).
- Messages you sent since the session last updated its Intent.
- Unpushed `branch`-mode state commits when this session changed records.

In a T3 Code specialist thread, `stop-reminder` silently saves the specialist's final message so `assignment close --from-agent` can read it.

- **Pause a session:** the agent runs `holyagent-cli session pause` when you tell it to stop or wait. No reminder wakes the session until its next message, which ends the pause.
- **Snooze reminders for an Assignment:** `holyagent-cli assignment snooze <id> --stops <1..100> --user-answer <words>`.
- **Park an Intent until later:** `holyagent-cli intent park [id] --reason <text> --user-answer <words>` (resume with `intent resume [id]`).

## The daily cleanup

When an agent commits with `holyagent-cli vcs commit` in a linked work tree, the command notes that work tree in `~/.holyagent/leftovers/`. Once a day, `session-start` starts a cleanup in the background, on by default, that removes:

- such a work tree, once GitHub merged its pull request and nothing exists only there. Its branch stays.
- folders that tools make again, such as `node_modules`, in the scratch folders of ended sessions and in those merged work trees.

Nothing goes that changed in the last 3 days, and work trees in T3 Code's own folder (`~/.t3`) are left to T3 Code. `~/.holyagent/leftovers/log.jsonl` lists what was removed, and `holyagent settings set leftovers.enable false` turns the cleanup off ([every rule and limit](../../pkg/leftovers/README.md)). Without the native program, nothing is removed.

## `root-rules`

- **Late rule delivery:** in a cloud session, delivers the root rules once with your next prompt if `session-start` missed or arrived late.
- **T3 specialist threads:** injects specialist rules and blocks agent-launching, user-asking, and (for readers) file-editing tools.
- **Plugin update notice:** when you send a prompt after Claude Code updates the plugin in the background, warns once per update that restarting loads the new version.

### Long waits

Claude Code hands your message to the agent only when the running command ends. So before a Bash command that contains `sleep`, and no other, a small script (`scripts/wait-lock.sh`) refuses a wait of ten seconds or more, or of two or more in a loop, and tells the main agent to run it in the background. Specialists and runs without a person (`claude -p`) may wait. Pi has no command in the background, so nothing is refused there.

### When you come back after a while

When five minutes or more have passed since the last reply in your conversation, `root-rules` adds a single timestamp line showing the local time and how long you were away—for example: `Now 2026-12-27 14:33 (UTC-03:00) (3 hours 5 minutes since last reply).`

Inside T3 Code, `root-rules` also counts the answers of 400 characters or more that came without a visual since the last one that had it, and says so from the second on: `The last 3 longer answers in this thread had no visual.`

## `commit-msg`

A Git hook (`scripts/holyagent.js hook commit-msg <message-file>`) that strips AI attribution trailers and rejects agent or user phrasing on every plain `git commit` ([Commit authorship](commit-authorship.md#the-commit-msg-hook)).

## On other hosts

- **Pi:** HolyAgent's Pi extension handles session start, compaction, launch recording, workflow checks, stop reminders, pause timestamps, the count of longer answers without a visual in T3 Code, and update notices directly inside Pi ([Using HolyAgent on Pi](pi.md)).
- **Antigravity (`agy`):** installs `agy-session-start` (plus `agy-tool-gate` for T3 specialist threads); the root runs `holyagent-cli status` itself.

### Codex hooks

HolyAgent installs no Codex hooks because Codex requires manual `/hooks` approval. The root runs `holyagent-cli status` and `reconcile` itself; there is no stop reminder or update notice.

## Under the hood: how the hooks start

The hooks start with `sh scripts/start-hook.sh`, which runs the native program when it is ready and JavaScript otherwise. The program hands some cases to JavaScript: for `session-start`, those are cloud sessions, an unfinished setup or telemetry setup, and records that are damaged or must first be moved, renamed, or hidden from Git. The check before a tool starts with `sh scripts/specialist-lock.sh`, which ends at once outside a specialist's thread. Neither it nor `wait-lock.sh` starts Bun for the main agent.

JavaScript runs with `--no-env-file` and `empty-bunfig.toml`, which keep a repository's `.env` or `bunfig.toml` from altering hook behavior. `root-rules` has a small entry bundle of its own (`root-rules.js`), and [ahead-of-time builds](../maintain/aot-builds.md) start faster once downloaded.

To invoke the plugin's bundled agent CLI manually:

```sh
bun --no-env-file --config="<plugin>/scripts/empty-bunfig.toml" "<plugin>/scripts/holyagent-cli.js" <command>
```

- **Context budget:** `session-start` caps its output at 9,400 characters (below Claude Code's 10,000-character silent truncation), trimming other-session rows, long objectives, and requirements in order while reserving at least 1,000 characters for current status.
- **Session files:** `session-start` exports `holyagent-cli` and `holyagent` to `CLAUDE_ENV_FILE` and stores session markers in `holyagent-sessions-<uid>/` inside the OS temp directory (mode `0700`). A T3 or Pi specialist's launch is noted lock-free in `.holyagent/local/launches/<id>.json`, and snooze markers live under `.holyagent/local/reminders/`.
- **Missing Bun:** if `bun` is missing from Claude Code's `PATH`, the cases the native program hands to JavaScript fail with OS errors. Every hook run also appends one local [telemetry](telemetry.md) line.
