# Requirements

Before installing HolyAgent, make sure you have the tools required by the coding agent you use. Then follow its guide in [INSTALL.md](../../INSTALL.md).

| Integration             | What you need                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code             | Claude Code 2.1.295 or later, Bun, Node.js LTS (22.13+), Git, and `gh` signed in                                                        |
| T3 Code with Pi         | T3 Code, Pi 0.80.5 or later ([1.12.0 for Kimi, 1.10.0 for Codex](#host-versions)), Node.js 22.19 or later, Bun, Git, and `gh` signed in |
| Native Codex            | Codex CLI 0.177.0 or later ([details](../../pkg/integrations/codex/README.md)), Bun, Node.js LTS (22.13+), Git, and `gh` signed in      |
| Antigravity CLI (`agy`) | `agy` signed in with a Google account, Bun, Node.js LTS, Git, and `gh` signed in                                                        |
| Developing HolyAgent    | mise, which installs the rest of the development toolchain                                                                              |

Optional Pi capabilities (such as browser automation or desktop control) have additional requirements listed in [Pi capabilities](../guide/settings.md#pi-capabilities).

## What each tool is for

- **Bun** runs HolyAgent's CLI and every hook that [the native program](../guide/components.md#the-native-program) does not answer. Because the Claude Code plugin invokes `bun` directly, Bun's bin folder must be on Claude Code's `PATH`. Bun does not install Pi.
- **Node.js LTS** runs `ctx7` (needs 22.13 or later) and Pi (needs 22.19 or later). Install it using your operating system's normal installer (for example, NodeSource on Ubuntu or Homebrew on macOS).
- **Pi** is needed only for T3 Code with Pi. Install it from the [official Pi quickstart](https://docs.pi.dev/latest/quickstart) or with `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest`, then follow [T3 Code with Pi](t3-pi.md).
- **Git** and **`gh`** handle commits, branches, pull requests, and CI checks. Sign in with `gh auth login` or set `GH_TOKEN`. Commits always go out under your own Git identity ([commit authorship](../guide/commit-authorship.md)).
- **mise** is needed only if you develop HolyAgent itself; it manages this repository's commands and pinned tools.

## Supported environments

HolyAgent officially supports Linux (`x64`, `arm64`) and macOS on Apple silicon with [Claude Code](claude-code.md) (both local and in Anthropic's cloud), [T3 Code with Pi](t3-pi.md), and [native Codex](codex-native.md). Windows and Intel macOS are not supported; there you can [stay on 0.5.2](upgrade.md#stay-on-052). Using Pi inside T3 Code is the supported way to run Pi. The [Antigravity CLI](antigravity.md) integration is an initial version tested on Linux only, and [Managed Codex Cloud](codex-cloud.md) is experimental and untested.

[The native program](../guide/components.md#the-native-program) exists for Linux on `x64` and for macOS on Apple silicon. On Linux `arm64` everything runs in JavaScript, without the two features that need the program.

## Host versions

Install your host's current stable release if you do not have one yet, and update through your original installer if yours is too old. HolyAgent checks for the features it needs rather than locking you to one exact version:

- **Pi:** the extension checks for the features it needs at startup and stays inactive if one is missing. Two providers need a newer Pi for their default models: Kimi K3.2 Flash needs Pi 1.12.0 and GPT-6.3 Astra needs Pi 1.10.0.
- **Claude Code:** requires [2.1.295 or later](#claude-code-version).
- **Codex:** setup checks that your Codex CLI includes its marketplace and plugin commands. Every specialist runs GPT-6.3 Astra, which requires Codex CLI 0.177.0 or later. Three optional setup features (`--root-only-catalog`, repairing old defaults, and new-profile prompts) require stable Codex 0.172.0 or later ([Codex startup guide](../../pkg/integrations/codex/README.md)).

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

## For contributors and maintainers

- **Development toolchain:** `mise` installs the pinned versions from `mise.lock`: Bun 1.5+ (package manager, runtime, test runner, bundler, `bun check` on TypeScript 7.1, `bun lint`, and `bun fmt`), Node.js LTS, `hk` 2, `arbitre` 3, and the Blood compiler. Building the Blood program also needs Clang 16 or later, which you install yourself. `eslint-plugin-jsdoc` is the only extra lint plugin loaded by `bun lint`. See [Development](../maintain/development.md#commands).
- **Claude Code CI validation:** Linux CI runs `claude plugin validate` on the plugins and marketplace using the `@anthropic-ai/claude-code` version in `bun.lock` with a fresh home and isolated network, allowing only the expected missing-version warning ([decisions](../reference/decisions.md#the-plugins-version-is-its-commit)).
