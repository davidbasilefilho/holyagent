# What HolyAgent installs

HolyAgent adds a host plugin or package plus two command-line tools: `holyagent` for you to run in your terminal, and `holyagent-cli` for your coding agents to run behind the scenes. HolyAgent never installs system prerequisites or coding hosts themselves.

| Piece                                           | Who installs it                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Node.js LTS, Bun, Git, and `gh`                 | You, via your platform installer ([requirements](../install/requirements.md)) |
| Claude Code, Codex, T3 Code, Pi, and `agy`      | You, from each vendor                                                         |
| [Claude Code plugin](../install/claude-code.md) | You, via `claude plugin marketplace add` and `claude plugin install`          |
| npm `holyagent` CLI and Pi package              | You, via `npm`, `bun`, or `mise`; `holyagent setup pi` registers it with Pi   |
| [The native program](#the-native-program)       | The Claude Code plugin, in the background at the start of a session           |
| `ctx7` (Context7 documentation CLI)             | `holyagent setup`, unless you already have it installed                       |
| Pi capability packages                          | `holyagent setup pi`                                                          |

Your personal defaults live in `~/.holyagent/config.json`, and individual projects can override permitted keys in `.holyagent/config.json` ([Settings](settings.md)).

## The native program

HolyAgent has a program of its own, written in [Blood](https://github.com/anomalyco/blood), that answers most hooks and `holyagent-cli` commands in a few milliseconds without starting Bun. The Claude Code plugin downloads it, checks its checksum, and uses it from then on; Pi uses the same copy when it belongs to the same build. It exists for Linux on `x64` and macOS on Apple silicon.

Where it is missing, the same work runs in JavaScript with the same results. Only two features need it: [the daily cleanup](hooks.md#the-daily-cleanup) and [reading your Claude Code sessions for telemetry](telemetry.md#your-claude-code-sessions). `HOLYAGENT_AOT=off` turns it off ([how it is built and checked](../maintain/aot-builds.md)).

## Documentation lookup (`ctx7`)

Local setup checks for `ctx7`, which lets agents look up version-pinned library documentation without relying on stale memory. If you already have `ctx7` installed on your `PATH`, in Bun's global bin folder, in `mise`, or in HolyAgent's tool folder, setup reuses it. Otherwise setup installs `ctx7` with Bun inside HolyAgent's own private tool folder without modifying your `PATH` or Bun globals.

Setup then tests one anonymous public lookup to make sure documentation lookups work (pass `--skip-ctx7` if your network blocks npm or Context7). Setup never runs `ctx7 setup` and never asks for or stores a Context7 API key.

## Web tools and MCP servers

- **Claude Code:** the root agent and every specialist except visual inspectors use Claude Code's built-in `WebSearch` and `WebFetch`. Setup never disables them.
- **Your own MCP servers:** the root can use every MCP server configured in your session. Readers and writers receive only built-in tools—saving roughly 35,000 tokens of unused connector definitions per specialist call—while visual specialists and inspectors receive only HolyAgent's visual and screen tools.
- **Pi:** web tools and provider MCP servers are controlled by `pi.features.web`, `pi.features.minimaxMcp`, and `pi.features.zaiMcp` ([Tools on Pi](pi.md#tools-and-reused-pi-packages)).

## What `holyagent setup` and `holyagent doctor` do

`holyagent setup <target>` runs only the steps needed for the host you picked (`pi`, `claude`, `codex`, `agy`, or `t3-code`), skipping anything already in place:

1. **`ctx7`:** reuses or installs `ctx7` and verifies an anonymous lookup.
2. **Pi capabilities and packages (`setup pi`):** saves any `--<capability> true|false` choices, checks whether your machine has a desktop display, installs packages for enabled capabilities, and removes packages that setup previously installed for disabled ones.
3. **Pi and T3 Code settings (`setup pi`, `setup t3-code`):** fills in missing defaults without overwriting settings you already customized.
4. **Claude Code settings (`setup claude`):** fills in missing [Claude Code user settings](usage.md#user-settings).
5. **Codex and Antigravity (`setup codex`, `setup agy`):** writes profile files, instructions, and local plugin files ([Native Codex](../install/codex-native.md), [Antigravity CLI](../install/antigravity.md)).

Passing `--undo` removes only unchanged settings that setup recorded adding (leaving `ctx7` and Pi packages in place). Turning an integration off with `holyagent settings set <integration>.enable false` removes both recorded settings and recorded Pi packages ([exact details](setup-surfaces.md#what-turning-an-integration-off-takes-back)).

### Checking your setup with `doctor`

Run `holyagent doctor` (with optional `--scope user|project|local`, `--form headless|normal`, or `--fix`) to verify your environment. Each line starts with `ok`, `FAIL` (with the command to fix it), or `~` (an informational note), and the command exits 1 if any check fails:

- **Terminal `holyagent doctor`:** checks Bun, `ctx7`, T3 Code, Pi (including Node.js 22.19+, the HolyAgent package, capability packages, tool settings, and T3 settings), `agy` when enabled, and any enabled council members. It does not read Claude Code's settings.
- **Claude Code plugin doctor:** checks Claude Code settings, plugin updates, `ctx7`, enabled council members, and Pi only when Pi is active (skipped in cloud sessions or when `pi.enable` is `false`).
- **`--fix`:** runs setup steps to repair failed checks, but it never installs Bun, Pi, Node.js, or Pi packages automatically.
