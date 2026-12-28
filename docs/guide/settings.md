# Settings

`holyagent settings` shows and changes HolyAgent's own settings. They live in two files: `~/.holyagent/config.json`, which is yours, and `.holyagent/config.json`, which belongs to the project.

```sh
holyagent settings list telemetry                  # the keys of one group, with their values
holyagent settings get telemetry.enable            # one key: value, source, type, default
holyagent settings set telemetry.enable false      # change it in your file
holyagent settings unset telemetry.enable          # remove it, so the default applies again
```

| Command                                              | Effect                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| `settings`                                           | The groups of settings, with how many keys each has                   |
| `settings list` or `settings ls [group\|prefix]`     | Every key with its value, where the value comes from and what it does |
| `settings get <key>`                                 | One key in full, with any overrides                                   |
| `settings set <key> <value> [--scope user\|project]` | Change a key in your file, or in the project's with `--scope project` |
| `settings unset <key> [--scope user\|project]`       | Remove a key from that file, so the next layer or the default applies |
| `settings help`                                      | How to use the command, which file wins, and every group and key      |

These commands do not touch the settings of Claude Code, Pi or T3 Code. Those files belong to the tools themselves and to [`holyagent setup`](usage.md#user-settings).

In a terminal with color you get a styled view. With `--no-tui`, `NO_COLOR`, a pipe or `CI` you get the same text plain. Agents use `holyagent-cli settings`, which returns records in [the CLI's usual format](agent-cli-output.md).

## The groups

A key is a path with dots, and its first word is the group. The list comes from the config schema (`packages/core/src/config/schema.ts`), so it is always complete.

| Group       | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `general`   | `releaseChannel` (unset): the release the cloud setup lines run, `latest` (the default), `next`, `dev` or an exact version ([release channel](../install/claude-code.md#the-release-channel))                                                                                                                                                                                                                                               |
| `telemetry` | `telemetry.enable` (default `true`), `telemetry.autosync` (`false`), `telemetry.syncInterval` (`30` minutes) and `telemetry.machineName` (unset), shared by every integration                                                                                                                                                                                                                                                               |
| `claude`    | `claude.enable` (default `true`) and Claude Code's own values for the telemetry keys                                                                                                                                                                                                                                                                                                                                                        |
| `pi`        | `pi.enable` (default `true`), `pi.provider`, `pi.providers`, `pi.profile`, `pi.routes.*`, `pi.features.*`, `pi.codemode.*`, `pi.t3.*`, `pi.autoReview.*` and Pi's own values for the telemetry keys                                                                                                                                                                                                                                         |
| `codex`     | `codex.enable` (default `true`) and Codex's own values for the telemetry keys                                                                                                                                                                                                                                                                                                                                                               |
| `agy`       | `agy.enable` (default `true`). Nothing is recorded there, so it has no telemetry keys                                                                                                                                                                                                                                                                                                                                                       |
| `vcs`       | `vcs.allowWords`, `vcs.stateMode` and `vcs.stateBranch`                                                                                                                                                                                                                                                                                                                                                                                     |
| `intents`   | `intents.requireShip` (default `false`): whether every Intent needs a [ship timing](state.md#when-an-intent-is-meant-to-ship)                                                                                                                                                                                                                                                                                                               |
| `council`   | `council.enable` (default `false`) and `council.members`: letting other tools' models help ([below](#council-keys))                                                                                                                                                                                                                                                                                                                         |
| `t3`        | `t3.plans` (empty): what each of your plans costs a month, such as `{"claude": 100, "agy": 20}`, so that a smaller plan gets less work in T3 Code. Give the full price, without a discount, since it stands for the size of the plan. Once another plan has a price, HolyAgent asks Claude Code which Claude plan you have, so that one can be left out. A limit apart for some models of a provider takes a name of its own (`agy/claude`) |
| `routing`   | The evidence and candidates used to choose models (`routing.candidates`, `routing.benchmarks` and others, as JSON)                                                                                                                                                                                                                                                                                                                          |

Setting an integration's `enable` to `false` also takes back what setup wrote for it ([Turning an integration off](usage.md#turning-an-integration-off)).

The full list shows `pi.routes.*` as one line, because it has a row for each role and field. `settings ls pi.routes` opens it up. An older `vcs.api` key is still accepted in a file, but not listed.

**Writing values.** Use `true` or `false`, whole numbers, one of the listed words, a comma-separated list or a JSON array, and JSON for structured settings. A word setting that can be switched off, such as `pi.features.web`, also takes `false`.

**Two off switches are environment variables**, not settings: `HOLYAGENT_TELEMETRY=off` ([telemetry](telemetry.md#with-an-environment-variable)) and `HOLYAGENT_AOT=off`, which keeps Claude Code's hooks and commands on JavaScript and stops the download of [their faster build](../maintain/aot-builds.md#turn-it-off).

## Where a value comes from

The project's file wins over yours, key by key, and the default fills in the rest. `get` and `list` show which one it was: `default`, `user` or `project`.

Some choices are only yours, so a project's value is ignored:

- `releaseChannel`, everything under `telemetry` and each integration's telemetry values, the whole `council` and `t3` groups, `claude.enable`, `codex.enable`, `agy.enable`, and auto-review (`pi.features.autoReview`, `pi.autoReview.*`).
- Anything you switched off for good in your own file: `pi.enable`, `pi.features.computerUse`, `pi.features.web` as `false`, and `pi.t3.deviceAccess`. A project cannot turn these back on. It can still set `pi.enable` to `false` for itself.

`set --scope project` refuses both kinds with a hint, so you never write a value that would do nothing.

**One integration can differ.** `claude.telemetry.enable` beats `telemetry.enable` when Claude Code is the one in use. `get` then shows the key it came from, for example `user, from claude.telemetry.enable`.

`list` and `get` assume the integration they run under (`HOLYAGENT_HOST`, which the Claude plugin, the Pi extension and Codex setup set). Name another with `--integration claude`, `pi`, `codex` or `agy`. With none, they show the shared value and list each integration's own.

## Safety

**An agent needs your permission to change a setting.** Reading needs none. `holyagent-cli settings set` and `unset` refuse without `--user-answer "<the user's words>"`, and the result shows those words. `telemetry on` and `telemetry off` ask for the same, because they change a setting. The command records the words and does not check that you said them. A dry run needs none, and `holyagent settings`, which you run yourself, never asks.

**A bad change is never written.** The whole file is checked against the strict schema and merged with the other file first. Unknown keys and invalid values are refused, and the file stays as it was. The write replaces the file in one step, and a change that an editor or another command made meanwhile is read again and kept.

**A project file cannot drive your terminal.** Control characters in its text are shown escaped (`\u{1b}`). A project file that is a symlink, or sits under one, is refused.

## Council keys

The council lets the root use the models of other tools you subscribe to, each running in its own tool on its own subscription. It is off, and nothing runs on another subscription, until you turn it on. A member can do work (`delegate`), check work (`review`) or give an opinion (`opine`). It never becomes the root and never hands out work.

```sh
holyagent settings set council.members '[{"integration":"codex"},{"integration":"pi","roles":["review","opine"]}]'
holyagent settings set council.enable true
```

- `council.enable` (default `false`) turns it on.
- `council.members` (default none) is a JSON list of `{ "integration": "claude" | "pi" | "codex", "roles": [...] }`, with each integration once. `roles` cannot be empty or repeat a role. Leave it out for all three, except that Pi then gets only `review` and `opine`: Pi has no sandbox, so it takes `delegate` only when you name it.

An entry names no model. A member uses what its integration has configured for the same kind of work ([routing](routing.md#the-council)).

Only your own file decides both keys. A project can neither turn the council on or off nor choose its members.

**Who takes part.** A member counts only while its integration is on, signed in, and not the one the session already runs in. HolyAgent checks the sign-in with each tool's own command, run from your home folder with no input:

| Member      | Checked with                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Claude Code | `claude auth status` ([exit 0 when logged in, 1 when not](https://code.claude.com/docs/en/cli-reference))                            |
| Codex       | `codex login status` ([exit 0 when logged in](https://developers.openai.com/codex/cli/reference))                                    |
| Pi          | `pi auth check --provider <id>` for its selected provider, so a Pi on `openai-codex` counts as signed in with a ChatGPT subscription |

The two vendor pages were read on 2026-12-21. `holyagent doctor` prints a line per member: `ok` with its roles, or `~` with the reason it is skipped. `holyagent-cli setup status` reports the skipped ones too. A skipped member fails nothing, and the council goes on without it.

**Answering at setup.** `holyagent-cli setup status` raises the question once, and only when at least one other tool could take part. Session start never mentions it. You can also answer with flags on `holyagent setup claude` or `holyagent setup pi`: `--council true|false --council-members <list>`. `holyagent setup codex` does not take them, so use `holyagent settings set council.enable true` there. The list looks like `codex,pi:review+opine`, and it replaces the saved one.

How a member runs, and what each role may touch, is on [the council page](council.md).

## Telemetry keys

HolyAgent records its own runs on your machine. These keys control that, and [Telemetry](telemetry.md) explains the rest.

**`telemetry.enable`** (default `true`) turns recording on or off. A run is recorded only when this value is true for the integration, `HOLYAGENT_TELEMETRY=off` is not set, and no `off` marker from an older version is present. `holyagent-cli telemetry on` and `off` write this setting, or the integration's own one when your file has it. While an old marker exists, `get` and `list` show `false` with the marker as the source. Setting the key to `true`, or running `telemetry on`, removes it.

**`telemetry.autosync`** (default `false`) syncs the recorded runs with your remote [in the background](telemetry.md#background-sync). It runs as one scheduled job per machine, through `Bun.cron` and independent of sessions. A cloud container also syncs at the end of each turn. Setting a remote does not turn it on, so do that with `holyagent settings set telemetry.autosync true`.

**`telemetry.syncInterval`** (default `30`) is how many minutes pass between syncs. It accepts only periods that every system's scheduler can repeat evenly: 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720 or 1440. A change takes effect at the next setup or sync. `holyagent-cli telemetry sync` works at any time.

**`telemetry.machineName`** (unset) is a readable name for this computer in the shared repository, so a report can tell your laptop from your desktop. Without it, the computer appears as a short random id; your host and user names are never used. The name takes letters, digits, spaces and `._-`, up to 40 characters, and starts with a letter or digit. Anything that looks like a credential is refused. Claude Code, Pi and Codex on one computer [share the name](telemetry.md#machines). It reaches the remote at the next sync, so pick one you are willing to show to whoever can read it.
