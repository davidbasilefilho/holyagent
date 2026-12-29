# Pi integration architecture

This maintainer reference documents how HolyAgent builds, loads, and tests its Pi integration (`packages/integrations/pi/` and `packages/runtime/src/pi/`). For user setup and daily operation, see [T3 Code with Pi](../install/t3-pi.md), [Using HolyAgent on Pi](../guide/pi.md), and [Pi providers](../guide/pi-providers.md).

## Package build and Node fallback

Running `mise run build` executes `packages/integrations/pi/build.ts` and generates two packages:

- `packages/integrations/pi/dist/` (`holyagent`): the Pi extension bundled for Node, ten specialists in three variants (`<name>`, `-screen`, and `-headless-screen`) per model family, skills under `skills/<family>/`, `/code-review` and `/security-review` prompt templates, CLI bundles, and `scripts/just-bash.js`.
- `packages/integrations/pi/dist-standalone/` (`pi-holyagent-skills`): standalone skills in the `kimi-k3.1` wording only, with no extension or CLI.

Pi host packages (`@earendil-works/pi-*` and `typebox`) are declared in `peerDependencies` with `"*"` and exempted from caret checks in `scripts/dependency-ranges.test.ts`. Tracked paths stay at or below 120 characters (`scripts/repo-paths.test.ts`), and `packages/integrations/pi/tests/pi.test.ts` fails on any drift between source and generated files.

**Launching the runtime:** Pi executes extensions on Node. The extension looks for Bun on `PATH`, `$BUN_INSTALL/bin`, and `~/.bun/bin`, launching scripts from the package directory with `--no-env-file --config=<pkg>/scripts/empty-bunfig.toml` (never from the project directory, preventing `.env` or `bunfig.toml` hijacking and Windows working-directory binary lookup) and passing `--project` or `git -C`. When Bun is absent on a Node Pi host, the launchers fall back to Node ([Code that runs on Node](development.md#code-that-runs-on-node)).

## Capabilities registry

Every Pi capability is declared once in `CAPABILITIES` (`packages/core/src/config/capabilities.ts`), defining its kebab-case `name`, `feature` (`pi.features.<key>`), `description`, `applicability` (`root`, `specialists`, or `both`), `defaultOn`, `provider`, `supportedPlatforms` / `nativeHosts`, `needs` (`display`, `command`, `chromium`, `env`, `node`), `forms` (`headless` and `normal` packages and MCP servers), `tools`, `settings`, and `health`.

`packages/core/src/config/schema.ts` defines the strict configuration schema. `piPackages(config)` resolves packages with minimum ranges from `packages/core/src/config/pi-packages.json`, and `toolArgs(config, key)` in `packages/core/src/pi/tools.ts` derives specialist tool lists and root exclusions.

## Extension lifecycle and safety

- **Recognizing specialists:** `@tintinweb/pi-subagents` calls `session.setSessionName("<agent>#<8 hex>")` before `bindExtensions`, and `childAgent(sessionName)` identifies specialist sessions from that pattern.
- **Root exclusions:** exclusions start from defaults and merge user and project configs monotonically within a session; only user-level `pi.enable: false` clears them. Enforcement runs both via `pi.setActiveTools` and per-call `tool_call` interception, catching `codemode` scripts and late-registered tools.
- **Workflow AST and streaming render guard:** `@tintinweb/pi-subagents` evaluates `export const meta` on Pi's main thread and renders streaming tool calls early. The extension registers a no-eval custom renderer for `SubagentWorkflow` and validates scripts with `workflow-check.ts` in classic-script mode (single literal `meta`, no HTML comments, and no block-scoped function declarations).
- **T3 tool deactivation:** `isDeactivatedT3Tool` (`packages/core/src/pi/tools.ts`) matches both `mcp__t3-code__` and `mcp__t3_code__`, removing disallowed T3 tools at startup, pre-run, branch return, and after Tool Search, and filtering outbound tool declarations and `tool_call` events.
- **Native tool gating:** relies on `ctx.mode === "tui"` or T3 RPC (`isT3Session` in `packages/integrations/pi/src/t3.ts`), `reportsToolExposure`, and `subagentEventsKnown` (`packages/integrations/pi/src/host-features.ts`). Re-verify before upgrading `@tintinweb/pi-subagents` so child sessions cannot inherit `--holyagent-native-root` or spoof root mode.

## Providers, routing, and auto-review

- **Route tables:** defined in `packages/core/src/pi/{codex,minimax,zai,opencode-go}/routes.ts` and `KIMI_ROUTES` (`schema.ts`). Domain orders live in `packages/core/src/pi/domains.ts` (`DOMAIN_ORDER`, used by T3 Code through `t3-room.ts`, and `orchestrationOrder`, which selects the root's default provider when `pi.providers` lists several), and flash models in `fast.ts`. Each Pi session runs a single provider's routes (`profiledRoute` applies `pi.profile` or `HOLYAGENT_ROUTING_PROFILE`); `packages/runtime/tests/routing-quality.test.ts` enforces the thinking floor (`medium`+) and ceiling (`xhigh`).
- **Startup provider checks:** run asynchronously through `pi auth check --provider <id> --json` and `pi --list-models` so startup never blocks.
- **Codex auto-review:** `packages/integrations/pi/src/auto-review.ts` wraps `packages/runtime/src/pi/codex/auto-review/` (`classify.ts` runs first so read-only calls skip auth and history reads). It strips unsafe flags on `find`, `rg`, and `git`, resolves symlinks and Windows short names or alternate streams for protected paths (`.git`, `.holyagent`, `.pi`, `.codex`, `.claude`, `.agents`), wraps untrusted transcript and action blocks with anti-forgery delimiters, validates strict JSON verdicts (`risk_level`, `user_authorization`, `outcome`, `rationale`), and resets consecutive denial counts on allow, timeout, or a new run.

## Shell (`just-bash`) and `fff`

- **`just-bash` (`packages/runtime/src/pi/bash/`, `packages/integrations/pi/src/bash.ts`):** bundled standalone into `scripts/just-bash.js` (excluding `sql.js`, `undici`, `node-liblzma`, and `@mongodb-js/zstd`). Each `bash` call spawns a subprocess exchanging line-delimited JSON (base64 output chunks, exit code, and persisted cwd/env state), killing process groups on POSIX or running `taskkill /T` on Windows. Scripts containing `exit` inject a state-capture hook while skipping subshells via `$$` vs `$BASHPID`. `/dev/null` is virtualized by resolved realpath, and `atomics.ts` guards against spurious `Atomics.notify` wakeups in just-bash's runtime.
- **`fff`:** setup writes `mode: "override"` and `enableHomeDirScanning: false` to `~/.pi/agent/pi-fff.json`; `FFF_RETIRED_SETTINGS` cleans up legacy unchanged `followSymlinks: false` keys written by 0.3.1.

## Screen servers and headless launcher

- `registerScreenServers` (`screen.ts`) registers OpenCode Browse and `browser-use` only inside screen-specialist sessions and never edits `~/.pi/agent/mcp.json`.
- Registry pinning prevents project `.npmrc` or `uv.toml` hijacking: npm servers run from `$HOME` with `--registry=https://registry.npmjs.org/ --@<scope>:registry=https://registry.npmjs.org/`, and `browser-use` runs via `uvx --no-config --default-index https://pypi.org/simple`.
- **`holyagent browser-server`** (`packages/runtime/src/cli/browser-server.ts`, `pi/browser-launch.ts`): spawns headless Chromium on `127.0.0.1` port `0` (`DevToolsActivePort`, adding `--no-sandbox` only when running as root), waits up to 20 seconds for `/json/version`, launches `uvx browser-use --cli-mcp` with `SERVER_ENVIRONMENT_ALLOWLIST` (stripping API keys, `UV_INDEX`, `PIP_*`, and `PYTHONPATH`) plus temporary config and profile directories, and tears down the server, Chromium, and temporary directory on exit or signal (with a 3-second grace period before kill).

## Reports, outcome mapping, CI, and Windows

### Journal matching and Assignment outcomes

`packages/core/src/pi/journal.ts` implements `assignment reports` for both workflow journals (`.workflow.jsonl`) and direct agent records (`subagents:record` entries in the root session file). Workflow entries match Assignments by hashing prompt, label, model, agent kind, effort, isolation, gate, and resume (accepting a higher tier or effort of the same kind, and rejecting a changed model or resumed workflow). Wait for `agent_settled` (`aborted: false`), never `agent_end`.

Each Pi child outcome (`PiOutcome`) maps to an Assignment status and `assignment close --outcome` value as follows:

| Pi outcome (`PiOutcome`) | When it occurs                                                                          | Assignment status | `assignment close --outcome` |
| ------------------------ | --------------------------------------------------------------------------------------- | ----------------- | ---------------------------- |
| `ok`                     | Settled run with report text (`completed` or `steered` record with non-empty `result`)  | `done`            | `success`                    |
| `error`                  | Package `error` status, provider failure, or `stopReason: "error"`                      | `failed`          | `errored`                    |
| `length`                 | Final turn stopped on the token limit (passed explicitly by callers seeing stop reason) | `failed`          | `errored`                    |
| `empty`                  | Settled (`completed` or `steered`) with no report text                                  | `failed`          | `errored`                    |
| `exit`                   | Process ended before settling (record still `queued` or `running`)                      | `failed`          | `errored`                    |
| `aborted`                | Package `aborted` status (`agent_settled` with `aborted: true`, e.g. turn-limit abort)  | `failed`          | `errored`                    |
| `stopped`                | Stopped explicitly by the root                                                          | `interrupted`     | `stopped`                    |

### Tests and Windows notes

- **Tests:** `packages/integrations/pi/tests/` runs extension handlers in-process without starting real Pi, browsers, or T3 Code. TypeScript validates event shapes against the devDependency Pi types.
- **Windows:** `.cmd` binaries launch through `cmd.exe /d /s /c call` with strict metacharacter rejection (`"`, `%`, `^`, `!`, control characters, and unspaced `& | < > ( )`); exit code `9009` indicates a missing command.
- **Unverified live paths:** live Pi on native Windows, real `npx` and `uvx` screen-server startup, cloud Chromium flags with `browser-use`, `pi.setActiveTools` vs CLI flag equivalence, `@juicesharp/rpiv-*` on Pi 1.5+, and whether specialists share or duplicate `fff` indices.
