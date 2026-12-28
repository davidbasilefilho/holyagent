# Telemetry v2

HolyAgent's telemetry today records its own hook and CLI runs. The second version is meant to answer what people actually ask: how many prompts did I send, what did they cost, how long did they take, and how does that look over all my machines? It does so with one record per session, and with README pages in your telemetry repository that show the figures.

This page is the design, for whoever builds the next step. [telemetry.md](../guide/telemetry.md) describes what runs today.

## Where it stands

The work is split into nine steps, V1 to V9. **Nothing writes a v2 record yet.** The parts that exist are a library with tests, and no command or sync uses them.

| Step | What it adds                                                                                   | State                                                |
| ---- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| V1   | The session record, the histograms, the session key, building a session and adding sessions up | Built, in `packages/runtime/src/telemetry/v2/`       |
| V2   | The cost of a session at API list prices                                                       | Built, in `v2/price.ts`                              |
| V3   | Sync commits under your own name                                                               | Built, in `packages/runtime/src/telemetry/author.ts` |
| V4   | The new folder layout, merging, migration and the README pages                                 | Built, in `packages/runtime/src/telemetry/`          |
| V5   | Reading Claude Code sessions, and the `telemetry collect` command                              | Not built                                            |
| V6   | Reading Pi sessions                                                                            | Not built                                            |
| V7   | Reading Codex sessions                                                                         | Not built                                            |
| V8   | Exact times from hooks, and the `fork` fix                                                     | Not built                                            |
| V9   | Reading Antigravity sessions                                                                   | Not built                                            |

[The steps in detail](#the-steps-in-detail) is at the end.

## What it has to do

The maintainer asked for this:

- Sync every 30 minutes with no session open, the same on Windows, Linux, macOS and in the cloud. A cloud container's records must leave before it ends. This part already works.
- Count tokens of each type, and show the mean per prompt and the share of each type.
- Show the cost at API prices, and how long prompts, tool calls and hooks take.
- Count prompts, not turns, and tell the first prompt, steering and a later prompt apart.
- Count subagents and everything else the same way on every integration.
- Keep machines apart, so nothing conflicts on a merge, and add the figures up per machine and over all machines.
- Drop the `events/` level of the repository.
- Give the telemetry repository a README that links to one for each machine, which links to one for each session.
- Commit under the person's own identity.
- Never copy telemetry into a public place automatically, and never name or point to a person's telemetry repository.

These choices were settled with it:

- Work that an agent starts by itself is added to the current prompt, as `autonomousTurns`.
- README and summary files are settled by making them again, with no workflow in the telemetry repository.
- Sync commits use your Git identity, with no way to opt out until someone asks for one.
- Session ids are hashed.
- Collecting sessions needs no switch of its own. It follows `telemetry.enable`, and the documentation and `telemetry` status must say so.
- Cloud machines fold into one row of the machine table.

## Words used here

- **Session**: one conversation in one harness. A resumed session is the same session.
- **Prompt**: a message a person sends while the agent is idle, with everything the agent does until it stops. It is not a model request, and steering sent while the agent runs does not start one.
- **Request**: one call to the model. A prompt makes many.
- **Agent**: a subagent the main thread launched.
- **Harness**: the program the agent runs in: Claude Code, Pi, Codex or Antigravity (`agy`).

## Privacy

A record holds only counts, durations, times, token numbers, model ids, dates, hashes and words from fixed lists. It never holds the text of a prompt or an answer, a command, a tool's input or output, a file path, a repository, branch or project name, a host or user name, an account id, the harness's own session id, a URL or an environment value.

Each rule needs a test that fails without it:

- **Names come from fixed lists.** A harness, tool kind, hook event, agent type or token type outside its list becomes `other`. A tool whose name starts with `mcp__` becomes `mcp`. The name of your MCP server or your own agent never reaches a record.
- **Model ids are checked** by `modelId` in `session.ts`. A known model keeps its name. Something that is missing or looks like a credential becomes `unknown`, and any other name, such as a fine-tune's, becomes `other`.
- **Times are rebuilt** from a parsed date (`safeTime`), so no text of the host is copied.
- **Only named fields are read** from a transcript, and a record with an unknown field is refused.
- **A scan looks for leaks.** A test puts marker words in the prompts, paths, branch names, tool inputs and ids of its fixtures, runs the whole collection, and fails when one appears in any file.
- **Your name is only in Git.** A commit carries the author you configured, and no file does.
- **A machine shows its label**, which has at most 40 letters, digits, spaces and `._-` and nothing that looks like a credential, or else its id.
- **Nobody's telemetry repository is named or linked** in this repository's code, workflows, documentation, data, commits or pull requests. Write "the telemetry repository" or "the remote".

Nothing copies telemetry into the public repository: no workflow, no scheduled job and no command. A maintainer who wants a figure in a document copies it by hand, after reading it. `summary.json` is made for that, because it holds machine ids and numbers, but no machine names and no remote.

## The session record

There is one JSON file for each session, made only from that session's transcript, so it can be made again at any time. From V8 it also uses the signals of that session's hooks.

It is checked with Effect Schema, which refuses unknown fields. A file may be at most 512 KiB: the writer refuses to write more, and the reader skips a larger one with a warning.

| Field                                | What it holds                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schema`                             | `2`                                                                                                                                                          |
| `key`                                | The session key, explained below                                                                                                                             |
| `machine`                            | The machine id, twelve hex digits                                                                                                                            |
| `harness`                            | `claude`, `pi`, `codex` or `agy`                                                                                                                             |
| `environment`                        | `local`, `cloud` or `benchmark`                                                                                                                              |
| `os`                                 | `linux`, `darwin` or `win32`                                                                                                                                 |
| `versions`                           | `holyagent`, the version that collected, and `host`, the harness's version when it writes one                                                                |
| `startedAt`, `lastAt`, `collectedAt` | UTC times of the first entry, the last entry and the collection                                                                                              |
| `state`                              | `open` while the session may grow, `final` after 24 hours without a new entry                                                                                |
| `prices`                             | `{ retrieved }`: the newest date of the prices used, or `null` when none was                                                                                 |
| `prompts`                            | The counts `{ first, followUp, steering, autonomousTurns }`                                                                                                  |
| `promptTotals`                       | The prompts, usage and time of the `first` and `followUp` prompts, apart                                                                                     |
| `usage`                              | The tokens and cost of the whole session, the sum of the next two                                                                                            |
| `mainUsage`, `agentUsage`            | The same for the main thread and for all agents                                                                                                              |
| `models`                             | The same for each model                                                                                                                                      |
| `byDay`                              | The prompts and usage of each UTC day                                                                                                                        |
| `promptRows`, `promptRowsDropped`    | The first 1,000 prompts in order, and how many more there were. A row is `{ at, kind, ms, steering, autonomousTurns, calls, toolCalls, tokens, costMicros }` |
| `latency`                            | `prompt`, `tool`, `hook`, `agent` and `firstToken`, and `toolByKind` and `hookByEvent`                                                                       |
| `counts`                             | `toolCalls` and `toolErrors` by kind, `compactions`, `interrupts` and `hookRuns` by event                                                                    |
| `agents`                             | `{ spawned, completed, failed, stopped, unfinished, byType }`                                                                                                |
| `histograms`                         | `promptTokens`, `promptCostMicros`, `promptMs`, `promptToolCalls`, `promptAutonomousTurns` and `promptCacheHit`                                              |

**The session key** is the first 16 hex digits of `sha256("holyagent-session-v2" NUL harness NUL host-session-id)`. The harness's own id never leaves the machine, so nobody can match a record to a transcript or a cloud session link. The key does not depend on the machine. A session resumed in a second cloud container keeps its key and counts once.

**Usage** is `{ calls, uncachedInput, cacheRead, cacheWrite, cacheWrite1h, output, costMicros, pricedCalls, partialCalls, unpricedCalls }`. The four token types (`uncachedInput`, `cacheRead`, `cacheWrite`, `output`) never overlap. `output` includes reasoning, and `cacheWrite1h` is the part of `cacheWrite` that lasts an hour and costs more. `calls` is the sum of the last three. Money is in whole millionths of a dollar, so sums are exact.

### Counting prompts

Each message of a person arrives in one of three ways:

| `delivery`   | What happened                                                                                                                           | What it counts as                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `idle`       | It was sent while the agent was not running                                                                                             | A prompt: `first` if it is the session's first, else `followUp`                                                                       |
| `running`    | It was sent while the agent ran                                                                                                         | `steering`. Its tokens and time belong to the prompt in progress                                                                      |
| `autonomous` | The harness or an agent started work itself: a background task ended, a scheduled wake, a message of another agent, a hook that goes on | An autonomous turn of the latest prompt, which also gets its tokens and time. With no earlier prompt, they count for the session only |

The number of prompts is `first + followUp`, so steering never changes a mean. A prompt ends when the agent stops. The time you spend reading and typing is in no figure.

### Counting agents

An agent is one launch of a subagent. `unfinished` means nobody saw it end, as in the [benchmark](benchmark.md). `byType` uses HolyAgent's specialist names and the host's own agent types, and any other type is `other`.

An agent's requests are in `agentUsage` and `usage`, but its session is never counted as a session of its own. The session and prompt counts are those of your conversations.

### Counting cost

The cost is what the same tokens would cost through the vendor's API at list price. It is for comparing work, and it is not your bill.

- Each request is priced on its own with `requestCost` in `packages/core/src/pricing/prices.ts`, because the price can depend on the length of that request's prompt. It gets the model, the token types and, for Claude Code, the request's `speed` and `inference_geo`.
- `priced` means every token has a price. `partial` adds the part that has one: a Codex request is at most partial, because of its cache writes. `unpriced` adds nothing and is counted, never shown as 0. Fast mode without a fast price is unpriced, and so is Kimi.
- A `final` session keeps the prices of the day it was collected, and a later [price refresh](pricing-refresh.md) does not change it. An `open` one uses the newest table each time. `prices.retrieved` says which.
- Node cannot load the price table. There, every call is `unpriced` and the tokens are kept.

### Measuring time

A latency is `{ count, sumMs, maxMs, histogram, sources }`. The mean is `sumMs / count`. Percentiles come from the histogram, so they are the upper bound of a bucket and not exact. `sources` says where the numbers came from: `transcript`, `rollout`, `session`, `hook` or `signal`.

| Latency      | What it measures                              | Claude Code                                                                                                    | Pi                                                                | Codex                                                             |
| ------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| `prompt`     | From the message until the agent stops        | Times of the transcript's entries. Exact from the `UserPromptSubmit` and `Stop` hooks in V8                    | Times of the messages. Exact from the extension's events in V8    | `duration_ms` of the event that ends the turn                     |
| `tool`       | One tool call                                 | From the entry of the call to the entry of its result, waits for permission included                           | Times of the messages. `durationMs` of `tool_execution_end` in V8 | `duration` of the end of a command or MCP call, none for the rest |
| `hook`       | One hook run                                  | `durationMs` of each hook in a stop-hook summary. HolyAgent's own hooks are timed by its run records, as today | None until V8                                                     | None, because HolyAgent registers no Codex hook                   |
| `agent`      | A subagent, from its launch to its result     | Times of the launch and the result                                                                             | The same                                                          | `started_at_ms` and `completed_at_ms` of the spawn events         |
| `firstToken` | From the start of a prompt to the first token | Not recorded by the host                                                                                       | Not recorded                                                      | `time_to_first_token_ms` of the event that ends the turn          |

What a harness does not give is absent, never zero, and the README says "not measured by this harness". Claude Code also offers a tool time without the permission wait, in `PostToolUse`. Reading it would start a process for every tool call, which HolyAgent [removed on purpose](../guide/hooks.md#removed-from-the-predecessor).

### The histograms

A histogram has fixed upper bounds, inclusive, and one more count for what lies above the last. Two of the same scale add up number by number, which keeps every total exact in any order. Changing a bound changes what old counts mean, so it needs `schema: 3`.

| Scale    | Upper bounds                                                                                                           | Used for                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ms`     | 100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000, 600000, 1800000, 3600000                         | Every latency, and `promptMs`                                           |
| `tokens` | 1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 5000000, 10000000                                    | `promptTokens`, the four types together                                 |
| `usd`    | 10000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000, 25000000, 50000000 (millionths of a dollar) | `promptCostMicros`                                                      |
| `count`  | 0, 1, 2, 4, 8, 16, 32, 64, 128                                                                                         | `promptToolCalls`, `promptAutonomousTurns`                              |
| `ratio`  | 0.1, 0.2, ... 1.0                                                                                                      | `promptCacheHit`: `cacheRead` over uncached input plus both cache parts |

## The telemetry repository

Before v2, records lived in `events/<machine id>/<UTC day>.jsonl`. Now each machine has a folder at the root, and writes only there:

```
README.md                         all machines, derived
summary.json                      all machines, derived
<machine id>/                     twelve hex digits; only that machine writes below it
  README.md                       this machine, derived
  summary.json                    this machine, derived
  meta.json                       the machine's label, as today
  <UTC day>.jsonl                 run records of hooks and CLI runs, as today
  sessions/
    <YYYY-MM>/                    the month the session started in, so a session never moves
      README.md                   the month's sessions, derived
      <harness>-<key>.json        the session record
      <harness>-<key>.md          this session, derived
```

A **derived** file is made from the others. Nobody edits or merges it by hand. It holds no time of its own and lists everything in a fixed order, so a sync that brings no new data changes no derived file.

The records of hook and CLI runs keep their format. `telemetry report` reads them from the new place, and from `events/` as long as a remote still has it.

### Adding sessions up

A summary adds up a set of sessions, and two summaries add up to a third. Each machine has one, made from all its session files. The one at the root is made from the machines' summaries, so a sync reads one small file per machine instead of every session.

| Field                           | What it holds                                                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `scope`, `machines`             | `machine` or `all`, and the ids it covers                                                                       |
| `period`                        | The first and last time in it                                                                                   |
| `sessions`                      | How many in all, how many `open`, and how many by harness and environment                                       |
| `prompts`                       | The count, usage and time of `first` and `followUp` prompts, and the totals of `steering` and `autonomousTurns` |
| `usage`, `byHarness`, `byModel` | The usage in all, and by harness and model                                                                      |
| `byDay`, `before`               | The last 90 days one by one, and everything older together                                                      |
| `latency`, `histograms`         | Merged                                                                                                          |
| `agents`, `counts`              | Added up                                                                                                        |
| `keys`                          | The sessions it counts, so a session that two machines hold is counted once                                     |

Means per prompt are sums divided by the number of prompts, for all prompts and for `first` and `followUp` apart. The share of each token type is worked out when it is shown, and not stored.

### Merging without conflicts

**Two machines never write the same record.** The one exception is a session resumed in another cloud container. There the later copy wins: the one with the later `lastAt`, then more calls, then `final` over `open`, then the greater machine id. A machine whose copy lost has its part added up again without that session.

**The harnesses of one machine** share its folder. Their session keys differ, their day files are merged line by line as today, and the derived files are made again.

**Derived files conflict all the time, which is fine.** Every machine's data changes the root README. The sync takes either side and makes the file again from the merged data, in `settleConflicts`, before it commits. A pull request the sync opens for a protected `main` (`machines/<machine id>`) can show a conflict on the two root files, and the next sync clears it.

**Only expected files reach your disk.** The sync admits the two root files, machine folders and the file names above. Anything else a remote holds stays in Git's objects, as today. A hostile `README.md` is overwritten.

**There are limits,** in `limits.ts` and checked by `treeProblem` before a merge writes anything. A session is two files, so the old limit for the whole tree, 21,000 files and 256 MiB, would fill up in months. Now each machine folder may hold 40,000 files and 256 MiB, `events/` keeps the old limit, and the whole tree 100,000 files, unknown ones included, and 1 GiB of known files. The summaries that are read to make the root page have limits of their own, 8 MiB each and 64 MiB together, and session pages are only made while they fit in the machine's folder. The same check runs before a push, so no sync sends a tree that the next one would refuse. The commits that both sides share are listed with the same limit before a merge (`historyProblem`), because git reads their whole trees. These numbers are a security setting. The number of machine folders that are read stays at 1,000, and more than that does not stop a merge: every cloud container is a machine, so a limit of 100 that refused the merge would end the sync of a person who uses the cloud every day.

**Moving over.** Every sync moves what it finds of this machine in `events/<id>/` to `<id>/`, because an older version of another agent can still write there. A machine that is not upgraded yet keeps writing to `events/`. Both places are read, and a machine is counted once. Upgrade every machine before you rely on the totals.

### What the READMEs show

They are plain Markdown that GitHub renders, with relative links only. Every number is checked, and no cell holds text from a transcript. A test renders hostile data and checks that every link stays inside the repository.

- **The root README** shows the totals: sessions, prompts, steering, autonomous turns, tokens by type, cost, and the calls with a partial or missing price. Then come tables by harness and model, the mean per prompt, latencies (count, mean, p50, p95 and maximum), agents, bar charts of tokens per prompt and of the token mix, and the last 30 days. A table of machines links to each one's README. Two or more cloud containers share one row. A footer says what generated the file.
- **A machine's README** shows the same for that machine, its latest 50 sessions and a link to each month, whose README lists all of that month's sessions.
- **A session's README** shows the facts, usage and cost, its first 100 prompts and the number of the rest, latencies, agents and histograms.

## How sessions are collected

The [scheduled sync](../guide/telemetry.md) carries v2 as well: a job on a computer, and a loop plus a start at the end of each turn in a cloud container, every `telemetry.syncInterval` minutes (30 by default), with no session open. v2 adds two steps in front of it:

1. **Collect.** Find the session files that changed since the last time, read each one and write its record. `collect.json`, in the harness's telemetry folder and outside the repository, remembers the size, time, key and state of each transcript, so an unchanged one is not read again. It also remembers the requests already counted, so a forked or resumed transcript does not count them twice. A transcript over 128 MiB is skipped and counted.
2. **Derive.** Make the READMEs and summaries whose data changed.
3. **Commit, merge and push**, as today.

`holyagent-cli telemetry collect` does the first two without Git or a network, so a machine with no remote can read its own sessions. Hooks do not get slower: a run still appends one line, in about 0.1 ms, and no hook reads a transcript.

Collection reads the same session files as `telemetry usage`. It follows `telemetry.enable` and `HOLYAGENT_TELEMETRY=off` just as recording does. Nothing is shared until you set a remote.

### Who the commits are from

The sync uses your own `user.name` and `user.email`, read once per sync from your global and system Git configuration, never from the telemetry repository. An `author.name` or `author.email` there comes first, as it does in Git. In a cloud container it uses the author of the project's clone, the two keys `holyagent-cli vcs identity` writes. If there is no identity, or it is an agent's own (`looksLikeAgent` in `packages/core/src/vcs/identity.ts`), the sync falls back to `HolyAgent telemetry <telemetry@holyagent.invalid>`, so it never fails for that reason and never commits as an agent.

### Reading each harness

A **collector** reads one harness's files into a neutral list of events, and `buildSession` turns that list into the record. The events are `input`, `request`, `toolStart`, `toolEnd`, `hook`, `agentStart`, `agentEnd`, `compaction`, `interrupt` and `stop`.

**Claude Code** keeps transcripts in `projects` below `CLAUDE_CONFIG_DIR`, or `~/.claude`, with each agent's in `subagents/agent-<id>.jsonl`.

- A request is an `assistant` entry with `message.usage`, counted once per `message.id`, because Claude Code writes one entry for each block of an answer. `input_tokens` is the uncached input. `cache_read_input_tokens`, `cache_creation_input_tokens` and `cache_creation.ephemeral_1h_input_tokens` give the rest, and `speed` and `inference_geo` the price.
- A message is `idle` when the last answer ended with `end_turn` or there was none, `running` when a tool call was open or the last answer ended in `tool_use`, and `autonomous` when it did not come from a person. Newer versions say so in `origin`, `turnOrigin` and `queue-operation` entries. Anthropic does not document those, so the collector uses them when they are there and the first rule when they are not.
- A tool call is a `tool_use` block and the `tool_result` with the same `tool_use_id`. An agent is a call of the `Agent` tool. A hook's time is `hookInfos[].durationMs`, and its `command` is never read. A compaction is a compact-boundary entry.
- The environment is `cloud` when `CLAUDE_CODE_REMOTE=true`, else `local`.

**Pi** keeps sessions in `sessions` below `PI_CODING_AGENT_DIR`, or `~/.pi/agent`, in `<timestamp>_<session-id>.jsonl`.

- An assistant message's `usage` gives `input`, `output`, `cacheRead` and `cacheWrite`. The usage of a compaction or a branch summary adds to the totals and is not a request of a prompt.
- Pi marks no steering. A message after the end of a run counts as `idle`, and one after a tool result or a tool call as `running`. That is an inference, which V6 has to check on a recorded session. In V8 the extension's `input` event gives the real answer in `streamingBehavior`.
- A forked session, with `parentSession` in its header, does not count the entries it copied.

**Codex** keeps rollout files in `sessions/<year>/<month>/<day>` below `CODEX_HOME`, or `~/.codex`. OpenAI does not document the format, so the collector reads only the fields it names.

- A request is a `token_count` event. Its tokens are the increase of `total_token_usage` since the last one. Events can repeat, and `info` can be null, so equal totals add nothing. `uncachedInput` is `input_tokens - cached_input_tokens`. V7 has to check that reading against an example worked out by hand and OpenAI's definition, or cached tokens would count twice.
- A turn starts at `task_started` and ends at `task_complete`. A message inside a turn is `running`, and one that opens a turn is `idle`. This too is an inference to test.
- A session that belongs to a subagent names its parent thread and is folded into it.
- HolyAgent registers no Codex hook, because Codex runs one only after you review and trust it ([hooks.md](../guide/hooks.md#codex-hooks)). V7 therefore reads files only. It also teaches `telemetry usage` to count Codex.

**Antigravity** (`agy`) keeps a transcript of each conversation in `transcript.jsonl`, with the whole text of long fields in `transcript_full.jsonl` beside it. `packages/core/src/usage/agy-thread.ts` already reads the messages, their times and the tool calls. What else a session holds is not known yet, tokens included, so V9 starts by finding out, on sessions made for it. What Antigravity does not give is shown as not measured, never as zero. HolyAgent does not record its own runs under Antigravity either.

## The benchmark and single directories

The benchmark already writes `metrics.json` for each run, and that stays. If it wants the same figures as v2, it can call `buildSession` on the run's own transcript and keep a record with `environment: "benchmark"` in the run's folder. A benchmark's figures never enter a machine's folder, its totals or a sync. That change belongs to `scripts/benchmark/` and needs only V1 and V5.

A directory can already keep the records of HolyAgent's own runs inside it, apart from the account's ([telemetry.md](../guide/telemetry.md#a-directory-that-keeps-its-own)). For sessions, `holyagent-cli telemetry collect --from <sessions folder> --to <output folder>` will write the same layout into any folder, with no Git and no network. The path of a project is used to find its transcripts and is never written to a file. The shared telemetry repository shows no figures per project, because a project's name is something it must not hold.

## The steps in detail

Build them in order, unless a step says it can move. Each is one change that passes `mise run verify` and updates `docs/guide/telemetry.md`. V8 also needs `mise run build`. No step rewrites or deletes an existing test, and none touches the scheduled job, its launcher or the cloud loop. Paths are under `packages/runtime/` unless they say otherwise.

**V1, built.** `src/telemetry/v2/` holds `session.ts`, `histogram.ts`, `build.ts`, `aggregate.ts`, `layout.ts` and `render.ts`. The last two are for V4. The tests are `telemetry-v2-schema.test.ts`, `telemetry-v2-aggregate.test.ts` and `telemetry-v2-readme.test.ts`.

**V2, cost, built.** `loadPricer` in `src/telemetry/v2/price.ts` wraps `requestCost` for `buildSession` and loads the price table only when it is called. Its test is `telemetry-v2-price.test.ts`. Only `mise run pricing:refresh` changes the table. That a `final` record keeps its price date depends on the collector not making it again, so V5 tests it.

**V3, the commit author, built.** `commitAuthor` in `src/telemetry/author.ts` finds the identity once per sync, and its tests are in `telemetry-sync.test.ts`. The loop of a cloud container knows no project, so what it commits between two turns has the fixed identity, unless the container's own Git configuration names you.

**V4, the layout, built.** It is the only step that changes what is on the remote. `runs.ts` lists the run files of both layouts, `tree.ts` checks what a remote holds, `derive.ts` makes the pages and summaries, and `repository.ts` moves the old files (`moveEvents`), settles conflicts (`settleConflicts`) and calls the other two. A page is only made once a machine has a session, so nothing changes at the root before V5. The tests are in `telemetry-sync-layout.test.ts`.

**V5, Claude Code.** Needs V1, V2 and V4.

- Add `collect/claude.ts`, `collect/cursor.ts` and `collect/index.ts` in `src/telemetry/`, one call in the sync, and the command. Extend the reader in `src/usage/claude.ts` instead of adding a third: `packages/core/src/usage/claude-agent.ts` already reads the same transcript for other fields, and joining the two is a later change.
- Test over made-up transcripts with totals worked out by hand: each kind of prompt, each token type and the cost, one entry per `message.id`, tool and hook times, agents, a fork counted once, a transcript over the limit, a second run that reads nothing, a `final` record that keeps its cost and price date after a price refresh, transcripts with and without the undocumented fields, and the leak scan.

**V6, Pi.** Needs V4 and V5.

- Add `collect/pi.ts`, and read times and the fork header in `src/usage/pi.ts`. Pi has no Stop hook, so its records leave only through the loop, as today.
- Test on a real Pi session file with steering, a fork and a compaction.

**V7, Codex.** Needs V1, V2, V4 and the shared parts of V5.

- Add `collect/codex.ts` and a Codex source for `telemetry usage`.
- Test totals by difference, repeated and null `token_count` events, cached tokens not counted twice, partial cost, turn durations, and a subagent folded into its parent.

**V9, Antigravity.** Needs V1, V2, V4 and the shared parts of V5, like V7, and may land before V6, V7 or V8. Its harness name, `agy`, is already in the record, so no record has to change for it.

- Find out first what its sessions record, on made-up ones: requests, tokens, models, times, tools, agents and how a message was sent. Write it under [How sessions are collected](#how-sessions-are-collected).
- Add `collect/agy.ts`. A session with no token counts has to show them as not measured, which the record cannot say yet if a request must have tokens.
- Test over made-up transcripts, with what is missing shown as not measured.

**V8, exact times and `fork`.** Needs V4, V5 and V6.

- Add `fork` to the SessionStart matcher in `packages/integrations/claude/src/generate.ts`. Claude Code lists it as a source, and the matcher is still `startup|resume|clear|compact`.
- Write one local signal line from the `UserPromptSubmit` and `Stop` hooks, which run anyway, and from the Pi extension's events (`tool_execution_end.durationMs`, `streamingBehavior`). It adds no hook and no process. Anyone who wants `duration_ms` from `PostToolUse` has to measure its cost first and ask.
- Test the matcher, a signal that replaces the transcript's time, a signal with no session, and that a signal holds a hashed id and no text.

## What the harnesses document

Read on 2026-12-16. Check these again before you build on them.

- **Claude Code hooks** ([documentation](https://code.claude.com/docs/en/hooks)). `SessionStart` has the sources `startup`, `resume`, `clear`, `compact` and `fork`. Every hook gets `session_id`, `prompt_id`, `transcript_path`, `agent_id` and `agent_type`. `PostToolUse` and `PostToolUseFailure` may give `duration_ms`, which leaves out permission prompts and PreToolUse hooks. `SubagentStop` gives `agent_transcript_path`, and `Stop` gives `last_assistant_message` and `background_tasks`. `SessionEnd` has 1.5 seconds by default, too short to collect anything.
- **Claude Code monitoring** ([documentation](https://code.claude.com/docs/en/monitoring-usage)). It has the same token types, and an event whose `delivery.mode` is `mid_turn` carries the running turn's `prompt.id`. That is the documented meaning of steering. v2 uses the same words but not OpenTelemetry, which needs an exporter and a collector on every machine.
- **Claude Code transcripts** have no documented format. The fields above were seen in version 2.1.348 and in the readers HolyAgent already has.
- **Codex hooks** ([documentation](https://developers.openai.com/codex/hooks)) include `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `PreModelRequest`, `PostModelRequest`, `Stop`, `Interrupt` and `SessionEnd`. "Non-managed hooks must be reviewed and trusted before they run". None documents a duration.
- **Codex's protocol** ([protocol.rs](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs)) defines `TokenUsage`, `TokenUsageInfo`, `TokenCountEvent`, the turn, command, MCP and spawn events and their times. The wrapper of the rollout file is known only from other people's parsers.
- **Pi** ([session format of 1.5.2](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/docs/session-format.md), [extensions](https://docs.pi.dev/latest/extensions)) documents the path, header, entry types and `usage` of a session file, the events `input`, `agent_start`, `turn_start`, `tool_execution_end` (`durationMs` is absent when the tool did not run), `agent_end` and `agent_settled`, and the `fork` reason of `session_start`.
