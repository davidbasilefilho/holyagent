# Ahead-of-time builds

Claude Code starts a new process for every hook and command. Two compiled parts make that fast, and both are published together as one build:

- **The program in Blood** (`apps/holyagent`) needs no Bun and answers in a few milliseconds.
- **The JavaScript bundles**, compiled with [Bun AOT](https://bun.com/docs/compiler/aot), cover the rest. They start 2–4× faster than plain JavaScript on Linux (median of 30 runs on Bun 1.5.0: `holyagent-cli help` 144 → 33 ms, `holyagent state mode` 447 → 99 ms; not measured on macOS).

Without a matching build, the plain JavaScript runs with the same output. Codex always runs JavaScript, and so does the npm CLI but for `setup claude`.

## What the program in Blood answers

| Caller            | Answered in Blood                                                                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code hooks | `session-start`, `root-rules`, `push-check`, `stop-reminder`, `work-tree`                                                                                                                                         |
| `holyagent-cli`   | `status`, `reconcile`, `plan`, `intent`, `assignment`, `hillclimb`, `state`, `note`, `vcs`, `lease`, `machine`, `settings`, and `telemetry usage`                                                                 |
| `holyagent`       | `setup claude`, with its preview and its undo, where the Claude Code plugin has downloaded the same build                                                                                                         |
| Pi's native tools | The same operations, through `holyagent operation pi <name>`                                                                                                                                                      |
| The JavaScript    | `holyagent collect` reads the sessions for `telemetry collect` and the background sync, and `holyagent pages` writes the telemetry pages after a merge ([telemetry v2](telemetry-v2.md)). JavaScript has neither. |

What it does not know, such as help, a wrong call, a dispatch with the council on, or rare options, it hands to JavaScript before it changes anything. The daily cleanup of [leftovers](../../pkg/leftovers/README.md) exists in Blood only.

**Setup of Claude Code:** the npm package's launcher starts the program as `holyagent public <script…> -- <arguments…>`, unless the output is a colored screen. JavaScript still does the interactive screens, `--cloud` and cloud sessions, the telemetry, channel and council flags, turning the integration on, the installation of `ctx7` and one that only `mise` knows, a settings file that is not plain JSON, a refused link, an undo while a background sync is there, and `doctor`.

**On Pi:** Pi's package names the build it belongs to and downloads nothing. Its tools use the program when the Claude Code plugin has downloaded that same build on this machine. Input goes in as JSON on stdin, and one answer comes back on stdout: `done` with the result, `failed` for a failure after a step that may have written, or `unknown` when nothing changed, and then the tool does the work in JavaScript.

**Shared data:** `mise run build` writes the model tables into `pkg/route/tables.blood` and the price list into `pkg/usage/prices.blood` from the files the TypeScript reads.

## Startup and fallback

`pkg/integrations/claude/src/launch.ts` generates the small launcher for `scripts/hook.js`, `root-rules.js`, `workflow-hook.js`, `holyagent.js`, and `holyagent-cli.js`. It checks local file stats only (no network, no reads), replacing itself with `bun --aot-program-file <build>` when a verified `.ok` build exists, and otherwise loading `<name>.bundle.js`.

The program in Blood starts through `scripts/start-hook.sh` (hooks) and the wrapper `scripts/holyagent-cli` (commands). Both find it with `scripts/native.sh`, which looks at local files only and starts no process. With an `.ok` file for this system, the program runs and receives the JavaScript command for what it cannot answer; otherwise that command runs. It does not depend on the version of Bun or on `BUN_OPTIONS`. A damaged program is found and removed at the next session start.

The bundles run as plain JavaScript whenever:

- your Bun version differs from the exact version that compiled the build;
- no build exists for your OS/arch or current script hash, or download/verification failed;
- `HOLYAGENT_AOT=off` is set ([below](#turn-it-off));
- `BUN_OPTIONS` contains anything other than `--smol`;
- the command is `setup` or `telemetry`, or the plugin data folder is unknown (e.g. a local checkout).

## Build lifecycle and verification

`mise run build` computes a deterministic build id from the Bun version, script bundle contents, compiler options, and what the program in Blood is made from (its sources, the packages pinned in `package.lock`, the version of Blood, and the `build:blood` task).

1. **Build & publish (`.github/workflows/aot.yml`):** on pushes to protected `dev` or `main` that change scripts, compiles on `linux-x64` and `macos-arm64`, commits checksums in `builds.json` on an immutable `holyagent-aot-<id>` tag (created only by the reconcile App), and uploads `<system>.aot.gz` (~10 MB) and `<system>-native.aot.gz` (the program in Blood, about 2 MB) to that tag's GitHub release.
2. **Download (`scripts/aot-fetch.js`):** spawned in the background by `session-start` (never blocks hooks), and by `telemetry collect` when the program is not there yet, so that the scheduled job goes on after an update that no session has followed. Enforces TLS verification even if `NODE_TLS_REJECT_UNAUTHORIZED=0`, validates `builds.json` schema/id/URLs, verifies unpacked size and SHA-256, runs a smoke check, and writes the `.ok` stamp into `${CLAUDE_PLUGIN_DATA}/aot/` (refusing symlinks). Stale builds are pruned after 7 days; background checksum re-verification removes `.ok` and re-downloads if a file is corrupted.

Debug downloads manually with `bun "<plugin>/scripts/aot-fetch.js" "<data folder>/aot"`.

## Turn it off

Set `HOLYAGENT_AOT=off` (case-insensitive; e.g. under `env` in `~/.claude/settings.json`) to run JavaScript and stop downloads. This also stops the daily cleanup and the reading of sessions for telemetry, which only the program does. Delete the `aot/` folder to remove existing builds.

## Who can publish a build, and what you trust

Only protected `dev` and `main` run `aot.yml`, and only the [reconcile App](development.md#set-up-the-reconcile-app) can create `holyagent-aot-*` tags (the publish job executes no repository code). Anyone with merge access to `dev`, `next`, or `main` controls the compiled scripts ([trust model](development.md#what-you-trust-with-it)).

Verify any published build by reproducing it locally on the same OS/arch and commit:

```sh
bun scripts/aot.ts source <folder>
bun scripts/aot.ts compile <folder>
git fetch --tags && git show holyagent-aot-<id>:builds.json
```
