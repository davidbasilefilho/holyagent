# Configure HolyAgent on Pi

This page lists the settings that decide how HolyAgent works on Pi: which model provider it uses, which features are on, and which model each role runs. The second half covers Pi's own settings files, for when you need them.

You rarely need to edit a file. `holyagent settings` lists every key and changes it for you ([settings.md](../guide/settings.md)), and the setup screen covers the common choices:

```sh
holyagent settings ls pi
holyagent settings set pi.features.todo false
```

After you change a feature under `pi.features`, run `holyagent setup` again so the matching Pi package is installed or removed ([installation.md](installation.md#what-setup-and-doctor-do)).

## HolyAgent config.json

HolyAgent reads two files with the same format:

- `~/.holyagent/config.json` holds your defaults, for every project.
- `.holyagent/config.json` in a project holds that project's settings, and wins over yours key by key.

Settings shared by every integration sit at the top level. The `pi`, `claude` and `codex` sections each belong to one integration. Every key is optional, so `{}` is a valid file.

This example, in a project's file, turns computer use off, moves the root to `max` thinking and leaves everything else at its default. In your own file, the computer use line would bind every project:

```json
{
  "vcs": { "allowWords": ["subagent"] },
  "pi": {
    "routes": { "root": { "thinking": "max" } },
    "features": { "computerUse": false }
  }
}
```

### When a file has a mistake

An unknown key or a wrong value stops the command with a `ConfigInvalid` error. The message names the file and the field, as a path such as `["pi"]["routes"]["root"]["thinking"]`. HolyAgent never guesses or skips a key it does not know.

Each command checks the whole file, not only its own part. So `vcs commit` also stops on a mistake in the `pi` section. The one exception is `"vcs": null`, which older files hold and which counts as no `vcs` section.

### The user-level config

Your own file is in `.holyagent` in your home folder (`HOME`, else `USERPROFILE`, else what the operating system says). Set `HOLYAGENT_HOME` to use another folder instead of home.

The two files are merged like this:

- **The project wins, key by key.** A key it leaves out keeps your value. Objects merge all the way down, so you can set the root's model and the project its thinking level.
- **A list replaces the whole list.** A project's `vcs.allowWords` is not added to yours, and an empty one clears yours.
- **Your `false` is final for four settings**: `pi.enable`, `pi.features.computerUse`, `pi.features.web` and `pi.t3.deviceAccess`. They give an agent your computer, your devices or the internet, so a project can turn them off but never back on. A project value that tries is ignored without an error. Your `true` does not bind a project.
- **Some settings are yours alone**, and a project's value for them is ignored: `releaseChannel`, `telemetry` and each integration's telemetry override, `claude.enable`, `codex.enable`, `council`, `pi.features.autoReview` and `pi.autoReview`.

A missing file counts as empty. The project's file is the one in the first state folder that has one. Claude Code reads the same files ([usage.md](../guide/usage.md#install-scopes)).

## Keys and defaults

### Provider and models

| Key                        | Values                                                                                     | Default                | What it does                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pi.enable`                | boolean                                                                                    | `true`                 | Turns the whole Pi integration on or off ([what turning it off takes back](../guide/usage.md#turning-an-integration-off))                                               |
| `pi.providers`             | a list of `kimi-coding-global`, `openai-codex`, `minimax`, `zai`, `opencode-go`; not empty | unset                  | The providers HolyAgent may use. The root takes the first in [HolyAgent's order](providers.md#mixed-providers), not in the order you write                              |
| `pi.provider`              | one of the same five                                                                       | `"kimi-coding-global"` | The older setting, read only when `pi.providers` is absent. Setup does not write it                                                                                     |
| `pi.profile`               | `"normal"`, `"fast"`                                                                       | unset                  | How specialists are picked. With `pi.providers` set and no profile, it is `"normal"`. The variable `HOLYAGENT_ROUTING_PROFILE` wins ([routing.md](../guide/routing.md)) |
| `pi.routes.<row>.model`    | a model id, as the provider names it                                                       | per row and provider   | The model of one role. Pi's catalog is checked when it launches                                                                                                         |
| `pi.routes.<row>.thinking` | `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`                                  | per row and provider   | The thinking level of one role                                                                                                                                          |
| `pi.routes.<row>.provider` | one of the same five                                                                       | unset                  | Fixes the provider of one role instead of letting HolyAgent choose                                                                                                      |

`<row>` is `root` or one of the 18 roles an Assignment can have, whichever [agent](../guide/routing.md#tiers-and-kinds) runs it: `Explorer.map`, `Explorer.lookup`, `Explorer.trace`, `Librarian.lookup`, `Librarian.research`, `Worker.implementation`, `Worker.debugging`, `Worker.integration`, `Worker.mechanical`, `Worker.validation`, `Worker.operations`, `Worker.visual`, `Reviewer.code`, `Reviewer.security`, `Reviewer.testing`, `Reviewer.audit`, `Reviewer.artifact` and `Reviewer.visual`. If you set only one key of a row, the others keep the provider's default. [providers.md](providers.md#routing) has the default table of every provider. None of them runs at `low`.

A model id is 1 to 128 characters and matches `^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$`.

With more than one provider, see [mixed Pi routing](../guide/routing.md#mixed-pi-routing).

### Features

All of these are booleans under `pi.features`, except `web`. They are on by default, except `autoReview`.

| Key                              | What it gives you                                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pi.features.subagents`          | Specialists and workflows (`@tintinweb/pi-subagents`)                                                                                                                                                                           |
| `pi.features.contextCompression` | Context compression (`billion-context`). With Codex, it also decides whether `contextManagement` is used                                                                                                                        |
| `pi.features.todo`               | A task list (`@juicesharp/rpiv-todo`). T3 Code does not show its live panel, but the tool works                                                                                                                                 |
| `pi.features.ask`                | Questions to you (`@juicesharp/rpiv-ask-user-question`)                                                                                                                                                                         |
| `pi.features.processes`          | Watching long commands (`@aliou/pi-processes`), on macOS and Linux                                                                                                                                                              |
| `pi.features.mcp`                | MCP servers, T3 Code's tools among them, through Pi's own MCP extension. `false` starts Pi with `--no-mcp`, and visual roles then report their inspection as blocked ([extensions.md](extensions.md#mcp-and-the-t3-code-tools)) |
| `pi.features.computerUse`        | Desktop control with the official Cua Driver, for the visual roles on a machine with a display ([t3-code.md](t3-code.md#computer-use-through-cua-driver))                                                                       |
| `pi.features.browserUse`         | A browser for the screen specialists. Needs `pi.features.mcp` ([screen.md](screen.md))                                                                                                                                          |
| `pi.features.justBash`           | The `bash` tool on just-bash ([shell.md](shell.md))                                                                                                                                                                             |
| `pi.features.fff`                | Fast `find` and `grep` ([search.md](search.md))                                                                                                                                                                                 |
| `pi.features.minimaxMcp`         | MiniMax's `web_search` and `understand_image`, with the `minimax` provider. Needs `MINIMAX_API_KEY`, `uvx` and `pi.features.mcp` ([extensions.md](extensions.md#provider-mcp-servers))                                          |
| `pi.features.zaiMcp`             | Z.ai's Vision, Web Search, Web Reader and Zread, with the `zai` provider. Needs `ZAI_API_KEY`, `npx` and `pi.features.mcp` ([extensions.md](extensions.md#provider-mcp-servers))                                                |
| `pi.features.lunaReserve`        | Codex's fallback allowance when you reach the usage limit ([providers.md](providers.md#codex-openai-codex))                                                                                                                     |
| `pi.features.contextManagement`  | Codex's server-side compaction, used only while `contextCompression` is off ([providers.md](providers.md#codex-openai-codex))                                                                                                   |
| `pi.features.autoReview`         | **Off by default.** A Codex model reviews risky tool calls. Host approvals and sandbox policies still apply ([providers.md](providers.md#codex-openai-codex))                                                                   |

`pi.features.web` decides how the roles that search reach the web:

- `"provider"`, the default, uses the web tools of an installed provider extension (`moonshot_search`, `moonshot_fetch`) and installs nothing.
- `"pi-web-kit"` also installs the `pi-web-kit` package and adds its `web_search` and `web_fetch`.
- `false` gives no web tools.

[extensions.md](extensions.md#web-tools) has the details. A file from 0.4.5 may say `"off"`, which still reads as `false`.

### Auto-review, codemode and T3 Code

| Key                         | Values                  | Default    | What it does                                                                                                                            |
| --------------------------- | ----------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `pi.autoReview.policy`      | string                  | absent     | Replaces Codex's default review policy. A blank value counts as absent                                                                  |
| `pi.autoReview.extraPolicy` | string                  | absent     | Text added after the policy. A blank value counts as absent                                                                             |
| `pi.codemode.mode`          | `"on"`, `"only"`        | `"only"`   | Whether Pi's script tool, `codemode`, stands beside the other tools or in front of them ([orchestration.md](orchestration.md#codemode)) |
| `pi.codemode.maxWorkers`    | whole number, 1 to 16   | `4`        | How many codemode workers may run at once                                                                                               |
| `pi.t3.scope`               | `"global"`, `"project"` | `"global"` | Whether setup writes T3 Code's settings for every project or only for this one                                                          |
| `pi.t3.worktrees`           | boolean                 | `true`     | Setup turns on T3 Code's worktrees                                                                                                      |
| `pi.t3.deviceAccess`        | boolean                 | `true`     | Setup turns on T3 Code's device access ([t3-code.md](t3-code.md#t3-settings-written-by-setup))                                          |

### Settings shared by every integration

| Key                                           | Values                                      | Default       | What it does                                                                                                                                                                                       |
| --------------------------------------------- | ------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vcs.allowWords`                              | list of strings                             | none          | Words your project uses that the commit and PR text check would refuse ([commit-authorship.md](../guide/commit-authorship.md))                                                                     |
| `vcs.stateMode`                               | `branch`, `work`, `local`                   | none          | Where the project keeps its task records. Read only from the default branch on `origin/HEAD`; your clone's and your own settings win ([usage.md](../guide/usage.md))                               |
| `vcs.stateBranch`                             | string                                      | none          | The state branch's name in `branch` mode, `holyagent/state` if unset. Found the same way as `vcs.stateMode`                                                                                        |
| `vcs.api`                                     | boolean                                     | none          | No longer used. Accepted so older files still load                                                                                                                                                 |
| `intents.requireShip`                         | boolean                                     | `false`       | Requires a ship timing (`--ship`: a version, `future` or `whenever`) for each new Intent, HolyAgent's record of a goal, and marks open ones without it in `status` ([state.md](../guide/state.md)) |
| `telemetry.enable`                            | boolean                                     | `true`        | Records runs on this machine ([telemetry.md](../guide/telemetry.md))                                                                                                                               |
| `telemetry.autosync`                          | boolean                                     | `false`       | Syncs the records with your telemetry remote in the background                                                                                                                                     |
| `telemetry.syncInterval`                      | minutes                                     | `30`          | How often that sync runs. [settings.md](../guide/settings.md#telemetry-keys) lists the accepted values                                                                                             |
| `telemetry.machineName`                       | up to 40 letters, digits, spaces and `._-`  | unset         | A readable name for this machine in the telemetry repository                                                                                                                                       |
| `releaseChannel`                              | `latest`, `next`, `dev` or an exact version | unset         | The release the cloud setup lines run. Unset means `latest` ([claude-code.md](../install/claude-code.md#the-release-channel))                                                                      |
| `claude.enable`, `codex.enable`, `agy.enable` | boolean                                     | `true`        | Turns those integrations on or off, as `pi.enable` does for Pi ([usage.md](../guide/usage.md#turning-an-integration-off))                                                                          |
| `council.enable`, `council.members`           | boolean, list                               | `false`, none | Lets other integrations' models take part in the work ([settings.md](../guide/settings.md#council-keys))                                                                                           |
| `t3.plans`                                    | JSON                                        | empty         | What each of your plans costs a month, so that a smaller plan gets less work in T3 Code ([settings.md](../guide/settings.md#the-groups))                                                           |
| `routing`                                     | object                                      | unset         | Routing evidence and declared model candidates ([routing.md](../guide/routing.md))                                                                                                                 |

The `claude`, `pi` and `codex` sections may each hold `telemetry.enable` and `telemetry.autosync`. There they override the shared value for that integration.

## Capabilities

Each boolean under `pi.features` is one capability. You can also switch one with a setup flag, which installs or removes its package in the same run:

```sh
holyagent setup --computer-use false
```

The flag is the capability's name in kebab case: `--subagents`, `--context-compression`, `--todo`, `--ask`, `--processes`, `--mcp`, `--computer-use`, `--browser-use`, `--minimax-mcp`, `--zai-mcp`, `--luna-reserve`, `--context-management`, `--auto-review`, `--just-bash` or `--fff`. The value goes to your own config at `--scope user`, and to the project's at `project` and `local`. Only a value that changes something is written. These flags are refused together with `--undo`.

A capability that is off is neither loaded nor required. With `pi.enable` off, nothing is loaded and setup installs and removes no Pi package.

### Where a capability is available

Not every capability fits every machine. Setup and doctor detect one of two forms:

- **`headless`**: a claude.ai cloud session, a run with `CI` set (to anything but empty, `0`, `false`, `no` or `off`), or Linux and other Unix systems without `DISPLAY` or `WAYLAND_DISPLAY`.
- **`normal`**: everything else. macOS and Windows count as having a display.

To choose it yourself, pass `--form headless` or `--form normal` to `holyagent setup` or `holyagent doctor`.

| Capability                                          | Where it applies                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `computer-use`                                      | `normal` only, since it drives a desktop                                                                           |
| `browser-use`                                       | both, with OpenCode Browse in `normal` and the browser-use MCP server in `headless` ([screen.md](screen.md#forms)) |
| `processes`                                         | macOS and Linux                                                                                                    |
| `fff`                                               | the systems its native library covers ([search.md](search.md#where-it-runs))                                       |
| `luna-reserve`, `context-management`, `auto-review` | the `openai-codex` provider                                                                                        |
| `minimax-mcp`                                       | the `minimax` provider                                                                                             |
| `zai-mcp`                                           | the `zai` provider                                                                                                 |

Where a capability is not available, setup installs nothing for it, removes a package that is listed, and writes none of its settings. Its first lines tell you the form, for example `~ form: headless (detected: ...)`. Doctor prints a `~` line and fails nothing. Your setting stays, so computer use applies again once the machine has a display.

### Adding one

For people working on HolyAgent: each capability is one entry of `CAPABILITIES` in `packages/core/src/config/capabilities.ts`. The config keys, setup flags and screen rows, package list, tool lists and doctor lines all read it, so a new capability is a new entry. It holds:

| Field                               | Meaning                                                                                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`, `feature`                   | The kebab-case name of the flag and the doctor line, and the key under `pi.features`                                                            |
| `description`, `skills`             | What it gives, and the skills it carries (none today)                                                                                           |
| `applicability`                     | Whose tools it reaches: `root`, `specialists` or `both`                                                                                         |
| `defaultOn`                         | The default of its key: `true` for all but `auto-review`                                                                                        |
| `provider`                          | The only provider it applies to, if any. It counts when any provider in `pi.providers` matches                                                  |
| `supportedPlatforms`, `nativeHosts` | The systems its package supports, or the `<platform>-<arch>` hosts its native library covers                                                    |
| `needs`                             | What doctor checks on the system: `display`, `command` (on `PATH`), `chromium`, `env` (a variable that is set) or `node` (at a minimum release) |
| `forms`                             | For `headless` and `normal`: the packages, MCP servers, extra needs and whether a browser must be paired, or that it is not offered             |
| `tools`, `settings`                 | The tools the root is refused and the visual, search and screen roles get, and the package settings setup writes                                |
| `health`                            | The probes doctor runs: `needs` and `packages`                                                                                                  |

The schema, with every default, is `packages/core/src/config/schema.ts`. `piPackages(config)` returns the packages a config loads, each `npm:<name>@<range>` with the range from `packages/core/src/config/pi-packages.json`: the provider extension first, then the capabilities in registry order, then `pi-web-kit` when you chose it. The merge is tested in `packages/runtime/tests/config/`.

## How HolyAgent launches Pi

You start Pi as plain `pi`, or T3 Code starts it for you. No launch flags are needed after the one-time install ([installation.md](installation.md#how-holyagent-installs)). That session is the root, because the package's `--holyagent-role` flag defaults to `root` ([extensions.md](extensions.md#the-extension-entry)).

- **Specialists run inside the same process.** They have no launch line, environment or `--approve` of their own. Their tools come from their agent file, and the root passes the model and thinking level from the route table with each launch ([extensions.md](extensions.md#specialists-as-package-agents), [providers.md](providers.md#routing)).
- **Environment.** Before each run of the root, the extension sets `HOLYAGENT_HOST=pi`, `HOLYAGENT_WORKFLOWS`, `PI_CODEMODE_MAX_WORKERS` (from `pi.codemode.maxWorkers`) and `PI_CACHE_RETENTION=long`. A value you set for the last two stays.
- **Pi's settings.** `holyagent setup` writes `codemode.mode` to Pi's `settings.json`, and a few package settings, only where a key is unset and differs from the package's own default. `holyagent setup --undo` takes them back, and `holyagent doctor` names files that lack keys ([installation.md](installation.md#what-setup-and-doctor-do)).

Not built yet: setting Pi's `npmCommand` to `bun`, so that Pi installs its packages with Bun.

HolyAgent sets neither `PI_SKIP_VERSION_CHECK` nor `PI_OFFLINE` for your sessions. Its own records, such as Intents and Assignments (the tasks it hands to specialists), stay in HolyAgent's state and not in Pi's.

### Cache retention

`PI_CACHE_RETENTION=long` asks for a longer prompt cache where the provider offers one. HolyAgent sets it for the root and its specialists, because both wait: the root between steps, and a specialist for long commands. A cache that ends during the wait has to be written again whole.

If your commands are all short, `HOLYAGENT_SUBAGENT_CACHE_RETENTION=short` gives the specialists Anthropic's five-minute cache, which costs less to write. If you set `PI_CACHE_RETENTION` yourself, it stays. See [caching](caching-and-subagents.md#prompt-caching-in-pi).

## Files and locations

From here on, the page is about Pi itself, read at 1.4.0 unless a source says otherwise.

Your Pi files live in the agent directory, `~/.pi/agent` by default. `PI_CODING_AGENT_DIR` moves it, as does the SDK's `agentDir` ([configuration.md L7-L9][config-7], [environment-variables.md L81][env-81]). It holds ([configuration.md L11-L24][config-11]):

| Path in the agent directory                                              | Purpose                                                         |
| ------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `settings.json`                                                          | preferences, defaults, resource paths, package declarations     |
| `keybindings.json`                                                       | key bindings                                                    |
| `mcp.json`                                                               | MCP servers for every project                                   |
| `models.json`                                                            | compatible endpoints, custom models, model overrides            |
| `auth.json`                                                              | saved API keys and OAuth credentials                            |
| `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD` | your instructions                                               |
| `SYSTEM.md`, `APPEND_SYSTEM.md`                                          | replace or add to the system prompt                             |
| `extensions/`, `skills/`, `prompts/`, `themes/`                          | your resources                                                  |
| `trust.json`                                                             | saved trust decisions ([security.md L67-L71][security-67])      |
| `sessions/`                                                              | sessions, by working directory ([sessions.md L50][sessions-50]) |

A project's files live in `.pi/` under the working directory: `settings.json`, `mcp.json`, `SYSTEM.md`, `APPEND_SYSTEM.md`, `extensions/`, `skills/`, `prompts/` and `themes/` ([configuration.md L26-L37][config-26]). The name `.pi` comes from `piConfig.configDir` in Pi's `package.json` ([package.json L6-L8][package-6]).

Editors can use Pi's schemas, `https://pi.dev/schemas/settings.schema.json` and `models.schema.json` ([settings.md L5][settings-5], [models.md L51][models-51]). After you edit a file by hand, run `/reload` ([configuration.md L5][config-5]).

## Precedence

- **Settings.** A project's `.pi/settings.json` wins over yours. Nested objects merge, and any other value replaces yours, but the lists `packages`, `extensions`, `skills`, `prompts` and `themes` are combined. A `defaultTools` made only of `+name` and `-name` entries edits the inherited list ([settings.md L3][settings-3], [L148-L163][settings-148], [settings-manager.ts L60-L146][settings-manager-60]).
- **Trust comes first.** Project settings apply only after you trust the project. `sessionDir` is the exception ([configuration.md L3][config-3]).
- **The command line wins over settings.** `--tools`, `--no-tools` and `--no-builtin-tools` override `defaultTools`. `--session-dir` beats `PI_CODING_AGENT_SESSION_DIR`, which beats `sessionDir` ([settings.md L58-L60][settings-58], [L66][settings-66], [cli.md L96-L97][cli-96]).
- **Credentials.** `--api-key`, then `auth.json`, then `apiKey` in `models.json`, then environment variables or ambient cloud credentials ([models.md L23][models-23]).
- **System prompt files.** A trusted project's `SYSTEM.md` or `APPEND_SYSTEM.md` replaces yours of the same name. They are not combined ([configuration.md L39][config-39]).
- **Instruction files** load from the agent directory, the working directory and its parents. `AGENTS.override.md` replaces `AGENTS.md` and `CLAUDE.md` only in its own folder. They need no trust, and `-nc` or `--no-context-files` turns them off ([configuration.md L41-L47][config-41], [cli.md L214][cli-214]).

## Project trust

Pi asks whether you trust a project before it loads the project's own resources: `.pi/settings.json`, `.pi/mcp.json`, `.pi/extensions|skills|prompts|themes`, `.pi/SYSTEM.md`, `.pi/APPEND_SYSTEM.md` and `.agents/skills` ([security.md L35-L45][security-35]).

It decides in this order ([security.md L59-L73][security-59], [settings.md L36][settings-36]):

1. `--approve` or `--no-approve`.
2. An extension's `project_trust` handler, from a user-level or `-e` extension only.
3. A saved decision. The closest parent folder wins.
4. `defaultProjectTrust` in your agent directory: `ask` by default.

Print, JSON and RPC modes cannot show the question. If nothing else decides there, `always` loads the project's resources, and `ask` and `never` skip them ([security.md L75-L82][security-75]).

Trust does not limit what a tool call can do ([security.md L33][security-33]).

## Settings keys most relevant to HolyAgent

These are keys of Pi's `settings.json`. The [full reference][settings-17] is Pi's own, read here at 1.7.0. HolyAgent's setup sets only `codemode.mode` among them, and the root's startup model when you enable its provider ([installation.md](installation.md#what-setup-and-doctor-do)).

| Key                                                                                                | Meaning and default                                                                         | Source               |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------- |
| `defaultProvider`, `defaultModel`                                                                  | startup provider and model, default automatic                                               | [L13-L14][s17-13]    |
| `defaultThinkingLevel`                                                                             | `off` to `max`, default `medium`                                                            | [L15][s17-15]        |
| `modelThinkingLevels`                                                                              | thinking level per `provider/modelId`                                                       | [L16][s17-16]        |
| `enabledModels`                                                                                    | model patterns for startup and cycling                                                      | [L18][s17-18]        |
| `cacheWarming`                                                                                     | `off`, `streaming` or `idle`, default `idle`, global only                                   | [L24-L26][s17-24]    |
| `notices.cacheMisses`, `notices.cacheWarming`, `notices.compactionCosts`, `notices.reasoningDrops` | notices in the transcript, all off by default                                               | [L20-L23][s17-20]    |
| `defaultProjectTrust`                                                                              | `ask`, `always` or `never`, agent directory only                                            | [L39][s17-39]        |
| `defaultTools`                                                                                     | startup tools, default `read`, `bash`, `edit`, `write`; takes `+name` and `-name`           | [L45][s17-45]        |
| `codemode.mode`, `codemode.inlineBudget`                                                           | how `codemode` presents other tools (`on`, `only`), and its description token budget (3000) | [L46-L47][s17-46]    |
| `sessionDir`                                                                                       | where sessions are stored                                                                   | [L69][s17-69]        |
| `compaction.*` (`enabled`, `reserveTokens`, `keepRecentTokens`, `modelOverrides`)                  | automatic compaction                                                                        | [L76-L79][s17-76]    |
| `transport`                                                                                        | `auto`, `sse`, `websocket` or `websocket-cached`                                            | [L127][s17-127]      |
| `retry.*`                                                                                          | retries, by the agent and by the provider                                                   | [L131-L137][s17-131] |
| `shellPath`, `shellCommandPrefix`, `npmCommand`                                                    | shell and package manager commands                                                          | [L145-L148][s17-145] |
| `packages`, `extensions`, `skills`, `prompts`, `themes`                                            | resource and package lists                                                                  | [L158-L162][s17-158] |

HolyAgent leaves the `notices.*` settings to you. They change what Pi shows, not what it sends. Pi 1.6.1 and 1.7.0 copy an old `showCacheMissNotices` value to all four, and an explicit notice setting wins ([settings-manager.ts L412-L425][settings-manager-17]).

## Environment variables relevant to a host

| Variable                              | What it does                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `PI_CODING_AGENT_DIR`                 | Picks the Pi profile. Pi 1.7.0 also accepts `--agent-dir`                        |
| `PI_CODING_AGENT_SESSION_DIR`         | Picks where sessions are stored                                                  |
| `PI_OFFLINE=1`                        | Stops the automatic startup requests to pi.dev, model catalog refreshes included |
| `PI_SKIP_VERSION_CHECK=1`             | Skips only the interactive version check                                         |
| `PI_CACHE_RETENTION=long`             | Asks for a longer cache ([above](#cache-retention))                              |
| `PI_CODEMODE_MAX_WORKERS`             | Concurrent codemode workers per process. Pi defaults to 2, and HolyAgent sets 4  |
| `AI_AGENT=pi`, `PI_CODING_AGENT=true` | Set by Pi in the processes it starts                                             |

Pi's `bash` tool also passes on the session id and file, the provider and model, and the reasoning level. Pi 1.7.0 removed the install and update ping, `PI_TELEMETRY` and `enableInstallTelemetry` ([release notes](https://github.com/earendil-works/pi/releases/tag/v1.7.0)).

Sources: Pi's environment variables at 1.7.0 ([L15-L30][env17-15], [L81-L88][env17-81]) and its command line flags ([cli.md L55-L110][cli-55]). An extension can keep data with a session through `pi.appendEntry()` ([extensions.md L337-L355][ext-337]).

[cli-55]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L55-L110
[cli-96]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L96-L97
[cli-214]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L214
[config-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L3
[config-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L5
[config-7]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L7-L9
[config-11]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L11-L24
[config-26]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L26-L37
[config-39]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L39
[config-41]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L41-L47
[env-81]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/environment-variables.md#L81
[env17-15]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/environment-variables.md#L15-L30
[env17-81]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/environment-variables.md#L81-L88
[ext-337]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L337-L355
[models-23]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L23
[models-51]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L51
[package-6]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/package.json#L6-L8
[s17-13]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L13-L14
[s17-15]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L15
[s17-16]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L16
[s17-18]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L18
[s17-20]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L20-L23
[s17-24]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L24-L26
[s17-39]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L39
[s17-45]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L45
[s17-46]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L46-L47
[s17-69]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L69
[s17-76]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L76-L79
[s17-127]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L127
[s17-131]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L131-L137
[s17-145]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L145-L148
[s17-158]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#L158-L162
[security-33]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L33
[security-35]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L35-L45
[security-59]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L59-L73
[security-67]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L67-L71
[security-75]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L75-L82
[sessions-50]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sessions.md#L50
[settings-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L3
[settings-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L5
[settings-17]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md
[settings-36]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L36
[settings-58]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L58-L60
[settings-66]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L66
[settings-148]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L148-L163
[settings-manager-17]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/src/core/settings-manager.ts#L412-L425
[settings-manager-60]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/settings-manager.ts#L60-L146
