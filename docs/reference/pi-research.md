# Upstream Pi research notes (dated 1.4.0–1.7.0)

Dated reference notes from inspecting [Pi](https://pi.dev) (`@earendil-works/pi-coding-agent`, formerly `badlogic/pi-mono` / deprecated `@mariozechner/pi-coding-agent` ≤ 0.73.1) and companion packages while designing HolyAgent's Pi integration. Pi releases roughly weekly—verify details against your installed version.

For how HolyAgent works on Pi today, see [T3 Code with Pi](../install/t3-pi.md), [Using HolyAgent on Pi](../guide/pi.md), [Pi providers](../guide/pi-providers.md), and [Pi integration architecture](../maintain/pi-integration.md).

## Source snapshots read

- **Pi 1.4.0** (2026-10-21, commit `4a080252f06caf63a525d7873c5d94d3c23887e0`, `@earendil-works/pi-ai@1.4.0`): primary basis for extension API, settings, trust, RPC, SDK, and caching notes below.
- **Pi 1.5.0** (2026-11-02): switched tool validation to `@earendil-works/pi-schema` (dropping `Type.Refine`, `BigInt`, codecs), added `pi.exec` `maxBuffer`/`truncated`, moved model catalog to models.dev v2, added `PI_SELF_UPDATE_COMMAND` and `pi.changelogPath`, required `"*"` peer dependencies for host modules.
- **Pi 1.6.1 / 1.7.0** (2026-11-27, commit `fb0fe823539f6d04850f6e34748c01f01f212e1f`): added `--agent-dir`, changed `cacheWarming` default from `streaming` to `idle`, split `showCacheMissNotices` into `notices.{cacheMisses,cacheWarming,compactionCosts,reasoningDrops}`, exposed HTTP status/headers on `after_provider_response`, removed `PI_TELEMETRY` / `enableInstallTelemetry`.
- **T3 Code 0.1.12 / 0.1.13** and `main` (2026-11-07 to 2026-11-09), **Cua Driver 0.62.1**, **pi-fff 0.11.0**, **OpenCode Browse 0.0.15 / 0.1.5**, **browser-use 1.0.0**, **Billion Context** (2026-11-07), **Kimi models** (2026-11-07), **@howaboua/pi-codex-conversion 5.1.0 / 5.1.2**.

## Pi configuration, trust, and environment

- **Directories:** agent directory defaults to `~/.pi/agent` (`PI_CODING_AGENT_DIR` or `--agent-dir`): `settings.json`, `keybindings.json`, `mcp.json`, `models.json`, `auth.json`, `AGENTS.md`/`CLAUDE.md`/`AGENTS.override.md`, `SYSTEM.md`/`APPEND_SYSTEM.md`, `extensions/`, `skills/`, `prompts/`, `themes/`, `trust.json`, `sessions/`. Project directory is `.pi/`.
- **Precedence:** project `.pi/settings.json` overrides user settings (deep-merging objects, concatenating resource lists, applying `+name`/`-name` edits to `defaultTools`) only after project trust. CLI flags (`--tools`, `--session-dir`) override settings. Credentials resolve `--api-key` → `auth.json` (`!` runs a command) → `models.json` → env vars.
- **Project trust:** gates project `.pi/*` and `.agents/skills` (not `AGENTS.md`/`CLAUDE.md` and not tool permissions). Order: `--approve`/`--no-approve` → `project_trust` handler → closest parent in `trust.json` → `defaultProjectTrust` (`ask` default). Non-interactive modes (print/JSON/RPC) skip project resources under `ask`.
- **Key env vars:** `PI_CODING_AGENT_DIR`, `PI_CODING_AGENT_SESSION_DIR`, `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1`, `PI_CACHE_RETENTION=none|short|long`, `PI_CODEMODE_MAX_WORKERS` (default `2`; HolyAgent sets `4`), `AI_AGENT=pi`, `PI_CODING_AGENT=true`, `PI_SESSION_ID`, `PI_SESSION_FILE`.

## Approval and extension API

Pi intentionally has no built-in sandbox or tool-approval prompt; isolation relies on containers/VMs (Docker, OpenShell, Gondolin). Extensions intercept calls via `tool_call` returning `{ block?, reason?, terminate? }` (errors fail closed; no `"undecided"` fallback) or prompt via `ctx.ui.{confirm,select,input}` (available in TUI/RPC where `ctx.hasUI` is true; RPC emits `extension_ui_request`/`extension_ui_response`).

- **Extension lifecycle:** `.ts` files run via `jiti` without building (`extensions/`, `.pi/extensions/`, `-e`, built-ins `builtin:mcp`, `builtin:llama.cpp`, `builtin:codemode`, `builtin:tool-search`). Never spawn processes in the factory; use `session_start` / `session_shutdown`.
- **Event order per prompt:** `input` → `before_agent_start` → `agent_start` → (`turn_start` → model/tool events → `turn_end`)* → `agent_end` → `agent_before_settle` → `agent_settled`. Always wait for `agent_settled` (`agent_end` can precede retries or queued work).
- **Custom tools:** define `name`, `description`, TypeBox `parameters`, `execute()`, optional `outputSchema`/`structuredContent`, `exposure` (`direct`, `model-only`, `codemode`, `deferred`, `hidden`), and unverified MCP hints (`readOnlyHint`, etc.). Tools cannot be unregistered, only re-registered `hidden`.
- **Codemode (read at 1.5.0):** sandboxed JS (256 MB, 10,000 default `max_output_tokens`, `store`/`load` up to 262,144 chars/key and 1,048,576 total, 60 s worker wait) calling allowed `tools.<name>()` and classifier/image `models` (no chat models, no nested codemode). On Bun, aborting a script ends the call promptly, though some built-ins may finish computing in their worker.

## Prompt caching adapters (Pi 1.4.0)

- **`anthropic-messages`:** ephemeral `cache_control` on system prompt, last tool, and last user/tool-result block (`ttl: "1h"` for `long`).
- **`openai-responses`:** `prompt_cache_key` (session id, ≤ 64 chars), `prompt_cache_retention: "24h"` (`long`), `prompt_cache_options` from GPT-5.6 (`{ ttl: "30m" }` for `long`).
- **`openai-completions`:** `prompt_cache_key` on `api.openai.com` or `long` where supported; optional `cacheControlFormat: "anthropic"`.
- **`bedrock-converse-stream`:** `cachePoint` on system prompt and last message (1 h for `long`).
- **`mistral-conversations`:** `promptCacheKey` and `x-affinity` header.
- **`google-generative-ai` / Vertex:** reads `cachedContentTokenCount` only.
- **Cache invalidators:** replacing full `systemPrompt` instead of sections, mutating tools mid-session, switching models, or changing thinking level (except GPT-6 with API key).
- **Kimi caching notes (2026-11-07):** exact 256-token prefix blocks kept 300–1800 s; `PI_CACHE_RETENTION` does not extend Kimi's cache; sources conflict on `prompt_cache_key` / `cache_control` support.

## Provider layer, SDK, and ecosystem notes

- **Pi 1.4.0 built-in providers (38+):** includes `anthropic`, `openai`, `openai-codex`, `kimi-coding`, `minimax`, `zai`, `opencode-go`, `google`, `google-vertex`, `amazon-bedrock`, `openrouter`, `github-copilot`, and others (`models.generated.ts`). CLI supports `--provider`, `--model <pattern>[:<thinking>]`, `--thinking`, `--list-models`, and `pi auth check --provider <id> --json`.
- **Continuing subagents in Pi:** Pi ships no built-in subagents (only an `examples/extensions/subagent` reference spawning `pi --mode json -p --no-session`, and experimental `@earendil-works/pi-durable`). HolyAgent uses `@tintinweb/pi-subagents` in-process over Pi's SDK (`createAgentSession`) rather than `pi-subagents` (unscoped) or subprocess spawning.
- **Evaluated and rejected Pi packages:** `@howaboua/pi-todomaster`, `@howaboua/pi-ask`, `pi-background-tasks`, `pi-web-access`, `@zhcsyncer/pi-search-hub`, and `@howaboua/pi-codex-conversion` (replaces Pi's Codex provider and sign-in).
- **Billion Context notes (2026-11-07):** young project (created 2026-08-06, frequent releases; `package.json`/`LICENSE` state MIT while GitHub sidebar showed "Other" and v0.1.212 mentioned AI restrictions). Unconfirmed whether it preserves Kimi's prompt cache, compresses specialists, or runs cleanly on native Windows.
- **Kimi K3.1 Pro vs K2.8 Preview API notes (2026-11-07):** K3.1 Pro always thinks (`reasoning_effort`, fixed `temperature: 1.0`, `top_p: 0.95`, default `max_completion_tokens: 131072`, rejects public image URLs); `kimi-for-coding` maps to K2.8 Preview (1M context; protocol in Pi's built-in provider conflicted across source readings between `anthropic-messages` and `openai-completions`, while `pi-provider-kimi-code` uses Chat Completions by default).
- **Kimi K3.2 Flash notes (2026-12-29, read in the published packages and Moonshot's page, not run):** Kimi Code names it `k3.2-flash`, Moonshot's API and OpenCode Go `kimi-k3.2-flash`. `@earendil-works/pi-ai` 1.12.0 lists it (1M context, image input, levels `low`, `high` and `max`) and 1.11.0 does not. `pi-provider-kimi-code` handles it from 0.6.15, whose changelog says the endpoint refuses mid-conversation tool changes for it. Moonshot recommends `high` for everyday work, warns that it overthinks at `max`, and says K3.1 Pro stays stronger for planning and code review.
