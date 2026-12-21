# Settings

`holyagent settings` reads and changes HolyAgent's own settings, the keys of `~/.holyagent/config.json` (your user file) and `.holyagent/config.json` (the project's). Integration-owned files (Claude Code's `settings.json`, Pi's `settings.json`, T3 Code's settings) belong to those tools and to `holyagent setup`; this command does not touch them.

The same command exists on both CLIs:

- `holyagent settings` is for you. In a terminal with colour it prints a styled, aligned view; with `--no-tui`, `NO_COLOR`, a pipe or `CI` it prints the same text plain.
- `holyagent-cli settings` is for the agent. It returns TOON records (the engine's usual output, see [agent-cli-output.md](agent-cli-output.md)).

| Command                                          | Effect                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `settings`                                       | The groups of settings with their key counts                                                                       |
| `settings list` or `settings ls [group\|prefix]` | Every key by group with its effective value, its source and a one-line description; `ls telemetry` lists one group |
| `settings get <key>`                             | One key: effective value, source, type, default, overrides, description                                            |
| `settings set <key> <value> [--project]`         | Change a key in your user file, or in the project's file with `--project`                                          |
| `settings unset <key> [--project]`               | Remove a key from that file, so the next layer or the default applies again                                        |
| `settings help`                                  | Usage, the precedence rules and every group and key                                                                |

`list` and `get` take `--integration claude\|pi\|codex`; without it they use the integration the command runs under (`HOLYAGENT_HOST`, which the Claude plugin and the Pi extension set, and `setup codex` sets for the commands Codex runs) and, with none, show the shared values and list each integration's override.

## Keys and groups

A key is a dotted path into the config. The command derives the list, each key's type and its allowed values from the config schema (`packages/core/src/config/schema.ts`), so a key added there is a key here; a test fails for a key without a description or a group. The groups ("menus") are the first word of a key:

| Group       | Holds                                                                                                                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `general`   | `releaseChannel` (unset), the release the cloud setup lines run as root: `latest` (the default), `dev` or an exact version ([install/claude-code.md](../install/claude-code.md#the-release-channel)); only the user file decides it |
| `telemetry` | `telemetry.enable` (default `true`), `telemetry.autosync` (default `false`, opt-in), `telemetry.syncInterval` (minutes, default `30`) and `telemetry.machineName` (unset), shared by every integration                              |
| `claude`    | `claude.enable` (default `true`; `false` takes back what setup recorded, [usage.md](usage.md#turning-an-integration-off)) and Claude Code's telemetry overrides of the shared keys                                                  |
| `pi`        | `pi.enable` (`false` takes back what setup recorded), `pi.provider(s)`, `pi.profile`, `pi.routes.*`, `pi.features.*`, `pi.codemode.*`, `pi.t3.*`, `pi.autoReview.*` and Pi's overrides                                              |
| `codex`     | `codex.enable` (default `true`; `false` takes back what setup recorded) and Codex's telemetry overrides of the shared keys                                                                                                          |
| `vcs`       | `vcs.allowWords`, `vcs.stateMode`, `vcs.stateBranch`                                                                                                                                                                                |
| `intents`   | `intents.requireShip` (default `false`): whether `intent create` needs a ship timing and `status` marks open Intents without one ([state.md](state.md))                                                                             |
| `routing`   | The routing evidence and declared model candidates (`routing.candidates`, `routing.benchmarks`, ... take JSON)                                                                                                                      |

There is no key outside a group today: the shared settings live in their own group (`telemetry`). The full list collapses `pi.routes.*` (one row per role and field) to a single line; `settings ls pi.routes` expands it. `vcs.api` is accepted in a file for older installs and not listed.

Values are read by type: booleans as `true` or `false`; numbers as whole numbers inside the allowed range; enums as one of the listed words (a word setting that can be switched off, such as `pi.features.web`, also takes `false`); lists as comma-separated words or a JSON array; structured settings as JSON.

## Where a value comes from

1. The project's `.holyagent/config.json` wins over your user file, key by key, and the default fills the rest. `get` and `list` print the source: `default`, `user` or `project`.
2. Settings that only your user file decides ignore a project value: `telemetry.*`, each integration's `telemetry` override, and auto-review (`pi.features.autoReview`, `pi.autoReview.*`). A setting you switched off for good in your user file (`pi.enable`, `pi.features.computerUse`, `pi.features.web` as `false`, `pi.t3.deviceAccess`) cannot be turned on by the project; a project can still turn `pi.enable` false for itself. `set --project` refuses both with a hint instead of writing a value that would be ignored.
3. **An integration's override wins for that integration.** Where an integration section holds a shared key (`claude.telemetry.enable` over `telemetry.enable`), the override applies when that integration is the one in use. `get` then names the key it came from, for example `user, from claude.telemetry.enable`.

## Safety

- `set` and `unset` decode the resulting file with the config's strict schema (unknown keys and invalid values refused) and its merge with the other file before anything is written, then replace the file atomically, only while the file still has the text the change was computed from (a change made meanwhile, by an editor or another command, is read again and kept). A refused change leaves the file as it was. Text from a config file is shown with control characters escaped (`\u{1b}`), so a project file cannot drive your terminal through `get` or `list`. A project file that is, or sits below, a symlink is refused.
- `holyagent-cli settings set` can change any key. The rule is in the agent's instructions and in the command's help: **a coding agent must have the user's permission before it changes a setting.** Reading needs none. The agent CLI makes the agent quote that permission: `set` and `unset` are refused without `--user-answer "<the user's words>"`, the way `intent snooze` is, and the result shows the answer. `telemetry on` and `telemetry off` change `telemetry.enable`, so the agent CLI asks the same of them. A dry run writes nothing and needs none, and `holyagent settings`, which you run yourself, never asks (it shows an answer you pass). The words are the agent's claim; the command does not check them. Precedence still decides which file a value takes effect from.

## Telemetry keys

`telemetry.enable` governs recording: a run is recorded only when the effective value for its integration is true, the `HOLYAGENT_TELEMETRY=off` environment variable is not set and the `off` marker an older `telemetry off` left is absent. `holyagent-cli telemetry on|off` now writes this setting (the integration's own override when your file sets one, else the shared key); `telemetry on` also removes an old marker. While a marker is there `settings get` and `list` show `telemetry.enable` as `false` with the marker as the source, and `settings set telemetry.enable true` removes it. See [telemetry.md](telemetry.md).

`telemetry.autosync` is the opt-in for the background sync of recorded runs with the telemetry remote. It is `false` by default: the sync starts in the background only when the effective value for the integration in use is true (`claude.telemetry.autosync` over `telemetry.autosync`, and so on). It runs as one scheduled job per machine, registered with `Bun.cron` and independent of sessions, and a cloud container also syncs at the end of each turn (see [telemetry.md](telemetry.md#background-sync)).

`telemetry.syncInterval` sets how often that job runs, in minutes (default `30`). It accepts only periods the scheduler fires evenly on every system (1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720 or 1440) and refuses any other value; a changed value takes effect at the next setup or sync, which registers the job again. Only your user file sets it. `holyagent telemetry sync` works whatever its value. Anyone who relied on the automatic push after `telemetry remote` now turns it on with `holyagent settings set telemetry.autosync true`; `telemetry remote` prints that hint while it is off.

`telemetry.machineName` is a readable name for this machine in the shared telemetry repository, so a report can tell a laptop from a desktop. It is optional and unset by default, and the machine is then known by its short random id. It holds letters, digits, space and `._-` (at most 40 characters, starting with a letter or digit) and must not look like a credential (an API key's prefix, a long run of letters and digits); another value is refused. It names the machine, not an integration, so no integration overrides it, and it never defaults to the host name or the user name. Claude Code, Pi and Codex on one computer are the one machine it names: they record under one id, kept beside your user config (see [telemetry.md](telemetry.md#machines)). The name is written to the telemetry repository (and so to the remote) at the next sync; choose one you are willing to share with whoever can read that remote. See [telemetry.md](telemetry.md#machines).
