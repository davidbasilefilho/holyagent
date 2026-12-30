# Settings

Use `holyagent settings` to view and change HolyAgent's own configuration. Settings live in two JSON files:

- `~/.holyagent/config.json` holds your personal defaults across every project (set `HOLYAGENT_HOME` to move the base folder).
- `.holyagent/config.json` holds project-specific overrides that take precedence over your personal defaults key by key.

```sh
holyagent settings list telemetry                  # see one group's keys and effective values
holyagent settings get telemetry.enable            # inspect one key: value, source, type, default
holyagent settings set telemetry.enable false      # save a value in your personal config
holyagent settings unset telemetry.enable          # remove your override so the default applies
```

| Command                                              | What it does                                                                  |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `settings`                                           | Lists all setting groups and how many keys each contains                      |
| `settings list` or `settings ls [group\|prefix]`     | Lists keys with their effective values, where each came from, and description |
| `settings get <key>`                                 | Shows one key in full, including any per-integration overrides                |
| `settings set <key> <value> [--scope user\|project]` | Writes a key to your user config (or project config with `--scope project`)   |
| `settings unset <key> [--scope user\|project]`       | Removes a key so the next layer or default takes over                         |
| `settings help`                                      | Prints usage, precedence rules, and all groups and keys                       |

`holyagent settings` edits HolyAgent's own files, not Claude Code's, Pi's, or T3 Code's settings (use [`holyagent setup`](usage.md#user-settings) for those). Whenever you change a `pi.features.*` key, run `holyagent setup pi` afterward so matching Pi packages are installed or removed.

## Setting groups

Keys use dot notation (`<group>.<key>`). Every key is optional, so an empty `{}` file is valid. An unknown key or wrong value type fails every command with an error naming the file and field path.

| Group       | Keys and defaults                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `general`   | `releaseChannel` (unset, defaults to `latest`): release channel for cloud setup (`latest`, `next`, `dev`, or an exact version)                                                                                                                                                                                                                                                                                                               |
| `telemetry` | `telemetry.enable` (`true`), `telemetry.autosync` (`false`), `telemetry.syncInterval` (`30` minutes), `telemetry.machineName` (unset)                                                                                                                                                                                                                                                                                                        |
| `claude`    | `claude.enable` (`true`), `claude.heavyEffort` (`medium`: `low`, `medium`, `high` or `xhigh`, how much Claude thinks in a specialist dispatched as `heavy`), `claude.telemetry.enable`, `claude.telemetry.autosync`                                                                                                                                                                                                                          |
| `pi`        | `pi.enable` (`true`), `pi.providers`, `pi.provider`, `pi.profile`, `pi.routes.*`, `pi.features.*`, `pi.codemode.*`, `pi.t3.*`, `pi.autoReview.*`, `pi.telemetry.*`                                                                                                                                                                                                                                                                           |
| `codex`     | `codex.enable` (`true`), `codex.telemetry.enable`, `codex.telemetry.autosync`                                                                                                                                                                                                                                                                                                                                                                |
| `agy`       | `agy.enable` (`true`), `agy.telemetry.enable`                                                                                                                                                                                                                                                                                                                                                                                                |
| `vcs`       | `vcs.allowWords`, `vcs.stateMode`, `vcs.stateBranch`                                                                                                                                                                                                                                                                                                                                                                                         |
| `intents`   | `intents.requireShip` (`false`): require `--ship` on every new Intent ([state](state.md#when-an-intent-is-meant-to-ship)); `intents.requireStretch` (`false`): ask every hillclimb run for a stretch beside its target ([goals of a run](hillclimbs.md#running-a-hillclimb-and-setting-goals)); `intents.smallVersions` (`false`): publish finished work at once instead of letting more pile on ([small versions](state.md#small-versions)) |
| `leftovers` | `leftovers.enable` (`true`): once a day, remove merged work trees that agents committed in and folders that tools make again ([the daily cleanup](hooks.md#the-daily-cleanup))                                                                                                                                                                                                                                                               |
| `council`   | `council.enable` (`false`), `council.members` (unset)                                                                                                                                                                                                                                                                                                                                                                                        |
| `t3`        | `t3.plans` (empty object): monthly price per plan (for example `{"claude": 100, "agy": 20}`) so smaller plans take less work in T3 Code ([t3-code](t3-code.md#which-provider-a-specialist-uses))                                                                                                                                                                                                                                             |

Setting any `<integration>.enable` key to `false` also undoes the unchanged settings that setup recorded for that integration ([turning an integration off](usage.md#turning-an-integration-off)).

Two environment variables act as immediate off switches: `HOLYAGENT_TELEMETRY=off` stops telemetry recording and syncing ([telemetry](telemetry.md#with-an-environment-variable)), and `HOLYAGENT_AOT=off` keeps everything on JavaScript and downloads no [native program](components.md#the-native-program) ([AOT builds](../maintain/aot-builds.md#turn-it-off)).

## Precedence and safety

A project's `.holyagent/config.json` overrides your personal `~/.holyagent/config.json` key by key. Nested objects merge recursively, while arrays replace the entire array.

- **Keys a project cannot change (user-only):** `releaseChannel`, all `telemetry.*` and per-integration telemetry keys, `council.*`, `t3.*`, `leftovers.*`, `claude.enable`, `claude.heavyEffort`, `codex.enable`, `agy.enable`, `pi.features.autoReview`, and `pi.autoReview.*`. Project values for these keys are ignored, and `settings set --scope project` refuses them.
- **Off switches a project cannot turn back on:** if your personal config sets `pi.enable`, `pi.features.computerUse`, `pi.features.web`, or `pi.t3.deviceAccess` to `false`, a project config cannot re-enable them.
- **Per-integration telemetry:** `<integration>.telemetry.enable` and `<integration>.telemetry.autosync` override the shared `telemetry.*` setting for that host. Pass `--integration claude|pi|codex|agy` to `list` or `get` to check effective values for another host.
- **Confirming agent changes:** when an agent edits settings through `holyagent-cli settings set` or `unset` (or `telemetry on`/`off`), it must pass `--user-answer "<your words>"` unless `--dry-run` is set. Your own `holyagent settings` command does not require that flag.

## Pi configuration keys

### Provider and models

| Key                        | Allowed values                                                                          | Default                | What it controls                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pi.enable`                | `true` or `false`                                                                       | `true`                 | Enables or disables the Pi integration                                                                                                                                             |
| `pi.providers`             | Non-empty list of `kimi-coding-global`, `openai-codex`, `minimax`, `zai`, `opencode-go` | unset                  | Enabled providers for setup, packages, MCP servers, and T3 Code; in one Pi session the root follows orchestration order ([multiple providers](pi-providers.md#multiple-providers)) |
| `pi.provider`              | One of the same five providers                                                          | `"kimi-coding-global"` | Older single-provider key, read only when `pi.providers` is unset                                                                                                                  |
| `pi.profile`               | `"normal"` or `"fast"`                                                                  | unset                  | Routing profile (`HOLYAGENT_ROUTING_PROFILE` overrides it; [routing](routing.md))                                                                                                  |
| `pi.routes.<row>.model`    | Valid model id                                                                          | Per role and provider  | Model for one role (`root` or any of the 18 specialist role tasks)                                                                                                                 |
| `pi.routes.<row>.thinking` | `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`                               | Per role and provider  | Thinking level for one role (built-in defaults never use `low` or `max`)                                                                                                           |
| `pi.routes.<row>.provider` | One of the five provider ids                                                            | unset                  | Pins one role to a specific provider                                                                                                                                               |

### Pi features

All `pi.features.*` keys are booleans that default to `true`, except `autoReview` (defaults to `false`) and `web` (defaults to `"provider"`):

| Key                              | What it controls                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pi.features.subagents`          | Specialists and workflows (`@tintinweb/pi-subagents`)                                                                                     |
| `pi.features.contextCompression` | Context compression via `billion-context` (while enabled, Codex server compaction stays off)                                              |
| `pi.features.todo`               | Task list tool (`@juicesharp/rpiv-todo`)                                                                                                  |
| `pi.features.ask`                | Interactive question tool (`@juicesharp/rpiv-ask-user-question`)                                                                          |
| `pi.features.processes`          | Background process watcher (`@aliou/pi-processes`, macOS and Linux only)                                                                  |
| `pi.features.mcp`                | Pi's built-in MCP extension (needed for T3 visual tools, Cua Driver, browser automation, and MiniMax/Z.ai MCP servers)                    |
| `pi.features.computerUse`        | Desktop control via Cua Driver for visual specialists on desktop machines ([Cua Driver](t3-code.md#browser-cua-driver-and-devices-on-pi)) |
| `pi.features.browserUse`         | Browser automation for screen specialists ([Giving a specialist a screen](screen.md))                                                     |
| `pi.features.justBash`           | Runs Pi's `bash` tool on `just-bash` ([Shell with just-bash](pi.md#shell-with-just-bash))                                                 |
| `pi.features.fff`                | Fast `find` and `grep` via `@ff-labs/pi-fff` ([Fast search with fff](pi.md#fast-search-with-fff))                                         |
| `pi.features.minimaxMcp`         | MiniMax official MCP server (`web_search` and `understand_image`; needs `MINIMAX_API_KEY`, `uvx`, and `mcp`)                              |
| `pi.features.zaiMcp`             | Z.ai official MCP servers (Vision, Search, Reader, and Zread; needs `ZAI_API_KEY`, `npx`, and `mcp`)                                      |
| `pi.features.lunaReserve`        | Codex Luna Reserve quota fallback ([Luna Reserve](pi-providers.md#luna-reserve))                                                          |
| `pi.features.contextManagement`  | Codex server-side compaction (active only when `contextCompression` is `false`)                                                           |
| `pi.features.autoReview`         | **Default `false`.** Uses Codex `gpt-6-luna` to review risky tool calls ([Auto-review](pi-providers.md#auto-review))                      |
| `pi.features.web`                | `"provider"` (default, uses provider web tools), `"pi-web-kit"` (installs `pi-web-kit`), or `false` (disables web tools)                  |

### Auto-review, codemode, and T3 Code keys

| Key                         | Allowed values            | Default    | What it controls                                                               |
| --------------------------- | ------------------------- | ---------- | ------------------------------------------------------------------------------ |
| `pi.autoReview.policy`      | Text string               | unset      | Replaces Codex's built-in auto-review policy                                   |
| `pi.autoReview.extraPolicy` | Text string               | unset      | Appended after the auto-review policy                                          |
| `pi.codemode.mode`          | `"on"` or `"only"`        | `"only"`   | Shows tools beside or behind Pi's `codemode` script tool                       |
| `pi.codemode.maxWorkers`    | Integer 1 to 16           | `4`        | Maximum concurrent codemode workers per Pi process (`PI_CODEMODE_MAX_WORKERS`) |
| `pi.t3.scope`               | `"global"` or `"project"` | `"global"` | Target scope for T3 Code settings (`project` writes nothing yet)               |
| `pi.t3.worktrees`           | `true` or `false`         | `true`     | Allows Pi setup to enable worktrees for new T3 threads                         |
| `pi.t3.deviceAccess`        | `true` or `false`         | `true`     | Allows Pi setup to enable T3 Device Simulator access                           |

## Pi capabilities

Every boolean under `pi.features` has a matching kebab-case flag on `holyagent setup pi` that saves your choice and installs or removes the matching Pi packages in one step (not accepted with `--undo`):

```sh
holyagent setup pi --computer-use false
```

Available flags: `--subagents`, `--context-compression`, `--todo`, `--ask`, `--processes`, `--mcp`, `--computer-use`, `--browser-use`, `--minimax-mcp`, `--zai-mcp`, `--luna-reserve`, `--context-management`, `--auto-review`, `--just-bash`, and `--fff`.

Setup and doctor automatically detect whether your machine has a desktop display (override with `--form headless` or `--form normal`):

- **`headless`:** claude.ai cloud sessions, CI environments, or Unix shells without `DISPLAY` or `WAYLAND_DISPLAY`.
- **`system`:** systems that give agents [a screen of their own](screen.md#a-screen-the-system-gives), whatever else holds. It is only detected, never passed to `--form`.
- **`normal`:** other desktop environments (macOS always counts as a desktop machine).

Capabilities that do not apply to your machine or enabled providers—such as `computer-use` on a headless machine, `computer-use` and `browser-use` where the system gives agents a screen, `fff` on an unsupported OS or CPU, or provider-specific MCP servers for providers you did not enable—are skipped automatically without failing `doctor`, and your saved preference is kept.

## Council keys

The optional [council](council.md) lets the root consult other coding agents you subscribe to. Both keys live in your personal config only:

```sh
holyagent settings set council.members '[{"integration":"codex"},{"integration":"pi","roles":["review","opine"]}]'
holyagent settings set council.enable true
```

- `council.enable` (`false`): turns the council on or off.
- `council.members` (unset): JSON list of `{ "integration": "claude" | "pi" | "codex", "roles"?: ["delegate" | "review" | "opine"] }`. Leaving `roles` out grants all three roles, except Pi defaults to `["review", "opine"]` because Pi has no sandbox.

A member participates only while its integration is enabled, signed in, and different from the active session's host. You can also pass `--council true|false --council-members codex,pi:review+opine` to `holyagent setup claude` or `holyagent setup pi`.

## Telemetry keys

All telemetry keys live in your personal config only ([Telemetry](telemetry.md)):

- `telemetry.enable` (`true`): records command and hook performance locally.
- `telemetry.autosync` (`false`): turns background syncing on once you have configured a remote.
- `telemetry.syncInterval` (`30`): sync cadence in minutes (`1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720`, or `1440`).
- `telemetry.machineName` (unset): readable machine label (up to 40 characters: letters, digits, spaces, `.`, `_`, `-`, starting with a letter or digit), shared across agents on the same machine.

## Under the hood

- **Schema and compatibility:** setting paths and types are validated against `pkg/core/src/config/schema.ts`. Legacy `"vcs": null`, unlisted `vcs.api`, and legacy `pi.features.web: "off"` remain accepted.
- **Safe writes:** invalid changes are rejected before writing, writes are atomic to avoid corrupting concurrent edits, control characters are escaped in output, and symlinked project config files are refused.
- **Agent CLI:** agents run `holyagent-cli settings`, which prints TOON records ([Agent CLI](agent-cli-output.md)).
- **Pi capability implementation:** see [Capabilities registry](../maintain/pi-integration.md#capabilities-registry).
