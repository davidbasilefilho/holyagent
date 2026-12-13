# Cache and workflows

The model never reasons about the prompt cache, its lifetime or cost. The design carries that knowledge, so prompts contain no cache or TTL talk to follow, misread or report on. This page lists the mechanisms and then how the root runs workflows.

## Mechanisms

**Static first.** Every prompt puts stable material before task specifics. The agent files, skills and instruction text hold no dates, counters or state. The brief that `assignment dispatch` writes to a file, and points the specialist to in a two-line prompt, has a fixed order (role line, objective, scope, constraints, ownership paths, criteria, required evidence, closing instruction). Changing the system prompt, the tools or the roster mid-session would invalidate the prompt cache, so such changes ship only as versioned releases. The audit of the predecessor found this layout cost nothing: no tool, agent or skill changes across 402 session starts.

**Warm reuse is the CLI's decision.** `assignment dispatch` prints either a spawn (`agent`, `model`, `effort`, `reason`) or `continue: <agentId>` with the same two-line prompt to send. The root only obeys. The CLI continues a specialist when it passes every stage, in order:

1. it is idle and has the same role task;
2. it launched as the tier (and so model) and effort the Assignment's route recommends, so its prompt prefix is identical. The registry holds the tier, model and effort each launch really used (the root's `--type` or the launched agent type, and the `effort` it passed); an entry from before tiers matches by its model's tier;
3. it finished inside the reuse window, 55 minutes by default, set by `HOLYAGENT_REUSE_TTL_MINUTES` (a number of minutes; anything else is a usage error). The window sits under the one-hour cache that `subagentPromptCacheTtl: "1h"` selects;
4. it is independent of the work the Assignment must be independent from;
5. its context is relevant: the Assignment is a follow-up of one it did, their ownership paths overlap, or they share related Assignments.

The strongest relevance wins, then the most recently finished. If a stage empties the pool the CLI spawns and the `reason` names the stage (`no idle specialist of this role task`, `no specialist of the same tier and effort`). A reviewer, or any Assignment that names `independentFrom`, never continues a specialist that worked on or reviewed those Assignments, so a reviewer is never the writer or an earlier reviewer of the change. The registry of launched specialists is per clone, in `.holyagent/local/specialists.json`.

**Cache lifetimes.** `holyagent setup` writes `subagentPromptCacheTtl: "1h"` into your user settings (Claude Code 2.1.242 or later), which covers subagents, workflows and Claude Code's own helper requests. Each generated specialist file also sets `experimental.cacheTtl: 1h`.

**Compact outputs.** CLI output is TOON, `status`, `show` and `list` print one row per record, specialists end with a fixed compact report (`result`, `changed`, `checks`, `blockers`, `questions`, `notes`, then an `evidence:` block) and long logs go to files outside the repository. The root's large prefix therefore grows slowly and stays warm.

## Workflows

A workflow runs one or more Assignments in one call. The plugin ships no workflow script: the point of a workflow is a script composed for the work at hand, so the root writes each one on the spot, inline, as the `script` of the `Workflow` call. `plan` reads the Ready Assignments and says how to run them: the Assignments to launch together, and for a writer with a review that names it in `independentFrom`, the writer and its review in turn. An `entry` is `{id, agent, model, effort, prompt}`, exactly what `assignment dispatch` printed; the script passes the agent and the effort, since the agent file pins the model.

The script is plain JavaScript with these parts:

- a literal `export const meta = { name, description }` first;
- one `agent(prompt, { agentType: "holyagent:<agent>", effort, label })` per Assignment, with the dispatched prompt, the effort the root chose and `label` set to the Assignment id, identical within a phase so the prompt prefix is shared, and no `schema`, so the call returns the specialist's own report;
- `pipeline()` over the Assignments, a writer and its review as one item of two stages so the review starts when its writer ends, and `parallel()` only for a stage that needs every earlier agent done;
- a returned object `{ done: [ids] }` of the Assignments whose agent returned a report; the reports stay out of the Workflow result, and so out of the root's context.

Work that would continue a warm specialist stays out of the workflow, since a workflow's agents are new and cannot be messaged; the warm context is worth more.

An inline script whose every `agent()` call passes a string-literal `agentType` of a holyagent specialist runs without a permission prompt, through the `PreToolUse` hook ([hooks.md](hooks.md)). A script with any other agent type, a computed one, an `agent()` without one, `workflow()`, a `scriptPath`, a `name` or a resume goes through the normal permission flow.

**Direct work and fallback.** A single new Assignment goes to its agent directly, even when workflows are available. Use a workflow when it coordinates several compatible launches or a writer followed by its independent reviewer. `plan` lists a **fallback** for hosts without that tool: launch the ready writers directly, then the `afterwards` reviewers once their prerequisites are terminal. Host permission checks still apply. Workflows can be unavailable through `CLAUDE_CODE_DISABLE_WORKFLOWS=1`, `disableWorkflows: true` or `enableWorkflows: false`.

**Route choice and adaptive rules.** The root takes the route `plan` recommends: a workflow (`action: workflow`) when the host offers one, for two or more ready Assignments that belong together (parallel writers, writers followed by their reviews, a fan-out over a discovered list, review and repair rounds), and direct launches otherwise (`subagent` or `continue`), as on Codex, which has no workflow tool, or where the availability switch is off. Three rules hold on either route. Each item moves through its stages on its own, and the root waits for every earlier agent only where a stage needs all of them, deduplicating and deciding over a whole set between rounds. A fan-out over a discovered list is sized to the list and to the writer budget and heavy-check lease from `assignment dispatch`: list items that share ownership join one Assignment, and only what the budget accepts is dispatched, so a writer held `OverBudget` and the review of its work wait for a later workflow or launch. Loops run until a condition holds, never for a fixed count: the review rounds of the incremental review, and discovery until a round finds nothing new.

The script check refuses a `while`, `do` or uncounted `for` loop (Pi's extension refuses such a script outright), so each round is its own workflow, or its own set of direct launches. The root reads the returned ids, then the report files `assignment reports` writes, before it creates the next round's Assignments.

**Warm specialists beside a workflow.** Ready work that continues a warm specialist is listed under `continues` and goes by `SendMessage` beside the workflow, taking the reuse as printed. When only such work is ready, `plan` recommends the continuation itself.

**Recording and closing.** The run ends with a notice carrying the returned value, and the tool result has the run id. For each entry:

```text
assignment record <id> --agent workflow:<run-id>/<id>
assignment reports <journal.jsonl>                              # writes each agent's report to a file keyed by its label; prints id, path, word count
assignment close <id> --outcome <o> --report-file <path> [--accept "<rationale>"]
```

The agent id must have exactly that form, naming its own Assignment. The root passes each report file to `assignment close` exactly as the specialist returned it and never retypes or summarizes it, since the CLI stores and checks that text. What the root does with an Assignment that `assignment reports` does not list is in its workflow text. Workflow agents (`workflow:` ids) are never continued; a gap in their report is a new draft with `followUpOf`.
