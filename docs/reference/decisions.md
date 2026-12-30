# Decisions

Why HolyAgent is built the way it is—each decision, its rationale, and what was tried or rejected. For how to use each feature, see [Using HolyAgent](../guide/usage.md).

Many choices come from **the HolyClaude audit** (one long session: 299 specialist launches, 326 Assignments, ~397 commits; findings cited by id such as `mechanisms-3`).

## Core principles

- **Mergeability first:** repository CI, branch protection, review bar, and conventions outrank user defaults, which outrank HolyAgent defaults. "Merge-ready" also requires clean final code reviewed in proportion to risk; taste alone never blocks a PR.
- **Root plans and judges; specialists execute:** the root owns conversation, acceptance, and VCS, runs no heavy checks itself, and reacts to completion wakes instead of polling.
- **Signal over chatter:** the root writes to the user for decisions, blockers, final reports, and brief acknowledgments; intermediate progress lives in its task list.
- **Evidence before acceptance:** acceptance requires concrete evidence for every blocking criterion, never claims.
- **Instructions over rigid guards:** agents receive rules with reasons; programmatic guards step in only where mistakes are irreversible.
- **Language:** commits, PRs, docs, and instructions follow the repository's language (English by default); replies match the user's language.

## Specialists

### Ten base agents instead of 18 fixed roles

Claude Code, Pi, Codex, and `agy` all share six base agents: four kinds (`reader`, `writer`, `visual`, `inspector`) across two tiers (`default`, `heavy`; `visual` and `inspector` are only `heavy`). A reader and an inspector also carry a short section on reviewing; the brief says the rest of what a role needs.

- Capability is the boundary: `Reviewer.visual` always runs as an `inspector` so a reviewer cannot modify what it judges.
- Legacy per-role aliases were removed to save per-session context (existing state records still load).
- Each host maps tiers cleanly: Claude Code via agent files, Pi via `pi.routes` at launch, Codex via `agents/holyagent-*.toml`, `agy` via `pro` (Gemini Helium) for `default` and `inherit` for `heavy`. Codex cannot strip edit tools from subagents, so readers/inspectors are read-only by instruction only.

### Claude Code tier models and aliases

As of 2026-12-29: `default` = Sonnet 5.6 `low` (index 52.5, $0.0066/task) and `heavy` = Opus 5.6 `low` (63.5, $0.0124). The third tier, `light`, went when `heavy` came down from `medium` (63.7, $0.0139) to what `default` ran: of 258 pieces of work in a week only 18 had been light, and the name `default` now means the cheaper model, so it is what comes first. On Codex the two run GPT-6.2 Sol at `low` and GPT-6.3 Astra at `medium`. Haiku 5.5 was dropped after its plan cost rose 12–15× while scoring 37.9 ([routing-evidence.md](routing-evidence.md#claude-code)).

Agent files use `opus` and `sonnet` aliases rather than pinned model IDs so `ANTHROPIC_DEFAULT_OPUS_MODEL` (Sonnet root, Bedrock/Vertex/Foundry) keeps working.

### Tier escalation, delegation threshold, and tool lists

- **No tier-refusal guard:** the root chooses tiers by judgment rather than hard blocks or benchmark numbers in prompts; `assignment raise` logs reasons for escalations.
- **Delegate only what repays another agent:** in Claude 5.6, short edits stay with the root; longer or parallel work delegates, preferring `default` when sufficient.
- **Explicit specialist tool lists:** inheriting all user MCP connectors inflated writer context from ~30k to ~65k tokens; writers now receive built-in tools only, visual/inspector roles receive visual servers, and shell specialists receive `Monitor` (`tool-use-3`).
- **No automatic specialist reuse:** `assignment dispatch` always suggests a fresh specialist; the host/model decides live resumes (`HOLYAGENT_REUSE_TTL_MINUTES` was removed).
- **Parallel worktrees by default:** each writer works in its own worktree to avoid branch/build collisions; specialists run targeted checks while the full suite runs once per branch.
- **Host search tools:** bundled `rg`/`fd` requirements were dropped; agents use whatever search tools exist on the machine (Pi ships `fff`, [pi.md](../guide/pi.md#fast-search-with-fff)).

## Reviews and evidence

- **Proportional review depth:** sibling changes with shared criteria share one independent review; critical changes keep dedicated reviews; only evidence-backed blockers trigger repairs by the original writer; the root delegates probes to `default` specialists.
- **First-pass built-in reviews on commits:** `Reviewer.code` starts with `/code-review` (first pass only in Claude 5.6; reads repair diffs directly after) and `Reviewer.security` with `/security-review`, avoiding duplicate review passes (`mechanisms-1`).
- **Short evidence and root visual sign-off:** the root inspects summaries and final screenshots at agreed viewports rather than raw logs, keeping final visual acceptance with the root.

## Assignments and records

- **Three calls per Assignment:** `dispatch`, `record`, `close` (with `--accept` validating the `evidence:` block), down from 4+ in HolyClaude where verification steps ran 0 times in 326 Assignments (`tool-use-8`, `mechanisms-5`, `mechanisms-6`).
- **Optional direct root tracking:** `assignment start` tracks root work when ordering or acceptance matters (refusing Reviewers and `independentFrom`).
- **Batch record updates:** chaining dependent shell calls and updating records only at durable milestones avoids high root call counts (one session spent 239 of 812 calls on bookkeeping).
- **Intent before first commit:** prevents untracked commit chains while keeping `vcs commit`/`pr` non-blocking with an `unrecorded` notice. Choosing `branch` mode authorizes pushing `holyagent/state` from cloud containers too.
- **Single replaceable `--status`:** replaced growing lists of dated assumptions (up to 25 KB at session start); requirements display in full on resume/compact up to budget.
- **Settle prior open Intents first:** session start lists open Intents from other sessions so the root closes finished ones before starting new work.

## Cost and context

### HolyAgent sets the compaction window

Setup writes `autoCompactWindow: 400000` and `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97"` (compacting around 367,000 tokens, matching Claude Code's Auto experiment measured on 2026-12-07 on 2.1.337) to prevent runaway cache-reread costs (HolyClaude reached 784,000 tokens and discarded ~2.9M cached tokens, `cache-reuse-3`).

Settings must exist before session startup (hooks cannot alter a live session's window, verified 2026-12-11 on 2.1.345). Shared `project` settings require explicit `--compaction apply|keep`, and user overrides above 400k are reported rather than overwritten.

### Root effort, specialist cache, and quiet wakes

- **Root effort (`medium` on Opus 5.6 since 2026-12-24):** matched `high` on 36/39 behavior evals at 9% lower cost and 15% less time ([routing-evidence.md](routing-evidence.md#the-roots-effort)). Written on explicit setup runs (never shared `project` settings) and preserved by `--keep-effort`, session-start repairs, and `doctor --fix`.
- **1-hour specialist cache (`subagentPromptCacheTtl: "1h"`):** switched from `5m` on 2026-12-25 after 58 expiries rewrote 15M tokens in 3 days ([cache-and-workflows.md](cache-and-workflows.md#keeping-the-cache-warm)).
- **No cache/cost talk in prompts:** fixed-prefix layout preserves caches automatically (`mechanisms-9`, `root-conduct-11`, `cache-reuse-9`).
- **One-line no-op wakes & session breaks:** avoids burning 225k-token context reads on in-progress CI wakes; root notes natural fresh-session breaks without forcing them.
- **Fast session-start:** reads open Intents only (HolyClaude timed out at 11.9 s loading all 326 Assignments, `mechanisms-7`).

## Speed and platforms

- **A native program in Blood:** hooks and commands run many times in a session, and each one started Bun. On Linux x64, a session start fell from 89 to 4 ms and a waiting `lease run` from about 40 to 4 MB of memory. Parts move over one at a time, and tests hold both versions to the same answers, so JavaScript stays the fallback ([how it starts](../maintain/aot-builds.md)).
- **Linux and macOS on Apple silicon only:** Windows and Intel macOS were dropped in 0.6.0, because every platform branch would have had to be written and tested again in Blood.
- **One provider per Pi session:** choosing among providers inside a session by evidence, price, quota, and cache was a lot of code for few setups. T3 Code still picks the provider of each specialist.
- **A daily cleanup that keeps what is in doubt:** it removes only merged work trees that agents committed in and folders that tools make again. An early version that also removed clones and pushed branches could lose work, so those parts were taken out.

## Hooks

- **No broad Bash/file-write guard:** HolyClaude ran 11,949 hook processes (1,456 s) with ~78% false denials (`mechanisms-3`). Replaced by instructions (`vcs commit`, no unauthorized force-push).
- **No destructive-Git confirmation hook:** removed from 0.5.1 dev builds because it stalled authorized work; use Claude Code `permissions.ask` if desired.
- **As few hooks as possible:** each hook costs every session time and can fail, so only what must happen at a moment of its own stays one. In 0.6.7, `vcs commit` took over the note of a work tree, `vcs pr` the facts about who else has the pull request in hand, and `assignment close --from-agent` the record of a launch. Claude Code's own permission question replaced the approval of workflow scripts.

## Git, pull requests, and state

- **Commits via `holyagent-cli vcs`:** strips AI attribution and refuses agent/user prose (`stacks-vcs-4`); removed GitHub API committing due to cloud blocks and signature drift.
- **Claude Code's built-in git instructions stay on:** avoids mutating non-HolyAgent sessions; root rules explicitly govern where they differ.
- **One reason per PR, stacked only when dependent:** keeps PRs mergeable and avoids floods of tiny PRs while still supporting stacks (`2026-12-19`).
- **One skill, `commits-and-pull-requests`, covers delivery to the end:** merges only on explicit user approval (`stacks-vcs-6`).
- **Cloud sessions keep the assigned checkout clean:** work happens in worktrees so the claude.ai panel shows no stray diff.
- **Three state modes (`branch`, `work`, `local`):** eliminates record-only commits on work branches (328 of 397 HolyClaude commits, `stacks-vcs-1`). Unset defaults to `local` so nothing creates/pushes branches unasked; root selects automatically only from clear repo signals.

## Setup and installing

- **Plugin-only install:** dropped legacy repo-clone bootstrap and prerequisite installers.

### The plugin's version is its commit

Neither `.claude-plugin/marketplace.json` nor `plugin.json` declares `version`, so Claude Code treats every push on `main`/`next`/`dev` as an update instead of sticking on the first install of a ZeroVer release (`scripts/version.txt` carries HolyAgent's version).

- **Self-repairing local setup & reversible scopes:** installing the plugin opts into missing-key repair without nagging; `--scope user|project|local` and `--undo` (backed by private `setup-records.json` outside the repo, rejecting symlinks) make testing safe.

### Setup writes the root agent into your settings

Claude Code deprecated plugin-declared default `agent`, so setup writes `agent: "holyagent:holyagent"` where unset; on a first session before setup runs, `session-start` directs the main thread to read the root file first.

- **Cloud setup & channels:** claude.ai setup script runs from `~` with `|| true` following your user `releaseChannel` (`latest`, `next`, `dev`, or exact version), writing marketplace/plugin entries on non-`latest` channels so the plugin matches the CLI.
- **Codex Cloud:** offers a one-line `--cloud` route alongside the legacy receipt-producing installer; both remain untested.
- **Sharded CI and macOS:** PR suites run in 4 Linux shards behind the stable `check` aggregator, and `test:os` runs in a `macos` job.

## Skills and instructions

- **Prompt vs skills:** always-needed rules live in prompts; situational workflows live in skills loaded by description.
- **Standalone skill bundles:** 4 topic plugins (`design`, `iteration`, `delivery`, `prompting`) for Claude Code and Codex, and 1 combined package (`pi-holyagent-skills`, all 7 skills) for Pi, generated from one source with variant markers ([owned-skills.md](../maintain/owned-skills.md)).
- **One `hillclimb` loop for all iterative goals:** lightweight by default (~40% fewer bytes), stops when goals are met or no viable lever remains, starts without waiting for confirmation.
- **One shared source across model families:** eliminates drifted per-family copies; family folders hold overrides only when required.
- **Ongoing work survives new requests:** new requests join in parallel or run immediately instead of cancelling active work.
- **Structured requirements, not verbatim quotes:** keeps public state branches clean while preserving every number, condition, and reason. Published records also refuse home folders, email addresses, and the person's Git name, since a pushed branch keeps its history.
- **Readable shell commands:** chained with `&&`/pipes without heredocs/loops for auto-approval—except Opus 5.6 dropped loop/heredoc limits in 0.5.2 after an 8-run test cut average cost 37% ($0.23 vs $0.37) and tool calls from 39 to 7 with 100% pass rate.
- **Kept from HolyClaude:** fixed-prefix prompts, narrow hooks, isolated file ownership + independent reviews, TOON/JSON interfaces, Effect + Bun, and `.holyagent/` state.
