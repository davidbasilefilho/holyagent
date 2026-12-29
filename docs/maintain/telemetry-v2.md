# Telemetry v2 (design and status)

Design specification for session-level telemetry: prompts, token mixes, API-equivalent cost, latencies, subagent counts, and auto-generated Markdown/JSON summaries per machine and overall. For what runs in production today, see [Telemetry](../guide/telemetry.md).

## Implementation status

**Sessions of Claude Code are collected; the other hosts are planned.** The records, sums and pages are made by the program in Blood (`pkg/telemetry`, [README](../../pkg/telemetry/README.md)). The TypeScript asks it, syncs the repository, and knows only which paths are its own (`layout.ts`), the limits of a remote (`limits.ts`), and which of two copies of a record counts (`copies.ts`), all in `pkg/runtime/src/telemetry/`.

| Step | Scope                                                                              | Status                                        |
| ---- | ---------------------------------------------------------------------------------- | --------------------------------------------- |
| V1   | Session schema (`schema: 2`), histograms, hashed session keys, builder, aggregator | Built (`pkg/telemetry/`)                      |
| V2   | API-equivalent session pricing                                                     | Built (`pkg/usage/price.blood`)               |
| V3   | Sync commits under configured user Git identity                                    | Built (`pkg/runtime/src/telemetry/author.ts`) |
| V4   | Per-machine folder layout, conflict-free merging, `events/` migration, READMEs     | Built (`pkg/runtime/src/telemetry/`)          |
| V5   | Claude Code session collector and `holyagent-cli telemetry collect`                | Built (`pkg/telemetry/`)                      |
| V6   | Pi session collector                                                               | Planned                                       |
| V7   | Codex rollout collector and `telemetry usage` support                              | Planned                                       |
| V8   | Exact hook/extension timing signals and Claude `SessionStart` `fork` matcher       | Planned                                       |
| V9   | Antigravity (`agy`) session collector                                              | Planned                                       |

## Privacy guarantees

Records hold only counts, durations, timestamps, token numbers, allowlisted model ids, dates, SHA-256 session keys (`sha256("holyagent-session-v2\0<harness>\0<host-session-id>").slice(0, 16)`), and fixed enum values—never prompt/reply text, commands, arguments, paths, repo/branch names, host/user names, raw session ids, MCP server names (`mcp__*` → `mcp`), or credentials.

- A record with an unknown field, or with any text outside those lists and forms, is refused when it is read, so it is counted in no page; session files cap at 512 KiB. The sync still carries such a file of another machine, as it reads of a record only what chooses between two copies.
- A reader turns each name into one of a closed list and each id into a hash before anything is kept, so no later step holds text.
- Tests put a mark in every field of made-up transcripts and look for it in every file written, the local ones and the Git history included.
- Nothing copies telemetry to a public repository; code and docs never name or link any personal telemetry repository.

## Session record and metrics

One JSON file per session (`<machine id>/sessions/<YYYY-MM>/<harness>-<key>.json`), rebuildable from transcripts (plus local hook timing signals in V8):

- **Prompts:** `idle` input starts a prompt (`first` or `followUp`); `running` input counts as `steering`; background/agent/hook wakes count as `autonomousTurns` under the active prompt. Means divide by `first + followUp`.
- **Usage:** non-overlapping `uncachedInput`, `cacheRead`, `cacheWrite` (with `cacheWrite1h` subset), `output` (including reasoning), and `costMicros` (millionths of USD, rounded once per request) split across `usage`, `mainUsage`, `agentUsage`, `models`, and `byDay`. `final` sessions (24 h idle) freeze their pricing date (`prices.retrieved`).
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
- **Standalone / benchmark use:** `holyagent-cli telemetry collect --from <sessions-dir> --to <out-dir>` exports the transcripts of one folder without Git, network or setting (parallel to [per-directory `.holyagent-telemetry`](../guide/telemetry.md#per-directory-holyagent-telemetry)); its records have `environment: "benchmark"` and the machine `000000000000`. Sessions of a benchmark that ran in your own Claude Code folder are among your transcripts, so they are in your telemetry too.

## Collecting

`telemetry scheduled` collects into Claude Code's repository before it syncs it, for at most five minutes; what is left waits for the next run. `telemetry collect` does the same without a limit that matters. Both need telemetry on and a repository. The end of a turn in a cloud container only syncs; its loop collects.

- **What is read again:** a session whose files have another size or time than last time, one that became final since, and one whose record is gone. `.git/holyagent-collect/progress` has a line per session, written after its record.
- **Order and stops:** the claims of a session are written first, then its record, then its line in `progress`; pages are due from before the first record until all are written. A run after a kill at any point ends with the same files. A lock lets one run work at a time, and the other says so.
- **Copies:** a resumed or forked session starts with copies of messages. `claims` has the hash of each request and message with the session that had it first (16 bytes each); a copy counts nowhere else, as in `telemetry usage`.
- **Transcripts that shrink:** a record stays when the file has fewer prompts, an earlier end, or cannot be read.
- **Not counted:** files over 128 MiB, lines that are no JSON, and lines that only the TypeScript of `telemetry usage` can judge. Tool calls of a subagent are not counted, only those of the main thread.
- **Cost (Linux x64, 16 cores, made-up transcripts):** 3 GB in 370 sessions took 11 s and 19 MB of memory the first time and 0.01 s after that. 10,000 sessions took 3.2 s and 43 MB, 0.05 s with no change, and 0.7 s with one changed session, as the pages are made from all records.

After a merge the sync asks the program for the pages (`holyagent pages`). Without the program they stay as they were merged, the records are synced all the same, and the outcome says so.

## Planned collectors (V6–V9)

Each one adds a reader in `pkg/telemetry` that tells a `Story`, its lines in `hosts.blood`, and the folder of its transcripts in `pkg/runtime/src/telemetry/collect.ts`. The records go to the telemetry repository of that host.

- **V6 (Pi):** read `~/.pi/agent/sessions/`, fold compaction/branch summaries into totals, avoid double-counting `parentSession` forks (tell each message and request with its id, and `claims` does the rest), and verify steering classification against a recorded session.
- **V7 (Codex):** read `~/.codex/sessions/<Y>/<M>/<D>`, compute per-request deltas from `token_count` (`uncachedInput = input_tokens - cached_input_tokens`), fold child threads, and wire into `telemetry usage` (no Codex hooks; [hooks](../guide/hooks.md#codex-hooks)).
- **V8 (Timing signals & `fork`):** add `fork` to Claude's `SessionStart` matcher (`pkg/integrations/claude/src/generate.ts`) and emit hashed local timing lines from existing `UserPromptSubmit`/`Stop` hooks and Pi extension events (`tool_execution_end.durationMs`, `streamingBehavior`) without adding new hook processes. A story takes these times already, with where they came from (`Origin`); the reader has to find the lines of its session, and their files have to count in the mark of `progress`.
- **V9 (Antigravity):** inspect live `agy` `transcript.jsonl` / `transcript_full.jsonl` fields (`pkg/usage/agy.blood` reads some of them), marking unrecorded fields as not measured (may land before V6–V8). Antigravity has no telemetry folder of its own yet, so where its records go is to be decided.
