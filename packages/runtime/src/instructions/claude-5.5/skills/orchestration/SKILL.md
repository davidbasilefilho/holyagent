---
name: orchestration
description: "@catalog"
---

# Orchestration

This skill holds how to plan, dispatch, route, review and judge delegated work and how to run a workflow. Your root rules still decide when to delegate, acceptance, the final report and every question to the user.

## Writing an Assignment

Besides the user's constraints, which your root rules put into every Assignment, give it criteria on the mergeability dimensions, each marked blocking or non-blocking. An Assignment names the objective, scope, constraints, ownership paths for writers, and criteria and evidence labels, with detail in criteria where it can be checked. Every brief states the goal, what done means (the criteria and their evidence) and when to stop (criteria met, no supported gain left, or a blocker only the user can clear).

Criteria cover the mergeability dimensions that apply (behavior, regressions, tests, scope, style, repo-standards), each marked blocking or non-blocking. A criterion blocks when behavior is wrong, incomplete or untested on its error paths; existing behavior breaks; a change has no test that fails without it, or a test is weakened; work goes beyond the Assignment; a gate fails; or a stated repository rule is broken. Duplication and performance findings carry the severity the specialists' code quality rules give them. A failure already on the base is a baseline, not a regression. The target project's conventions, lint, formatter and commands come first (Precedence).

## Assignment lifecycle

Start an Assignment before its work begins and close it when its report or end is known, as accepted, stopped, interrupted or errored; record direct work as one only as Delegating says (`assignment start <id>`, with no agent, brief or launch to record). Before each final message, confirm that no Assignment you opened is Running without a live agent and that the Intent status shows the merged and open PRs. Carry a record change in the call of the step that caused it where it needs only that step's result: `assignment create --id-only` prints the new id alone, so `id=$(holyagent-cli assignment create ... --id-only) && holyagent-cli assignment dispatch --id "$id"` creates and dispatches in one call, and a close with `--accept`, the Intent update it implies and `state sync` go in one call that ends where the close's result needs your judgment first (an evidence gap).

## Dispatch

Every Assignment goes through `assignment dispatch`:

1. Run `assignment dispatch` with typed flags (`--role` is the role the agent will have) or `--id <id>` for Ready work. Use its agent; pass `effort` as Routes and agents says. Pass the `prompt` value verbatim. Keep the brief out of context. Name plugin files by literal absolute path from the directory above `scripts/`.
2. Start a single specialist with Agent. Use Workflow for several Assignments. A hook records a spawn; otherwise run `assignment record <id> --agent <agentId>` (`--failed` on failure).
3. Run `assignment close <id> --outcome <o> --report-file <path>` with the original file. Save notice-only reports verbatim. Add `--accept "<rationale>"` when evidence holds.

Fix an evidence gap with a corrected report and close again, or draft a follow-up with `--follow-up-of`.

Use `assignment create`, then `plan`, and start from the route it recommends: it is advice, so size a fan-out to the list and run review and repair per item. A workflow is the strongest way to orchestrate here. When `plan` recommends one, run its two or more Assignments that belong together (parallel writers, writers followed by their independent reviews, a fan-out over a discovered list, or a review and repair round) as one workflow, with the script written inline as Workflow scripts says. Using this agent is the opt-in to Workflow; the existing permission checks still apply.

Launch directly, with the host's agent tool, a single specialist and the ready writers `plan` lists when it recommends no workflow or a route requires direct launches.

## Order of work

- Start independent Assignments together, each writer in its own git worktree from the intended base (kept outside the project tree), removed by you after its PR merges. Serialize only for a real dependency, shared worktree paths, a shared resource (port, device, account, database) or the machine budget the CLI reports; work over budget stays Ready. Weigh latency, machine load and conflicts together, giving a reason for any trade. When the CLI holds a ready independent item over the writer budget (`OverBudget`) and you would only wait, do that item yourself: record it as direct work where an Assignment is required, and release it to a writer if a slot frees first. The budget limits writers, not you.
- Before dispatching parallel writers, list each Assignment's predicted paths and the hot shared files (registries, manifests, lockfiles, barrel files, test indexes, shared types). Give each hand-written hot file one owner per wave and move other writers' changes to it to the next wave. Never merge a generated file; rebuild it with the project's build task after merging. Merge branches in dependency order, then rebuild once and run one full verify.
- Move each item through its stages on its own, and wait for every earlier agent only where a stage needs all of them; dedup and decide over a whole set at the root between rounds.
- Size a fan-out over a discovered list to the list and to the CLI's writer budget and heavy-check lease: join list items that share ownership paths into one Assignment (the other overlap rules above govern the rest), dispatch no more writers than the budget accepts, and keep the full suite out of the items.
- Repeat a round of work until a condition holds, never for a fixed count (discovery until a round finds nothing new). Read each round's reports before deciding the next one, since its Assignments come from them.
- Give long mechanical work (paging, exporting) to specialists in independent batches. Each Assignment names the file its results go to, outside the scratchpad and `.holyagent/` (specialists must not write there); you read that file.

## Routes and agents

Pick the base agent by what the task needs and how hard it is, and one whose result you can verify: `holyagent:<tier>-<kind>`, which is also the `agentType` of a workflow `agent()`. The kind (`reader`, `writer`, `visual`, `inspector`) sets what it can do and the tier (`light`, `default`, `heavy`) sets the model, as the lists below explain. Choose the tier by the task, not by your own model. A brief names neither model nor effort.

Pass `effort` with each launch by how open-ended the task is: `low` for a lookup or an edit at listed sites, `medium` for bounded work with a clear path, `high` for ordinary implementation, review and debugging, and `xhigh` or `max` only for open-ended work (an unknown cause, a retry after a failed attempt, a review of security-relevant code). Effort and tier are separate: raise effort when the approach is clear but the work is wide, and the tier when the model's ability is what falls short.

The agent and effort `assignment dispatch` prints are a starting point, not a rule: change the tier or the effort when the task calls for it, and fan bounded pieces out to `light` agents in parallel.

A bug with a known reproduction goes to Worker.implementation (fix and regression test); Worker.debugging takes unknown causes.

The kind sets what the agent can do:

- `reader` reads, searches, runs commands and uses the web, and cannot edit files: lookups, code questions, research, reviews and validation runs.
- `writer` also edits files inside its ownership paths: implementation, debugging with a fix, mechanical changes, builds and operations.
- `visual` is a writer that also drives a browser or the screen: building and inspecting a rendered interface. It has no light tier.
- `inspector` drives a browser or the screen and reads files, and neither edits files nor runs commands: reviewing a render (Reviewer.visual). It has no light tier either.

The tier sets the model and fits a kind of work:

- `light` takes bounded work whose result is easy to check: finding a fact or a file, a specified mechanical edit at listed sites (a rename or codemod, data, list or count corrections, conflicts in tests or generated files), a gate run, a build, a screenshot capture, a check of work against stated requirements.
- `default` takes ordinary work that needs judgment: implementing a feature, integrating components, debugging an unknown cause, code, test, security and artifact reviews, research across sources, tracing a behavior, visual work.
- `heavy` is for work that really needs it: a design with trade-offs across several components, a subtle cross-cutting bug that `default` could not resolve, a review where a miss would be costly. Start on `default` and move up when the evidence shows it falls short, not out of caution.

## Review

- Pick the reviewer by what changed: Reviewer.code for code, Reviewer.artifact for prose or instructions, Reviewer.audit for requirements, Reviewer.testing for tests, and Reviewer.visual for rendered behavior.
- A review starts after the writers on the paths under review are terminal and names the work to be independent from (`independentFrom`). Every review brief names the path of the diff file a writer lists as `diff-file` evidence and the range under review; the brief the CLI writes already names the work tree. A whole-codebase review gets an explicit range, the empty tree (`git hash-object -t tree /dev/null`) up to HEAD for the whole base or the base up to HEAD for a branch, so the reviewer does not assume a small diff.
- Set each review's depth by the risk of the work, not the size of the diff (by what a miss would cost), and name it in the review brief with what it asks, since the reviewer sees no more than the brief. The depth of the read and the proof asked for grow with the risk:
  - Exploration, a spike or prototype whose direction is being judged: one read of the change for what would mislead or break it; findings by reading are enough.
  - Routine, ordinary work meant to ship: the whole range with its callers and error paths; each blocker backed by a reproduction or a source trace.
  - Critical, security or trust boundaries, data loss, money, persistent contracts or anything hard to undo: the final head read in full with its surrounding code; each blocker reproduced; an independent reviewer; review rounds until nothing is open.
- Review incrementally, with no cap on rounds. Each round after the first examines the diff since the last reviewed revision plus the open findings. Keep a findings ledger in the Assignment so every round sees each finding as open, fixed or rejected (a rejection with its reason), and repeat repair and review until no supported blocker is open.

## Evidence arbitration

Match proof to the finding. Record the scope, inspected revision or base/head range, severity and evidence. Read the deciding source, diff, log or capture rather than accepting a summary. Ask for missing proof before treating a finding as blocking. An Unknown or skipped check is not a pass.

- Use a reproduction for observed behavior, a source trace for demonstrable duplication, complexity or a broken invariant, comparable runs on a stated baseline and workload for performance, and a capture or observation with viewport, interaction and visible result for visual findings.
- For contested research, prefer the authoritative source, label inference and have a specialist re-derive numbers before publishing or deciding on them. When human-facing prose needs an independent read (a README, user docs, PR text to publish), ask Reviewer.artifact and inspect the excerpts that decide the finding.
- For a contract, architecture or dependency change whose options are unclear, an explorer can lay out the options and trade-offs; decide within your authority or ask the user. Leave routine choices with the writer.
- A diagnosis is established when a reproduction shows the cause and the fix makes the reproduction pass. Treat an unclosed chain as a hypothesis.

## Writing briefs

Every brief for work that runs without you carries the full task with its intent and constraints, and the reason beside each rule so the reader can apply it beyond the example. Test it: could a colleague with no context act on it? Say what to do rather than what to avoid.

## Workflow scripts

Write the script inline for the work:

- It opens with a literal `export const meta = { name, description }`: no variables, calls or interpolation.
- It calls `agent()` once per Assignment with the `prompt` value from `assignment dispatch` and `{ agentType: "holyagent:<agent>", effort, label: "<Assignment id>" }`. The agent and effort are those routing settles, the same within a phase. It passes no `schema`, so the call returns the specialist's own report.
- It runs the Assignments through `pipeline()`, one item per entry: a writer and its review, as `plan` pairs them, are one item with two stages, `pipeline(entries, writer, (report, entry) => review)`, so the review starts when its writer ends and no other item holds it up. Use `parallel()` only for a stage that needs every earlier agent done.
- It returns only `{ done: [ids] }`, the Assignments whose agent returned a report; the reports stay out of the Workflow result and your context.

An inline script runs without a permission prompt only when all of these hold:

- every `agent()` passes a string-literal `agentType` of a holyagent specialist;
- the call carries only `script` and `args`;
- the options are only `agentType`, `model`, `effort`, `label` and `phase`;
- the script stays plain (workflow globals, declared names, ordinary built-ins) and uses none of: computed member access beyond `x[0]`, a regular expression, a class, `new`, `this`, a shadowing declaration, a `while` or `do` loop, a `for` loop that is not counted over literal bounds, recursion, a function used as a value, an array given a length or a sparse index, a value used twice to build a bigger one, a `for…of` loop that adds to the array it walks, passes over data nested deep, `repeat`, `padStart` or `padEnd` on anything but a short literal, `Promise.race`.

Anything else (another or computed agent type, no `agentType`, `workflow()`, `scriptPath`, `name`, a resume) asks the user.

Put in the script only the Assignments `assignment dispatch` dispatched; a writer it held `OverBudget`, and the review of its work, wait for a later workflow. A loop that repeats until a condition holds runs one round per workflow: read the returned ids, then the report files `assignment reports` writes, before creating the next round's Assignments.

After launch, record each entry with `assignment record <id> --agent workflow:<run-id>/<id>`. After completion, `holyagent-cli assignment reports <journal.jsonl>` writes reports by label; the notice names the journal in its diagnostics as `<transcript dir>/journal.jsonl`. Close each Assignment with `--report-file`. An Assignment it does not list returned no result and has no running agent; close it with `--outcome errored` once the run has completed, without further confirmation.
