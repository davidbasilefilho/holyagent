# Requirements

Before installing HolyAgent, make sure you have the tools required by the coding agent you use. Then follow its guide in [INSTALL.md](../../INSTALL.md).

| Integration             | What you need                                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code             | Claude Code 2.1.295 or later, Bun, Node.js LTS (22.13+), Git, and `gh` signed in                                                                                                  |
| T3 Code with Pi         | T3 Code, Pi (0.80.5+), Node.js 22.19 or later, Bun, Git, and `gh` signed in. On Windows, Git Bash is needed only if you turn [just-bash](../guide/pi.md#shell-with-just-bash) off |
| Native Codex            | Codex CLI 0.177.0 or later ([details](../../packages/integrations/codex/README.md)), Bun, Node.js LTS (22.13+), Git, and `gh` signed in                                           |
| Antigravity CLI (`agy`) | `agy` signed in with a Google account, Bun, Node.js LTS, Git, and `gh` signed in                                                                                                  |
| Developing HolyAgent    | mise, which installs the rest of the development toolchain                                                                                                                        |

Optional Pi capabilities (such as browser automation or desktop control) have additional requirements listed in [Pi capabilities](../guide/settings.md#pi-capabilities).

## What each tool is for

- **Bun** runs HolyAgent's hooks and CLI. Because the Claude Code plugin invokes `bun` directly without a shell, Bun's bin folder must be on Claude Code's `PATH`. Bun does not install Pi.
- **Node.js LTS** runs `ctx7` (needs 22.13 or later) and Pi (needs 22.19 or later). Install it using your operating system's normal installer (for example, NodeSource on WSL Ubuntu or `winget` on Windows).
- **Pi** is needed only for T3 Code with Pi. Install it from the [official Pi quickstart](https://docs.pi.dev/latest/quickstart) or with `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest`, then follow [T3 Code with Pi](t3-pi.md).
- **Git** and **`gh`** handle commits, branches, pull requests, and CI checks. Sign in with `gh auth login` or set `GH_TOKEN`. Commits always go out under your own Git identity ([commit authorship](../guide/commit-authorship.md)).
- **mise** is needed only if you develop HolyAgent itself; it manages this repository's commands and pinned tools.

## Supported environments

HolyAgent officially supports [Claude Code](claude-code.md) (both local and in Anthropic's cloud), [T3 Code with Pi](t3-pi.md), and [native Codex](codex-native.md). Using Pi inside T3 Code is the supported way to run Pi. The [Antigravity CLI](antigravity.md) integration is an initial version tested on Linux only, and [Managed Codex Cloud](codex-cloud.md) is experimental and untested.

## Host versions

Install your host's current stable release if you do not have one yet, and update through your original installer if yours is too old. HolyAgent checks for the features it needs rather than locking you to one exact version:

- **Pi:** the extension checks for the features it needs at startup and stays inactive if one is missing.
- **Claude Code:** requires [2.1.295 or later](#claude-code-version).
- **Codex:** setup checks that your Codex CLI includes its marketplace and plugin commands. Engineering and review specialists run GPT-6.3 Astra, which requires Codex CLI 0.177.0 or later. Three optional setup features (`--root-only-catalog`, repairing old defaults, and new-profile prompts) require stable Codex 0.172.0 or later ([Codex startup guide](../../packages/integrations/codex/README.md)).

## Claude Code version

Install or update Claude Code to 2.1.295 or later ([Anthropic's setup guide](https://code.claude.com/docs/en/setup)). HolyAgent never switches your Claude Code release channel or downgrades your install.

| Feature HolyAgent uses                                               | Minimum Claude Code version |
| -------------------------------------------------------------------- | --------------------------- |
| `subagentPromptCacheTtl`                                             | 2.1.242                     |
| Per-model `effortLevel` in `modelSettings`                           | 2.1.251                     |
| Shorthand `attribution: false` (setup writes the object form)        | 2.1.281                     |
| Per-model `autoCompactWindow` in `modelSettings` (100000 to 1000000) | 2.1.288                     |
| Hook `onFailure: "block"` (used by the `workflow` hook)              | 2.1.295                     |

- **Models:** the root agent and the `default` and `heavy` specialists use Claude Code's `opus` alias, while `light` specialists use `sonnet`. On Claude Code 2.1.354 (observed 2026-12-21), those aliases resolve to Opus 5.6 and Sonnet 5.6 on the Anthropic API; earlier versions resolve to 5.5.
- **Workflows:** workflow support depends on your plan and Claude Code settings. Setting `enableWorkflows: false`, `disableWorkflows: true`, or `CLAUDE_CODE_DISABLE_WORKFLOWS=1` turns workflows off, and HolyAgent's `plan` command recommends direct specialist launches instead ([cache and workflows](../reference/cache-and-workflows.md)).
- **Root agent:** because Claude Code is retiring plugin-set default agents, setup writes `agent: "holyagent:holyagent"` to your settings whenever `agent` is unset. You can also [start the root by name](claude-code.md#start-the-root-by-name).

## Native Windows

Claude Code runs the HolyAgent plugin natively on Windows—no WSL or POSIX shell is required.

In a standard PowerShell window (5.1 or 7), install Git, Node.js LTS, and `gh` using `winget`, and install Bun using its [official installer](https://bun.com/install). Start Claude Code from a shell where `bun.exe` is on your `PATH`.

- **Hooks** run `bun.exe` directly and do not need Git Bash.
- **Agent CLI:** installing HolyAgent with npm provides a native `holyagent-cli` command. You can also run the plugin's bundled CLI directly with Bun ([How the hooks start](../guide/hooks.md#how-the-hooks-start)).
- **Pi:** Pi's built-in `bash` tool requires Git Bash, but you do not need Git Bash while [just-bash](../guide/pi.md#shell-with-just-bash) is enabled (the default).
- **Developing HolyAgent:** all `mise` tasks and Git hooks run on Bun, so POSIX utilities are not required.

One Windows caveat: HolyAgent assumes `ctx7` stores its config under `~/.config` as on Linux; `ctx7` may use a different folder on Windows.

## For contributors and maintainers

- **Development toolchain:** `mise` installs the pinned versions from `mise.lock`: Bun 1.5+ (package manager, runtime, test runner, bundler, `bun check` on TypeScript 7.1, `bun lint`, and `bun fmt`), Node.js LTS, `hk` 2, and `arbitre` 3. `eslint-plugin-jsdoc` is the only extra lint plugin loaded by `bun lint`. See [Development](../maintain/development.md#commands).
- **Claude Code CI validation:** Linux CI runs `claude plugin validate` on the plugins and marketplace using the `@anthropic-ai/claude-code` version in `bun.lock` with a fresh home and isolated network, allowing only the expected missing-version warning ([decisions](../reference/decisions.md#the-plugins-version-is-its-commit)).
