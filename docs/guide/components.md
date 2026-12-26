# What HolyAgent installs

HolyAgent is a plugin or package for the coding tool you already use, plus a command line that sets it up and checks it. This page lists the pieces, where each one comes from, and what setup and doctor do with them.

To install it, start from [INSTALL.md](../../INSTALL.md) or the [quickstart](usage.md#install).

| Piece                                               | Who installs it                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Node.js, Bun, Git, the GitHub CLI                   | You, with your system's usual installer ([requirements](../install/requirements.md)) |
| Claude Code, Codex, T3 Code, Pi                     | You, from each vendor                                                                |
| The [Claude Code plugin](../install/claude-code.md) | You, with two `claude plugin` commands                                               |
| The Pi package and the `holyagent` commands         | You, with npm, Bun or mise; `holyagent setup pi` registers it with Pi                |
| ctx7, for looking up documentation                  | `holyagent setup`, unless you already have it                                        |
| The packages behind Pi's capabilities               | `holyagent setup pi`                                                                 |

HolyAgent has no installer for the things it needs, and it never installs the coding tools themselves. If T3 Code runs on Windows and does not start Pi through WSL, install Pi and HolyAgent on Windows.

Your defaults go in `~/.holyagent/config.json`, and a project can override them ([configuration](../pi/configuration.md#the-user-level-config)).

## mise, Node, Bun, gh

Use each platform's own installer:

| Tool     | WSL Ubuntu                                                                                     | Windows                                                       |
| -------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Node LTS | `apt`, from [NodeSource](https://github.com/nodesource/distributions)                          | `winget`                                                      |
| `gh`     | `apt`, from [GitHub's repository](https://github.com/cli/cli/blob/trunk/docs/install_linux.md) | `winget`                                                      |
| Bun      | The [official script](https://bun.com/install), into `~/.bun`                                  | The [official script](https://bun.com/install), into `~/.bun` |

Pi needs Node 22.19 or newer, and ctx7 needs 22.13. Put Bun's global bin directory on your `PATH`.

You need mise only to [develop this repository](../maintain/development.md#getting-mise), not to use HolyAgent. Use stable Bun for both ([toolchain](../install/requirements.md#development-toolchain)).

## Web tools

In Claude Code, HolyAgent searches the web with Claude Code's own `WebSearch` and `WebFetch`, so you need no extra connector or account. Only the readers (`light-reader`, `default-reader` and `heavy-reader`) have them. The root and everyone else delegate web work to a reader, which keeps those tools out of the context of agents that never use them. When a web tool is missing, denied or failing, a reader reports it as a blocker and does not guess.

Setup never touches `permissions.deny`. A deny of `WebSearch` and `WebFetch` would reach the readers and every agent outside HolyAgent, so add one only if you send web work through an MCP server of your own. If an earlier setup left that deny, remove the two entries by hand before you use the readers, or run `holyagent setup claude --undo`, which also takes back every other key it recorded in that file.

Pi has [its own web tools](../pi/extensions.md#web-tools).

### Your own MCP servers

The root can use every MCP server in your session, yours included. Specialists cannot: each one lists the tools it may use. Readers and writers have only built-in tools. Visual agents and inspectors also have the browser and computer-use servers HolyAgent lists.

The reason is cost. A writer that inherited every connector started at about 65k tokens of context, on every call, against 30k for a reader.

## Context7 CLI

`ctx7` looks up the current documentation of a library, and a local setup requires it. Setup uses the one you have, from your `PATH`, Bun's global folder, mise, or HolyAgent's own tool folder. If it finds none, it installs one with Bun in HolyAgent's tool folder and tells you the path without changing your `PATH`. If mise may have one but that cannot be verified, setup stops there and does not install a second copy.

It then checks the version, one public library lookup and one documentation answer, in a throwaway profile with no account or key. If the service refuses or cannot be reached, that check fails. A preview or `--skip-ctx7` leaves it unchecked.

Setup never runs `ctx7 setup`, signs in, or changes credentials you have. Plain `holyagent doctor` only checks that the command is there. ([Context7 CLI](https://context7.com/docs/clients/cli))

## What `holyagent setup` and `holyagent doctor` do

Setup runs in steps. Each one looks at what is already there and changes only what is missing. A failed step is reported and the others still run.

1. **ctx7**, as above.
2. **Pi capabilities.** `--<capability> true|false` writes `pi.features.<key>` to the config of the scope. `--form headless|normal` overrides what setup detects about the machine, and the form decides which packages each capability brings ([capabilities](../pi/configuration.md#capabilities)).
3. **Pi packages.** Setup installs each package your config enables that Pi does not list at its pinned range, with `pi install npm:<name>@<pin>`. It removes one your config no longer selects, with `pi remove npm:<name>`, but only when setup installed it. Any other stays, with a `~` line that names the command.
4. **Pi tool settings.** Setup writes the settings those packages read, only where a key is unset and differs from the package's default. A file that is not a JSON object is reported and left alone.
5. **Claude Code settings.** Setup adds the missing [user settings](usage.md#user-settings).

Which of these run depends on what you set up. `holyagent setup pi` does the Pi steps and `holyagent setup claude` the Claude Code one. `holyagent setup agy` writes the plugin for the [Antigravity CLI](../install/antigravity.md), and `holyagent setup t3-code` the [T3 Code settings](t3-code.md#t3-codes-own-settings) you choose. The Pi steps are skipped in a claude.ai cloud session. While `pi.enable` is `false`, setup installs and removes nothing. Turning it off with `holyagent settings set pi.enable false` is what [takes back what setup recorded](usage.md#turning-an-integration-off).

Setup does not install the Claude Code plugin or Pi. `--undo` takes back only settings, each while it still has the value setup wrote; ctx7 and the Pi packages stay.

### Scopes on Pi

`--scope user` works on Pi's global settings and reads only your own config, so the repository you are in cannot remove a global package. `project` and `local` both work on the project's `.pi/settings.json`, with `-l`, in the project folder. They read its npm and Pi settings, so use them only in a repository you trust.

In a project, a key that your global file already sets is left out, and a `.pi` folder or file that is a symlink is refused. Billion Context's setting exists only at user scope. The details are in [Pi installation](../pi/installation.md#what-setup-and-doctor-do), and the rules for picking a Claude Code scope are in [Install scopes](usage.md#which-scope-a-command-uses).

### Doctor

`holyagent doctor [--scope user|project|local] [--fix]` prints one line per check and exits 1 when any fails.

| Check       | Passes when                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun`       | It is on `PATH`                                                                                                                                                                                               |
| `ctx7`      | It is on `PATH`, or installed by Bun, mise or HolyAgent                                                                                                                                                       |
| T3 Code, Pi | T3 Code has been opened once. `pi` is on `PATH` at the pinned version or newer, Node.js is 22.19 or newer, the HolyAgent package is in Pi's settings, and so is every package your config enables, at its pin |
| `settings`  | The settings file of the scope has the keys setup writes                                                                                                                                                      |

There are two doctors, and they look at different things. The one in your terminal expects T3 Code and Pi and does not read Claude Code's settings. The one in the Claude Code plugin, which the agent runs in a session, checks the settings, and looks at Pi only when Pi is in use (`HOLYAGENT_HOST=pi`, or `pi` on `PATH`). Otherwise it prints `~ pi: not in use` and nothing fails. In a cloud session it skips Pi. `pi.enable` set to `false` skips the Pi checks in both.

You also get the form, a line per capability, and a `~ tool settings <file> lacks <keys>` hint for a Pi settings file that is missing something, which fails nothing.

`--fix` runs the setup steps behind a failing check and checks again. It never installs Bun, Pi, Node.js or Pi packages; for those, the line shows the command.

### In a Claude Code session

You rarely run any of this by hand there. When ctx7 or a required key is missing, the [session-start hook](hooks.md) adds a line, and the root runs the setup skill (`/holyagent:setup`) before your task. In a cloud session with no compaction window, another line says that the session compacts at the model's default.
