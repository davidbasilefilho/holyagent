# Telemetry v2

Session-level telemetry: prompts, token mixes, API-equivalent cost, latencies, subagent counts, and generated Markdown/JSON summaries per machine and overall. For its use, see [Telemetry](../guide/telemetry.md).

The sessions of Claude Code, Pi, Codex and Antigravity (`agy`) are read, and the records, sums and pages made, by the program in Blood (`pkg/telemetry`, [README](../../pkg/telemetry/README.md)). It tells tokens and prices by `pkg/usage`. The TypeScript (`pkg/runtime/src/telemetry/`) asks it (`collect.ts`), syncs the repository, and knows only which paths are its own (`layout.ts`), the limits of a remote (`limits.ts`), and which of two copies of a record counts (`copies.ts`).

## Privacy guarantees

Records hold only counts, durations, timestamps, token numbers, allowlisted model ids, dates, SHA-256 session keys (`sha256("holyagent-session-v2\0<harness>\0<host-session-id>").slice(0, 16)`), and fixed enum values—never prompt/reply text, commands, arguments, paths, repo/branch names, host/user names, raw session ids, MCP server names (`mcp__*` → `mcp`), or credentials.

- A record with an unknown field, or with any text outside those lists and forms, is refused when it is read, so it is counted in no page; session files cap at 512 KiB. The sync still carries such a file of another machine, as it reads of a record only what chooses between two copies.
- A reader turns each name into one of a closed list and each id into a hash before anything is kept, so no later step holds text.
- Tests put a mark in every field of made-up transcripts and look for it in every file written, the local ones and the Git history included.
- Nothing copies telemetry to a public repository; code and docs never name or link any personal telemetry repository.

## Session record and metrics

One JSON file per session (`<machine id>/sessions/<YYYY-MM>/<harness>-<key>.json`), rebuildable from transcripts:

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
- **Standalone / benchmark use:** `holyagent-cli telemetry collect --from <sessions-dir> --to <out-dir>` exports the transcripts of one folder (of Claude Code, or of the host that `--host` names) without Git, network or setting (parallel to [per-directory `.holyagent-telemetry`](../guide/telemetry.md#per-directory-holyagent-telemetry)); its records have `environment: "benchmark"` and the machine `000000000000`. Sessions of a benchmark that ran in your own Claude Code folder are among your transcripts, so they are in your telemetry too.

## Collecting

`telemetry scheduled` collects before it syncs, for at most five minutes for all hosts; what is left waits for the next run. `telemetry collect` does the same without a limit that matters. Both read every host whose telemetry is on, once, whichever host started them. The end of a turn in a cloud container only syncs; its loop collects.

- **One repository for all hosts:** the repositories of Claude Code, Pi and Codex on a machine share its id and its remote, so the records of all sessions go to one of them: the first with background sync on, else the first there is (`collectingHost`). Antigravity has none and needs none.
- **What is read again:** a session whose files have another size or time than last time, one that became final since, and one whose record is gone. `.git/holyagent-collect/progress` has a line per session, written after its record.
- **Order and stops:** the claims of a session are written first, then its record, then its line in `progress`; pages are due from before the first record until all are written. A run after a kill at any point ends with the same files. A lock lets one run work at a time, and the other says so.
- **Copies:** a resumed or forked session starts with copies of messages. `claims` has the hash of each request and message with the session that had it first (16 bytes each); a copy counts nowhere else, as in `telemetry usage`.
- **Transcripts that shrink:** a record stays when the file has fewer prompts, an earlier end, or cannot be read.
- **Not counted:** files over 128 MiB, lines that are no JSON, and lines that only the TypeScript of `telemetry usage` can judge. Tool calls of a subagent are not counted, only those of the main thread.
- **Cost (Linux x64, 16 cores, made-up transcripts):** 3 GB in 370 sessions took 11 s and 19 MB of memory the first time and 0.01 s after that. 10,000 sessions took 3.2 s and 43 MB, 0.05 s with no change, and 0.7 s with one changed session, as the pages are made from all records.

After a merge the sync asks the program for the pages (`holyagent pages`). Without the program they stay as they were merged, the records are synced all the same, and the outcome says so.

## What each host tells

Each host has one reader that tells a `Story`, and its lines in `hosts.blood`. How sure it is differs, as noted at the end of each.

**Claude Code** (`claude.blood`): `<claude>/projects`. Subagents are files in the folder of their session, or lines with `isSidechain` in older versions. Hooks have times of their own in the lines `stop_hook_summary` and `hook_*`: all at the end of a turn, and any other that wrote something or failed. Seen in real sessions.

**Pi** (`pi.blood`): `~/.pi/agent/sessions`.

- A request or message is known by the id and time of its entry, which a fork copies (`/fork`, `/clone`).
- A message while an answer is still due is steering, and a queued one that starts after the last answer is a prompt. A run killed right after a tool's result looks like one at work, so the next message counts as steering.
- Subagents of `@tintinweb/pi-subagents` 0.27 have their file in a folder with the id of their session, and `subagents:record` entries tell their type, start and end. With its setting `reportUsage`, results of tools tell their tokens once more, which is left out here where the subagents have files, while `telemetry usage` counts both. With `sessionLayout: "flat"`, or agents that a workflow started, a subagent counts as a session of its own, or only its tokens.
- Summaries of a compaction or a branch name no model and count as `unknown`.
- Written from Pi's documentation (1.12.0) and the source of the package: no real session was at hand.

**Codex** (`codex.blood`, and `pkg/usage/codex.blood` for the tokens, as `telemetry usage` counts Codex too): `~/.codex/sessions`.

- Newer versions write a `token_usage_record` for each request. In older ones the totals of `token_count` tell a request where they grew, as the same line may come more than once. The input has the cache in it, so `uncachedInput` is what is left.
- A subagent is a rollout whose first line names another thread as its session or parent. It may start with a copy of that thread, whose requests are known by their ids. A thread that a subagent of an older version started has the subagent as its parent, and counts as a session of its own.
- Turns give the exact time of a prompt and the time to the first token. A message is known by its turn and its place in there. The reviews that Codex makes of its own commands count as subagent usage.
- With the code mode, one script counts as one call of the shell, however many tools it calls.
- Rollouts that Codex compressed (`.jsonl.zst`) or archived are not read; a record made before stays.
- Simple prompts were seen in real sessions. Tools, subagents, forks and compaction are from the source of 0.180.0.

**Antigravity** (`agy.blood`): `brain/<conversation>/.system_generated/logs/transcript.jsonl` in `~/.gemini/antigravity-cli` and in the folder of each account of T3 Code.

- A step has the time it began, in whole seconds. So tools have no times, and a prompt lasts until its last step began, which leaves out the time of its last answer. Neither its version, the time to the first token, nor writes to the cache are told; the last are part of the input.
- Results of tools come in the order of the calls. One that failed is a `ToolFault`, which has no time.
- Names of models end in the effort, which is dropped (`gemini-4-neon-high`). A checkpoint is a compaction, with tokens and no model.
- A subagent is a conversation that a file in `subagents/` of another one names.
- `telemetry usage` does not count Antigravity.
- Seen in real conversations of version 1.6.5, subagents included, whose sums are those of the lines. No fork was seen, so a copy would count twice if it does not keep the conversation's id.

**No times from hooks.** `UserPromptSubmit` and `Stop` hooks could write when a turn started and ended. The transcripts have both to the millisecond, and Claude Code and Codex tell how long hooks or turns took themselves. A line more in each hook, and a file to match with its session, would add no number that a page shows, so nothing is written there, and no hook got slower.
