# Telemetry v2 (design and status)

Design specification for session-level telemetry: prompts, token mixes, API-equivalent cost, latencies, subagent counts, and auto-generated Markdown/JSON summaries per machine and overall. For what runs in production today, see [Telemetry](../guide/telemetry.md).

## Implementation status

**No command collects or writes v2 session records yet.** V1–V4 are built and tested; V5–V9 are planned.

| Step | Scope                                                                              | Status                                               |
| ---- | ---------------------------------------------------------------------------------- | ---------------------------------------------------- |
| V1   | Session schema (`schema: 2`), histograms, hashed session keys, builder, aggregator | Built (`packages/runtime/src/telemetry/v2/`)         |
| V2   | API-equivalent session pricing (`loadPricer` via `requestCost`)                    | Built (`packages/runtime/src/telemetry/v2/price.ts`) |
| V3   | Sync commits under configured user Git identity                                    | Built (`packages/runtime/src/telemetry/author.ts`)   |
| V4   | Per-machine folder layout, conflict-free merging, `events/` migration, READMEs     | Built (`packages/runtime/src/telemetry/`)            |
| V5   | Claude Code session collector and `holyagent-cli telemetry collect`                | Planned                                              |
| V6   | Pi session collector                                                               | Planned                                              |
| V7   | Codex rollout collector and `telemetry usage` support                              | Planned                                              |
| V8   | Exact hook/extension timing signals and Claude `SessionStart` `fork` matcher       | Planned                                              |
| V9   | Antigravity (`agy`) session collector                                              | Planned                                              |

## Privacy guarantees

Records hold only counts, durations, timestamps, token numbers, allowlisted model ids, dates, SHA-256 session keys (`sha256("holyagent-session-v2\0<harness>\0<host-session-id>").slice(0, 16)`), and fixed enum values—never prompt/reply text, commands, arguments, paths, repo/branch names, host/user names, raw session ids, MCP server names (`mcp__*` → `mcp`), or credentials.

- Unknown fields fail strict Effect Schema decoding; session files cap at 512 KiB.
- Tests inject canary strings across fixtures and assert zero leaks in any output file.
- Nothing copies telemetry to a public repository; code and docs never name or link any personal telemetry repository.

## Session record and metrics

One JSON file per session (`<machine id>/sessions/<YYYY-MM>/<harness>-<key>.json`), rebuildable from transcripts (plus local hook timing signals in V8):

- **Prompts:** `idle` input starts a prompt (`first` or `followUp`); `running` input counts as `steering`; background/agent/hook wakes count as `autonomousTurns` under the active prompt. Means divide by `first + followUp`.
- **Usage:** non-overlapping `uncachedInput`, `cacheRead`, `cacheWrite` (with `cacheWrite1h` subset), `output` (including reasoning), and `costMicros` (exact millionths of USD) split across `usage`, `mainUsage`, `agentUsage`, `models`, and `byDay`. `final` sessions (24 h idle) freeze their pricing date (`prices.retrieved`); Node hosts record tokens as `unpriced`.
- **Latencies & histograms:** fixed inclusive upper-bound histograms (`ms`, `tokens`, `usd`, `count`, `ratio`) so summaries merge losslessly without reading individual sessions. Missing harness measurements stay absent, never `0`.
- **Agents:** counts `spawned`, `completed`, `failed`, `stopped`, `unfinished`, and `byType` (folding subagent token usage into `agentUsage` without counting subagents as separate sessions).

## Repository layout and merging

```text
README.md, summary.json                    # derived across all machines (cloud containers fold into one row)
<machine id>/
  README.md, summary.json                  # derived for this machine
  meta.json                                # machine label
  <UTC day>.jsonl                          # hook/CLI run records (migrated from events/<id>/)
  sessions/<YYYY-MM>/
    README.md                              # derived monthly index
    <harness>-<key>.json, .md              # session record + derived Markdown page
```

- **Conflict-free sync:** each machine writes only inside `<machine id>/`. Resumed cloud sessions resolve by latest `lastAt`, then `calls`, then `final` over `open`, then `machine` id. Derived `README.md` and `summary.json` files regenerate deterministically after merge (`settleConflicts`).
- **Limits (`limits.ts`):** 40,000 files / 256 MiB per machine folder; 21,000 files / 256 MiB for legacy `events/`; 100,000 files / 1 GiB total; 8 MiB per summary / 64 MiB combined; up to 1,000 machine folders read. Checked before merge and before push.
- **Standalone / benchmark use:** planned `holyagent-cli telemetry collect --from <sessions-dir> --to <out-dir>` supports per-directory exports without Git or network (parallel to [per-directory `.holyagent-telemetry`](../guide/telemetry.md#per-directory-holyagent-telemetry)); benchmark runs with `environment: "benchmark"` stay out of personal telemetry.

## Planned collectors (V5–V9)

Each collector maps host transcripts into neutral events (`input`, `request`, `toolStart`, `toolEnd`, `hook`, `agentStart`, `agentEnd`, `compaction`, `interrupt`, `stop`) fed to `buildSession`, tracking incremental state in local `collect.json` (skipping files > 128 MiB):

- **V5 (Claude Code):** extend `packages/runtime/src/usage/claude.ts` over `~/.claude/projects/` and `subagents/agent-*.jsonl`, deduplicating by `message.id`, reading `origin`/`turnOrigin`/`queue-operation` when present, `hookInfos[].durationMs`, and `CLAUDE_CODE_REMOTE=true` for `cloud`.
- **V6 (Pi):** read `~/.pi/agent/sessions/`, fold compaction/branch summaries into totals, avoid double-counting `parentSession` forks, and verify steering classification against a recorded session.
- **V7 (Codex):** read `~/.codex/sessions/<Y>/<M>/<D>`, compute per-request deltas from `token_count` (`uncachedInput = input_tokens - cached_input_tokens`), fold child threads, and wire into `telemetry usage` (no Codex hooks; [hooks](../guide/hooks.md#codex-hooks)).
- **V8 (Timing signals & `fork`):** add `fork` to Claude's `SessionStart` matcher (`packages/integrations/claude/src/generate.ts`) and emit hashed local timing lines from existing `UserPromptSubmit`/`Stop` hooks and Pi extension events (`tool_execution_end.durationMs`, `streamingBehavior`) without adding new hook processes.
- **V9 (Antigravity):** inspect live `agy` `transcript.jsonl` / `transcript_full.jsonl` fields (`packages/core/src/usage/agy-thread.ts`) and build `collect/agy.ts`, marking unrecorded fields as not measured (may land before V6–V8).
