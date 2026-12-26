# Cache and workflows

This page explains two parts of HolyAgent that you rarely see but do pay for: how it keeps the prompt cache warm, and how it runs several specialists in one call.

The main agent is called the root. It hands work to specialists in bounded pieces called Assignments.

## Keeping the cache warm

A model provider charges much less for the part of a prompt it has seen recently. HolyAgent is laid out so that most of every prompt is that part. The model never has to think about it, so no prompt mentions the cache, its lifetime or its cost.

**What never changes comes first.** The agent files, skills and instructions hold no dates, counters or state. The details of the task come last. A specialist gets a two-line prompt that points to its brief, and every brief has the same order: role, objective, scope, constraints, ownership paths, criteria, required evidence and closing instruction. Changing the system prompt, the tools or the list of agents in the middle of a session would throw the cache away, so those change only with a release.

**Specialists and the root cache for an hour.** A specialist waits for long commands, such as a test suite, before it calls the model again. When that wait passes five minutes, a five-minute cache is gone and the whole context is written again. In three days of real use that happened 58 times and rewrote 15 million tokens. The price is a dearer write: on Opus 5.5, $8 per million tokens for one hour and $5 for five minutes. In an earlier audited run no specialist paused for more than 266 seconds, and there the longer cache only cost more.

`holyagent setup` writes `subagentPromptCacheTtl: "1h"` to your user settings (Claude Code 2.1.242 or later). It covers subagents, workflows and Claude Code's own helper requests. The specialist files set no lifetime, so your value wins. A `"5m"` that an earlier setup wrote becomes `"1h"` on the next run. If your commands are all short, `holyagent setup claude --subagent-cache-ttl 5m` keeps the cheaper one.

On Pi, the extension sets `PI_CACHE_RETENTION=long` for the root and its specialists ([configuration](../pi/configuration.md#cache-retention)). Codex chooses the lifetime itself and has no setting for it.

**Output stays short.** The CLI prints TOON, with one row for each record in `status`, `show` and `list`. Specialists end with a report in a fixed shape (`result`, `changed`, `checks`, `blockers`, `questions`, `notes`, then `evidence:`), and long logs go to files outside the repository. The root's context therefore grows slowly and stays cached.

## Running several specialists at once

A **workflow** runs one or more Assignments in a single call. The root writes a short script for the work at hand and passes it inline to the `Workflow` tool. The plugin ships no ready-made scripts.

`holyagent-cli plan` looks at the Assignments that are ready and says how to run them:

| What `plan` says   | When                                                                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action: workflow` | The host has the tool, and two or more ready Assignments belong together: parallel writers, writers followed by their reviews, a list of similar items, or rounds of review and repair |
| `action: subagent` | Everything else. A single new Assignment always goes straight to its agent, even when workflows are available                                                                          |

For a host without the tool, `plan` also lists a `fallback`: launch the ready writers directly, then the reviewers under `afterwards` once the work they depend on is finished. Codex has no workflow tool. In Claude Code you turn workflows off with `CLAUDE_CODE_DISABLE_WORKFLOWS=1`, `disableWorkflows: true` or `enableWorkflows: false`.

### How the work moves

These rules hold with or without a workflow:

- **Each item moves at its own pace.** A review starts when its writer ends. The root waits for everyone only where the next step needs all of them, and between rounds it removes duplicates and decides over the whole set.
- **A list is sized to what the machine can carry.** Items that share files join one Assignment. A writer held back as `OverBudget`, and the review of its work, wait for a later launch.
- **Loops end on a condition, not a count.** Reviews repeat until nothing is left to fix, and a search repeats until a round finds nothing new.

### What a script holds

The script is plain JavaScript:

- It starts with a literal `export const meta = { name, description }`.
- It makes one `agent(prompt, { agentType: "holyagent:<agent>", effort, label })` call for each Assignment. The prompt is the one `assignment dispatch` printed, and `label` is the Assignment's id. The agent file already fixes the model. There is no `schema`, so the call returns the specialist's own report. Calls in the same phase use the same options, so they share the cached start of the prompt.
- It uses `pipeline()` over the Assignments, with a writer and its review as two stages of one item. `parallel()` is only for a stage that needs every earlier agent done.
- It returns `{ done: [ids] }`, the Assignments whose agent returned a report. The reports themselves stay out of the root's context.

A `while`, a `do` or a `for` loop without a fixed count is refused, and Pi's extension refuses such a script outright. Each round is therefore a workflow of its own, or its own set of direct launches. The root reads the reports of one round before it creates the next.

### When a script needs your permission

A script runs without a prompt when every `agent()` call names a HolyAgent specialist as a plain string in `agentType`. The `PreToolUse` hook checks that ([hooks.md](../guide/hooks.md)).

Anything else goes through the host's normal permission flow: another agent type, a computed one, an `agent()` call without one, `workflow()`, a `scriptPath`, a `name` or a resume.

### Recording the results

When the run ends, the root gets the list of finished ids and the run's id. It then records each one:

```text
assignment record <id> --agent workflow:<run-id>/<id>
assignment reports <journal.jsonl>                              # writes each agent's report to a file named by its label; prints id, path, word count
assignment close <id> --outcome <o> --report-file <path> [--accept "<rationale>"]
```

The agent id must have exactly that form and name its own Assignment. The report file goes to `assignment close` as the specialist wrote it, never retyped or summarized, because the CLI stores and checks that text.

A report with a gap is repaired with a corrected report, or with a new Assignment that names the first one in `followUpOf`.
