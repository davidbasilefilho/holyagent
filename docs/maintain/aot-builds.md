# Ahead-of-time builds

Claude Code hooks and CLI calls start a new Bun process each time. Ahead-of-time (AOT) builds compile those bundles to native machine code via [Bun AOT](https://bun.com/docs/compiler/aot), cutting startup time roughly 2–4× on Linux (median of 30 runs on Bun 1.5.0: `holyagent-cli help` 144 → 33 ms, `hook stop-reminder` 168 → 43 ms, `hook root-rules` 54 → 28 ms, `holyagent state mode` 447 → 99 ms; macOS not yet measured).

A build also holds the program written in Blood (`apps/holyagent`), which needs no Bun. It answers the hooks `root-rules`, `push-check`, `stop-reminder` and `session-start` in a few milliseconds, the commands of `holyagent-cli` on records and version control (`status`, `reconcile`, `plan`, `intent`, `assignment`, `hillclimb`, `state`, `note`, `vcs`), `telemetry usage`, and `lease`, where a command that waits its turn holds about 4 MB of memory in place of 40. What it does not know, such as a dispatch with the council on or with an own route for Pi, and rare options, it hands to the JavaScript before it reads or changes anything. It chooses agents and models by the tables of the TypeScript, which `mise run build` writes into `pkg/route/tables.blood`, and prices what an agent used by the price list, which it writes into `pkg/usage/prices.blood`.

When no matching AOT build is ready, scripts fall back transparently to JavaScript with identical output. Codex and the npm CLI always run JavaScript.

The JavaScript asks it for two things it cannot do itself: `holyagent collect` reads the sessions for `telemetry collect` and the background sync, and `holyagent pages` makes the pages of the telemetry again after a merge ([telemetry v2](telemetry-v2.md)). For that the launcher tells the bundle the name of its build, and `readyProgram` (`pkg/runtime/src/native/aot.ts`) finds the program; Pi's package holds the name itself.

Pi's native tools use the program in Blood too. Pi's package names the build it belongs to, and its tools use that build's program when the Claude Code plugin has downloaded and checked it on this machine; Pi downloads nothing itself. They run `holyagent operation pi <name>`, with the input of the tool as JSON on stdin and one answer as JSON on stdout: `done` with the result, `failed` for a failure after a step that may have written, or `unknown` when nothing was changed, and then the tool does the work in JavaScript. Every refusal is `unknown`, so its words come from one place. Without the program, and with `HOLYAGENT_AOT=off`, the tools do all of it in JavaScript.

## Startup and fallback

`pkg/integrations/claude/src/launch.ts` generates the small launcher for `scripts/hook.js`, `root-rules.js`, `workflow-hook.js`, `holyagent.js`, and `holyagent-cli.js`. It checks local file stats only (no network, no reads), replacing itself with `bun --aot-program-file <build>` when a verified `.ok` build exists, and otherwise loading `<name>.bundle.js`.

The hooks that the program in Blood answers start with `scripts/start-hook.sh`, and those commands start with the wrapper `scripts/holyagent-cli`. Both find the program with `scripts/native.sh`, which looks at local files only and forks nothing. When the program for this system has its `.ok` file, it runs and is given the command of the JavaScript for what it cannot answer; otherwise that command runs. It does not depend on the version of Bun, on `BUN_OPTIONS` or on the size and time of its file: a damaged program is found, and taken back, at the next session start.

The scripts run as JavaScript whenever:

- your Bun version differs from the exact version that compiled the build;
- no build exists for your OS/arch or current script hash, or download/verification failed;
- `HOLYAGENT_AOT=off` is set ([below](#turn-it-off));
- `BUN_OPTIONS` contains anything other than `--smol`;
- the command is `setup` or `telemetry`, or the plugin data folder is unknown (e.g. a local checkout).

## Build lifecycle and verification

`mise run build` computes a deterministic build id from the Bun version, script bundle contents, compiler options, and what the program in Blood is made from (its sources, the version of Blood, and the `build:blood` task).

1. **Build & publish (`.github/workflows/aot.yml`):** on pushes to protected `dev` or `main` that change scripts, compiles on `linux-x64` and `macos-arm64`, commits checksums in `builds.json` on an immutable `holyagent-aot-<id>` tag (created only by the reconcile App), and uploads `<system>.aot.gz` (~10 MB) and `<system>-native.aot.gz` (the program in Blood, under 1 MB) to that tag's GitHub release.
2. **Download (`scripts/aot-fetch.js`):** spawned in the background by `session-start` (never blocks hooks). Enforces TLS verification even if `NODE_TLS_REJECT_UNAUTHORIZED=0`, validates `builds.json` schema/id/URLs, verifies unpacked size and SHA-256, runs a smoke check, and writes the `.ok` stamp into `${CLAUDE_PLUGIN_DATA}/aot/` (refusing symlinks). Stale builds are pruned after 7 days; background checksum re-verification removes `.ok` and re-downloads if a file is corrupted.

Debug downloads manually with `bun "<plugin>/scripts/aot-fetch.js" "<data folder>/aot"`.

## Turn it off

Set `HOLYAGENT_AOT=off` (case-insensitive; e.g. under `env` in `~/.claude/settings.json`) to run JavaScript and stop downloads. Delete the `aot/` folder to remove existing builds.

## Who can publish a build, and what you trust

Only protected `dev` and `main` run `aot.yml`, and only the [reconcile App](development.md#set-up-the-reconcile-app) can create `holyagent-aot-*` tags (the publish job executes no repository code). Anyone with merge access to `dev`, `next`, or `main` controls the compiled scripts ([trust model](development.md#what-you-trust-with-it)).

Verify any published build by reproducing it locally on the same OS/arch and commit:

```sh
bun scripts/aot.ts source <folder>
bun scripts/aot.ts compile <folder>
git fetch --tags && git show holyagent-aot-<id>:builds.json
```
