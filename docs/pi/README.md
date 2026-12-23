# HolyAgent on Pi

[Pi](https://pi.dev) is a small, open source coding agent. HolyAgent adds its way of working to it: a main agent (the root) that plans and decides, specialists that do bounded pieces of work, and reviews before anything lands.

You work in [T3 Code](t3-code.md), a desktop and web app that runs Pi for you. Start with the [install steps](../guide/usage.md#install), or the [migration guide](../guide/usage.md#migrate-to-t3-code) if you come from an older setup. These pages are for when you want to change something or understand what happens underneath.

## Find what you need

**Setting it up**

| You want to                                                  | Read                                         |
| ------------------------------------------------------------ | -------------------------------------------- |
| Use HolyAgent in T3 Code, and know what works there          | [t3-code.md](t3-code.md)                     |
| Choose where it is installed, or see what setup changes      | [installation.md](installation.md)           |
| Change a setting, or turn a feature on or off                | [configuration.md](configuration.md)         |
| Sign in to a model provider, or change which model does what | [providers.md](providers.md)                 |
| Test on an Android emulator or an iOS simulator              | [device-toolchains.md](device-toolchains.md) |

**How it behaves**

| You want to know                                   | Read                                                     |
| -------------------------------------------------- | -------------------------------------------------------- |
| Whether it asks before acting (mostly, no)         | [auto-mode.md](auto-mode.md), [approval.md](approval.md) |
| How the `bash` tool works                          | [shell.md](shell.md)                                     |
| How search works                                   | [search.md](search.md)                                   |
| How an agent sees and drives a screen or a browser | [screen.md](screen.md)                                   |

**How it is built**

| You want to know                                        | Read                                                 |
| ------------------------------------------------------- | ---------------------------------------------------- |
| What the package holds, and which Pi packages it reuses | [extensions.md](extensions.md)                       |
| How specialists and workflows run                       | [orchestration.md](orchestration.md)                 |
| How caching and context compression work                | [caching-and-subagents.md](caching-and-subagents.md) |
| What differs from Claude Code                           | [claude-parity.md](claude-parity.md)                 |
| Which `holyagent_*` tools an agent has                  | [native-tools.md](../guide/native-tools.md)          |

## What ships now and what is planned

Everything these pages describe is built, unless the page says "planned". Four things are not built yet:

- Setup does not set Pi's `npmCommand` ([installation.md](installation.md#what-you-need-first)).
- There is no walkthrough for the macOS permissions that computer use needs ([t3-code.md](t3-code.md#computer-use-through-cua-driver)).
- The live todo panel does not show in T3 Code. The tool works, so ask the root for its list ([t3-code.md](t3-code.md#dialogs-and-status-only)).
- Nothing measures the cache against its target yet ([caching-and-subagents.md](caching-and-subagents.md#cache-target)).

## The choices behind it

These explain most of what you will notice:

- **T3 Code is the interface.** HolyAgent uses its browser, dialogs, worktrees and devices, and does not rebuild them. T3 needs Pi 0.80.5 or newer.
- **Plain `pi` starts the root.** The extension puts HolyAgent's instructions in front of Pi's own ([extensions.md](extensions.md#the-extension-entry)).
- **Full access is the default.** T3 Code threads must run in Full access mode ([auto-mode.md](auto-mode.md)).
- **It reuses existing Pi packages.** HolyAgent writes its own code only where no maintained package does the job. Each package has a minimum version ([installation.md](installation.md#the-pin)).
- **Specialists and workflows run on `@tintinweb/pi-subagents`** ([orchestration.md](orchestration.md)).
- **Agents call tools through codemode**, Pi's script tool, so one step can do several things ([orchestration.md](orchestration.md#codemode)).
- **No role runs at `low` thinking**, with any provider ([providers.md](providers.md#routing)).
- **The cache matters.** The aim is that at least 95%, and ideally 98%, of input tokens come from the cache ([caching-and-subagents.md](caching-and-subagents.md#cache-target)).

## Pi in brief

Pi gives a model four tools by default (`read`, `bash`, `edit`, `write`). Everything else comes from extensions, skills, prompt templates, themes and packages ([README][readme], [index.md L1-L8][index-1], [settings.md L42][settings-42]). It runs in a terminal, in print mode, as a stream of JSON events, as an RPC process, or inside your own program through its SDK ([cli-integration.md L9-L18][cli-int-9]).

Some things it leaves out on purpose or leaves to extensions:

- **Permissions and a sandbox.** Tools run with your account's rights ([security.md L3][security-3], [README L88-L90][readme-88]).
- **Sub-agents and plan mode.** Pi has only an example that starts separate `pi` processes ([subagent/index.ts L298][subagent-298]).
- **A workflow engine.** The closest thing is `codemode`, a sandbox where the model writes JavaScript that calls other tools ([codemode.md L1-L8][codemode-1]).

### Its names, old and new

Pi is Mario Zechner's coding agent, now under Earendil Works.

- **Site and docs:** [pi.dev](https://pi.dev) and [pi.dev/docs/latest](https://pi.dev/docs/latest)
- **Source:** [github.com/earendil-works/pi](https://github.com/earendil-works/pi), formerly `badlogic/pi-mono`
- **npm package:** [`@earendil-works/pi-coding-agent`](https://www.npmjs.com/package/@earendil-works/pi-coding-agent), under the MIT license

The old npm package, `@mariozechner/pi-coding-agent`, stopped at `0.73.1` and is [deprecated](https://registry.npmjs.org/@mariozechner/pi-coding-agent). Do not rely on docs from that time. They say "No MCP." ([0.73.1 README L470-L474][readme-0731]), while MCP and codemode have been built in since 0.99.0 ([CHANGELOG.md L440][changelog-440]).

## Version risk

Pi changes quickly, about one minor release a week, so check a fact about Pi against your own version. Most of these pages read Pi 1.4.0 (2026-10-21), and the first integration and its recorded tests used 1.5.0 (2026-11-02). They were not all read again since. On 2026-11-27 the [newest release](https://github.com/earendil-works/pi/releases/tag/v1.7.0) was 1.7.0. A newer Pi is not automatically one that T3 Code or your provider works with.

Pi 1.5.0 changed some points these pages touch ([release notes](https://github.com/earendil-works/pi/releases)):

- **Tool arguments** are checked by `@earendil-works/pi-schema`, a breaking change. `Type.Refine`, `BigInt` and codecs no longer apply, while the `Type`, `Static` and `TSchema` imports still work.
- **`pi.exec`** takes `maxBuffer` and `truncated`.
- **Packages** can name a `pi.changelogPath`. The host modules (`pi-ai`, `pi-agent-core`, `pi-coding-agent`, `pi-tui`, `typebox`) go in `peerDependencies` with the range `"*"`.
- **The model catalog** moved to models.dev v2. Kimi's provider ids did not change, but the default model of `moonshotai` and others did.
- **Also new:** `PI_SELF_UPDATE_COMMAND`, and different defaults for MCP OAuth. `PI_CODEMODE_MAX_WORKERS` still defaults to 2.

The `pi-durable` package is marked experimental ([its README][durable]).

### What was read

| Item                | Value                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release             | `@earendil-works/pi-coding-agent` 1.4.0                                                                                                               |
| Commit              | `4a080252f06caf63a525d7873c5d94d3c23887e0`, tag `v1.4.0` ([list of refs](https://github.com/earendil-works/pi.git/info/refs?service=git-upload-pack)) |
| Links to the source | They start with `https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/`                                                 |
| Model catalog       | The copy in [`@earendil-works/pi-ai@1.4.0`](https://unpkg.com/@earendil-works/pi-ai@1.4.0/)                                                           |

The files came from GitHub at that tag and from the npm packages. Nine of the docs were compared between the two and were identical.

[changelog-440]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/CHANGELOG.md#L440
[cli-int-9]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L9-L18
[codemode-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L1-L8
[durable]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/durable/README.md
[index-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/index.md#L1-L8
[readme]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md
[readme-0731]: https://github.com/earendil-works/pi/blob/781152fc24841dc54b22284514604048ebe5e2c9/packages/coding-agent/README.md#L470-L474
[readme-88]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md#L88-L90
[security-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L3
[settings-42]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L42
[subagent-298]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/index.ts#L298
