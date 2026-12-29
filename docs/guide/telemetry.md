# Telemetry

HolyAgent can keep a local performance log of its own commands and hooks—recording how fast they run and when they fail—and of what the sessions of your coding agents used, in a Git repository on your machine, completely outside your projects. Nothing ever leaves your machine unless you give it a Git remote, and automatic background syncing stays off until you turn it on.

## Quick reference

| What you want to do                     | Command                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------- |
| Check status, folder path, and sync job | `holyagent-cli telemetry`                                                  |
| View speed and failure report           | `holyagent-cli telemetry report [--top N] [--machine <id\|name>] [--json]` |
| View Claude Code, Pi and Codex tokens   | `holyagent-cli telemetry usage [--json]`                                   |
| Check startup context size              | `holyagent-cli telemetry context [--json]`                                 |
| Add your latest sessions now            | `holyagent-cli telemetry collect`                                          |
| Turn recording off                      | `holyagent settings set telemetry.enable false`                            |
| Share records with a Git remote         | `holyagent-cli telemetry remote <url>`                                     |
| Stop sharing with a remote              | `holyagent setup <claude\|pi\|codex> --telemetry-remote none`              |
| Sync records now                        | `holyagent-cli telemetry sync`                                             |
| Turn background sync on or off          | `holyagent settings set telemetry.autosync true` (or `false`)              |

## What gets recorded

Each time a HolyAgent hook or `holyagent-cli` command runs, HolyAgent appends one small line of JSON (taking about 0.1 ms and never affecting the command's outcome). Each line holds:

- When it ran (UTC timestamp) and how long it took in milliseconds.
- The command or hook name (for example `hook session-start`, `intent show`, or `unknown`), its exit code, and—if it failed—a short error label from HolyAgent's fixed list.
- Your HolyAgent version, which coding agent ran it (`claude`, `pi`, or `codex`), your operating system, and a random 12-character machine id.

No prompts, replies, command arguments, file paths, hostnames, usernames, environment variables, or command output are ever recorded. The `holyagent` setup CLI and Pi's in-process hooks are not recorded; Codex records only `holyagent-cli` calls.

### Your sessions

With background sync on, HolyAgent also reads the transcripts of Claude Code, Pi, Codex, and Antigravity (`agy`) on this machine (subagents included) before each sync, and writes one record and one readable page per session, plus pages for the month, the machine, and all your machines together. `holyagent-cli telemetry collect` does the same whenever you like, without sending anything. Sessions of an agent whose telemetry is off are not read, and those of every other one are read once, into one telemetry folder, whichever agent the job or the command was started from.

A session record holds only numbers, times, and names from fixed lists:

- Prompts, model requests, tokens by type, and what they would cost at API prices, per model and per day.
- How long prompts, tools, hooks, and subagents took, as far as the transcript tells.
- How many tools of each kind (`shell`, `edit`, `mcp`, ...), subagents of each type, compactions, and interruptions there were.
- The start and end time, the versions of HolyAgent and the coding agent, the operating system, your machine id, and a hash that stands for the session id.

No prompt, reply, command, path, project, branch, server, or person's name is ever written. A tool, model, or agent that is not on HolyAgent's lists is counted as `other`.

Reading runs at the lowest priority and only looks at sessions that changed. It needs HolyAgent's own program for your system (Linux x64 or macOS arm64), which the Claude Code plugin downloads at the start of a session; without it, no session is read and the command says so. Files over 128 MB are left out.

The agents do not all write down the same things. What one does not tell is missing from its records, not zero:

|                             | Claude Code                 | Pi                          | Codex             | Antigravity                                 |
| --------------------------- | --------------------------- | --------------------------- | ----------------- | ------------------------------------------- |
| Time of a prompt            | Until the last thing it did | Until the last thing it did | Measured by Codex | Until its last step began, in whole seconds |
| Time to the first token     | –                           | –                           | Yes               | –                                           |
| Time of tools               | Yes                         | Yes                         | Yes               | –                                           |
| Time of hooks               | Yes, of those it tells      | –                           | –                 | –                                           |
| Version of the agent        | Yes                         | –                           | Yes               | –                                           |
| Tokens written to the cache | Yes                         | Yes                         | Newer versions    | Part of the uncached input                  |

Three things to know: Codex compresses its older sessions and moves archived ones to another folder, and neither is read there, though a record that was made before stays; Pi sessions in a folder of your own choosing (`--session-dir`) are not found; and Google's models have no price in HolyAgent's list, so they count as unpriced.

To get the same files for one folder of transcripts, apart from your telemetry and with no Git or network, name both folders, and the agent (`pi`, `codex`, or `agy`) when it is not Claude Code:

```sh
holyagent-cli telemetry collect --from <sessions> --to <folder> --host <agent>
```

## Turning recording off and deleting records

To turn recording off across all agents, or for one agent at a time, update your user settings:

```sh
holyagent settings set telemetry.enable false        # all agents
holyagent settings set claude.telemetry.enable false # Claude Code only (or pi / codex / agy)
```

You can also run `holyagent-cli telemetry off --user-answer "<your confirmation>"` (or `on`), which updates the same setting. A project's `.holyagent/config.json` cannot change your telemetry settings. Off means off everywhere, including in a directory that keeps [its own records](#per-directory-holyagent-telemetry).

### With an environment variable

Setting `HOLYAGENT_TELEMETRY=off` (case-insensitive) stops both recording and syncing for any process that sees it. To reliably stop the background sync job across sessions, use `holyagent settings set telemetry.autosync false` as well.

### Deleting your records

Deleting the folder printed by `holyagent-cli telemetry` removes only that one agent's local records. Keep the rest in mind if you want to wipe everything:

- **One folder per agent:** Claude Code, Pi, and Codex each keep their own separate telemetry folder.
- **Per-directory folders:** any `.holyagent-telemetry` folders you created or cloned are separate.
- **Shared metadata:** your random machine id and saved remote URL live in `~/.holyagent/telemetry/`.
- **Synced copies:** records already pushed stay on your Git remote. Deleting them only on the remote does not last, because the next sync will push your machine's local copy right back. To remove synced records for good, delete both your local copy and the copy on the remote.

## Choosing at setup

Interactive `holyagent setup` (for Claude Code, Pi, and Codex) asks three telemetry questions once:

1. Whether to record performance locally (recommended: yes).
2. Where to share the records—nowhere (recommended), a new private GitHub repository, or a Git repository you already have.
3. If you chose a remote, whether to sync automatically in the background every 30 minutes (recommended: yes).

### Reusing an existing repository

If `gh` is signed in to `github.com`, setup checks whether your account already has a private `holyagent-telemetry` repository. If it already holds records from another machine, setup offers a single confirmation to reuse it. A public repository is never offered.

### Passing choices with flags

For scripts or non-interactive setup, pass your choices directly:

```sh
holyagent setup claude --telemetry true --telemetry-remote create --telemetry-autosync true
```

`--telemetry-remote` accepts `create` (creates a private `holyagent-telemetry` repository with `gh`, never public), a repository URL, or `none`.

To stop sharing later, run setup for that agent with `--telemetry-remote none` (for example `holyagent setup claude --telemetry-remote none`). That removes the remote from that agent's repository—and from any other agent on the same machine that adopted the same remote—and forgets the saved URL. Your local records stay on your machine, and anything already pushed stays on the remote.

### Asking once per environment

In cloud containers (which reset on every new session), `/holyagent:setup` writes your choices as flags on the environment's setup script line, always using the repository URL rather than `create`. The container still needs Git push credentials for that remote to sync.

## Sharing between machines and background sync

To combine records across machines, point each machine to the same private Git repository:

```sh
holyagent-cli telemetry remote <url>
holyagent-cli telemetry sync
```

- **Accepted URLs:** `https://host/path` (without embedded credentials, query strings, or fragments), `ssh://[user@]host[:port]/path`, or `user@host:path`. Local paths and `file://`, `http://`, `git://`, or `ext::` URLs are refused.
- **Stop sharing:** run `holyagent setup <claude|pi|codex> --telemetry-remote none`. This removes the remote and forgets the saved URL, while leaving local records on your machine and already-pushed records on the remote.
- **Protected `main` branch:** if your remote rejects direct pushes to `main`, sync pushes a `machines/<id>` branch (with `-pi` or `-codex` for Pi and Codex) and opens or reuses a GitHub pull request via `gh`. Merge one agent's pull request at a time; later syncs resolve conflicts automatically.
- **Commit author:** synced commits use your configured Git `user.name` and `user.email`, falling back to `HolyAgent telemetry` if unset or set to an agent identity.

### Background sync

Once you have a remote configured, you can let one background job sync the records of all your agents (Claude Code, Pi, and Codex) automatically every 30 minutes. It adds [your latest sessions](#your-sessions) first:

```sh
holyagent settings set telemetry.autosync true   # turn background sync on
holyagent settings set telemetry.autosync false  # turn background sync off
```

To change how often it runs, set `telemetry.syncInterval` to an allowed number of minutes (`1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720`, or `1440`; default `30`). Running `holyagent setup <target>` or `holyagent-cli telemetry register` updates the scheduled job, and `holyagent setup <target> --undo` removes it.

In cloud containers (which have no system scheduler), records sync automatically at the end of a turn (at most once per minute) and in a background loop while the container stays alive.

**If `holyagent-cli telemetry` prints `launcher refused` on its `schedule` line:** the background job skipped running because a file or parent folder it checks is owned by someone else or writable by other users or a shared group. Make the named files (and their parent folders up to your home directory) owned by and writable only by you—for example, run `chmod g-w` (or `chmod go-w`) on them. Once fixed, the warning clears on the next successful sync.

## Machines and per-directory telemetry

### Naming your machine

Every machine gets one shared 12-character id stored in `~/.holyagent/telemetry/machine.json` and used across Claude Code, Pi, and Codex. Give it a readable label so reports are easier to read:

```sh
holyagent settings set telemetry.machineName "work laptop"
```

Labels may be up to 40 characters (letters, digits, spaces, `.`, `_`, `-`, starting with a letter or digit) and are visible to anyone who reads your telemetry remote. Keep `~/.holyagent/telemetry/` out of synced dotfiles so two machines do not end up sharing the same id.

### Per-directory `.holyagent-telemetry`

If a directory contains a real folder (not a symlink) named `.holyagent-telemetry`, HolyAgent records every run whose working directory is inside or below that directory directly into `.holyagent-telemetry`. This is used for isolated measurements such as the [frontend benchmark](../maintain/benchmark.md#telemetry-of-a-run).

The folder only decides where the records go. If you turned recording off, nothing is recorded there either, even in a cloned repository that already contains the folder. Nothing is ever synced from it, and your personal telemetry folder is never touched.

## Reports, token usage, and context size

- **`holyagent-cli telemetry report`:** summarizes median (p50) and p95 latencies for your slowest commands and hooks, failures by exit code, version comparisons, and per-machine breakdowns (separating wrapper commands such as `lease run`).
- **`holyagent-cli telemetry usage`:** totals token usage (input, cache read, cache write, and output), turns, averages, and media from your local Claude Code (`~/.claude/projects`), Pi (`~/.pi/agent/sessions`), and Codex (`~/.codex/sessions`) session transcripts, without double-counting copies. Antigravity is not counted there.
- **`holyagent-cli telemetry context`:** measures how much startup instruction text HolyAgent injects per host and model family against each host's context budget (characters for Claude Code and Pi; bytes against Codex's 32 KiB `project_doc_max_bytes`).

## How it works under the hood

These details matter mainly if you are auditing, troubleshooting, or contributing to telemetry:

- **Storage folders:** Claude Code stores its telemetry repository in `${CLAUDE_PLUGIN_DATA}/telemetry` (falling back to `~/.claude/plugins/data/holyagent/telemetry`), Pi in `~/.pi/agent/holyagent/telemetry`, and Codex in `~/.codex/holyagent/telemetry`.
- **Background launcher:** `Bun.cron` registers one job (`holyagent-telemetry-sync`) running `~/.holyagent/telemetry/sync.ts`. On each tick it locates the newest installed HolyAgent CLI under your account's real home (`~/.claude`, `~/.pi/agent`, `~/.bun`, or the saved `cli` path in `schedule.json`) and verifies that the launcher, `schedule.json`, the CLI folder (up to 2,000 files), and all parent folders up to your home are non-symlinks owned by your account and not writable by others or a shared group before running `telemetry scheduled`.
- **Repository layout:** each machine writes under `<machine id>/` (`meta.json`, `<UTC day>.jsonl`, and `sessions/<YYYY-MM>/` plus generated `README.md` and `summary.json`; see [Telemetry v2](../maintain/telemetry-v2.md)). Pre-0.5.3 `events/<machine id>/` folders migrate automatically on the first sync, and pre-0.4.5 flat `events/` files appear as `legacy`. Upgrade all machines sharing a remote together.
- **Safety caps:** sync enforces repository limits (40,000 files or 256 MiB per machine; 100,000 files or 1 GiB total), refuses symlinks, submodules, and unexpected paths, preserves every local line on merge conflicts, and cleans up stale Git locks older than one hour or interrupted merges automatically. `telemetry report` skips lines over 4,096 characters, files over 16 MiB, more than 20,000 files, or more than 256 MiB total, and never follows symlinks.
- **What was read:** which sessions were read, and which one a copied message belongs to, is kept as hashes in `.git/holyagent-collect` of the telemetry repository and never sent. Deleting that folder makes the next run read everything again, with the same result.
- **Error tags:** failed runs record only error names listed in `pkg/runtime/src/telemetry/errors.ts`, mapping any unlisted error to a placeholder.
