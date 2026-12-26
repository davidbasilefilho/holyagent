# Requirements

What you need depends on where you work. Install what your row names, then go back to your [install guide](../../INSTALL.md).

| You work in              | You need                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code              | Claude Code 2.1.295 or later, Bun, Node.js LTS, Git, and `gh` signed in                                                                  |
| T3 Code with Pi          | T3 Code, Pi, Node.js 22.19 or newer, Bun, Git, and `gh` signed in. On Windows, also Git Bash if you turn [just-bash](../pi/shell.md) off |
| Native Codex             | The Codex CLI ([versions](../../packages/integrations/codex/README.md)), Bun, Node.js LTS, Git, and `gh` signed in                       |
| This repository's source | mise, which installs the rest                                                                                                            |

## What each one is for

**Bun** runs HolyAgent's hooks and its command line. The Claude Code plugin starts `bun` directly, with no shell, so Bun's folder must be on the `PATH` of the Claude Code process. If it is not, you see the system's own error, not a message from HolyAgent ([hooks](../guide/hooks.md)). Bun does not install Pi.

**Node.js LTS** runs ctx7, the documentation lookup, which needs 22.13 or later, and Pi, which needs 22.19 or later. Use your system's usual installer: NodeSource on WSL Ubuntu, `winget` on Windows. ctx7's own Context7 rule also calls `npx ctx7@latest` while you work.

**Pi** is only for T3 Code. Keep a compatible one on your `PATH`. For a new one, use the [official installer](https://docs.pi.dev/latest/quickstart) or `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest`, then follow the [quickstart](../guide/usage.md#install).

**Git** makes every commit, branch and push.

**`gh`** opens pull requests and follows CI. Sign in with `gh auth login` or set `GH_TOKEN`. Commits use the identity in your Git config, and HolyAgent [refuses to commit as an agent](../guide/commit-authorship.md).

**mise** is for developing this repository. It holds the repository's commands and pins stable Bun and hk; Node follows `lts`. The commands are Bun scripts, so they run on Windows too.

Optional capabilities have [requirements of their own](../pi/configuration.md#capabilities).

## Supported environments

HolyAgent maintains official support for [Claude Code, on your machine and in its cloud](claude-code.md), [T3 Code with Pi](../guide/usage.md#install), and [native Codex](codex-native.md). T3 Code is the supported way to use Pi. The [Antigravity CLI](antigravity.md) has a first version, not yet checked with a real model.

Codex Cloud is untested (pull requests welcome) and has [its own setup and checks](codex-cloud.md).

## Versions of the tools you already have

If your Claude Code, Codex or Pi works, keep it. If one is missing, install the vendor's stable release. If one is too old, update it the way you installed it, and check first that the stable release really is newer.

HolyAgent's releases and tests may name exact versions, so that others can repeat them. That is no reason to replace a working one. Nothing compares your version with a single exact number:

- **Pi:** the extension asks for the features it needs and stays off where one is missing.
- **Claude Code:** [documented minimums](#claude-code-version), and no pin.
- **Codex:** setup checks that the commands it calls exist and take its flags.

Three optional parts of Codex setup need stable Codex 0.172.0 or newer: the root-only mode (`--root-only-catalog`), the config repair, and the question input for a new profile. That was the first release they were checked against, and no feature test can show whether Codex really enforces a delegation limit. Older and prerelease versions keep the ordinary setup, which leaves delegation to your Codex settings ([Codex setup guide](../../packages/integrations/codex/README.md)).

## Claude Code version

You need Claude Code 2.1.295 or later. Install or update it with [Anthropic's instructions](https://code.claude.com/docs/en/setup). The `stable` channel can be behind `latest`, and even behind the version you have. HolyAgent never changes your channel or downgrades you.

| Feature                                                                     | Needs   |
| --------------------------------------------------------------------------- | ------- |
| `subagentPromptCacheTtl`                                                    | 2.1.242 |
| `effortLevel` per model in `modelSettings`                                  | 2.1.251 |
| The short form `attribution: false` (setup writes the longer, older form)   | 2.1.281 |
| `autoCompactWindow` per model in `modelSettings` (100000 to 1000000 tokens) | 2.1.288 |
| A hook's `onFailure: "block"`                                               | 2.1.295 |

These come from Claude Code's [hooks](https://code.claude.com/docs/en/hooks.md), [sub-agents](https://code.claude.com/docs/en/sub-agents.md) and settings pages. What setup writes is under [User settings](../guide/usage.md#user-settings).

**Which models you get.** The root and the `default` and `heavy` agents use the `opus` alias, and the `light` agents use `sonnet`. Claude Code 2.1.354 turns those into Opus 5.6 and Sonnet 5.6 on the Anthropic API (observed on 2026-12-21). An earlier version runs Opus 5.5 and Sonnet 5.5.

**What is tested.** CI uses the `@anthropic-ai/claude-code` version in `bun.lock`. On Linux it runs `claude plugin validate` on the plugins and the marketplace and fails on any error or warning except the missing version, which is [on purpose](../reference/decisions.md#the-plugins-version-is-its-commit). It does so with a fresh home, no credentials and an isolated network. Unit tests do not start Claude Code. The hooks' `if` patterns and the way they start were also tried by hand on 2.1.310. Anthropic's hooks page gives no minimum version for either.

**Workflows** depend on your plan and settings. `enableWorkflows: false`, `disableWorkflows: true` or `CLAUDE_CODE_DISABLE_WORKFLOWS=1` turns them off, and `plan` then recommends launching agents directly ([workflows](../reference/cache-and-workflows.md)). Only the `workflow` hook uses `onFailure: "block"`.

**The agent setting.** Setup writes the root agent to your settings where `agent` is unset. The plugin does not set it, because Claude Code is retiring that. You can also [start the root by name](claude-code.md#start-the-root-by-name).

## Native Windows

Claude Code runs the plugin on Windows without WSL and without a POSIX shell. The maintainer has tested it on a Windows machine.

Open a normal PowerShell window (5.1 or 7), not an elevated one. Install Git, Node LTS and `gh` with `winget`, and Bun with its [official script](https://bun.com/install). Then start Claude Code from a window that sees Bun.

- **Hooks** need `bun.exe` on `PATH`, and no Git Bash. Claude Code's own Bash tool uses Git Bash when you have it, and PowerShell otherwise.
- **The agent CLI** by hand: npm installs a native `holyagent-cli`. The Bun form in [How the hooks start](../guide/hooks.md#how-the-hooks-start) works in PowerShell, cmd and bash.
- **Pi**'s own `bash` tool needs Git Bash from Git for Windows. HolyAgent replaces that tool with [just-bash](../pi/shell.md) by default, which does not, so you need Git Bash only if you turn just-bash off. HolyAgent's own calls start Bun directly, and Pi's instructions name the installed `scripts/holyagent-cli.js` and its Bun config by full path ([Pi on Windows](../pi/orchestration.md#ci-and-windows)).
- **Developing here** needs no `grep`, `env` or `/dev/null`, because the tasks (such as `scripts/prepare.ts`) and Git hooks run on Bun.

One thing to watch: HolyAgent assumes ctx7 keeps its files where it does on Linux (`~/.config`), and ctx7 may not put them there on Windows. The path handling is also unit tested with Windows separators, and the way the hooks start follows Claude Code's documentation.

## Development toolchain

mise installs stable Bun, at the version `mise.lock` records (1.5 or later). Bun installs the dependencies, builds, tests, checks types (`bun check`, which follows TypeScript 7.1), lints (`bun lint`) and formats (`bun fmt`). The one other lint tool is `eslint-plugin-jsdoc`, pinned in Bun's lockfile and loaded by `bun lint` for `require-jsdoc`. The tasks are in [development](../maintain/development.md#commands).
