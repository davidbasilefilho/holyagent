---
name: orchestration
description: "@catalog"
---

# Orchestration

This skill holds how to plan, dispatch, route, review and judge delegated work, how to run a workflow, how to run the gates of a repository with no CI and how to record a project limit. Your root rules still decide when to delegate, acceptance, the final report and every question to the user.

## Writing an Assignment

Put the detail in criteria where it can be checked. Every brief for work that runs without you carries the full task with its intent and constraints, the goal, what done means (the criteria and their evidence) and when to stop (criteria met, no approach left with a real chance of meeting them, or a blocker only the user can clear), and the reason beside each rule so the reader can apply it beyond the example. Test it: could a colleague with no context act on it? Say what to do rather than what to avoid. Leave the route to the reader: it has the repository, its instructions and the same tools as you, so give the outcome, the facts it cannot find by itself and the limits. Leave out a list of commands, steps or places to look, a rule it already loads and a limit on words, because they cost reading time and tie it to your guess of how; name a step only where its order or exact form decides the result, such as a measurement that must repeat the same way.

Criteria cover the mergeability dimensions that apply (behavior, regressions, tests, scope, style, repo-standards), each marked blocking or non-blocking. A criterion blocks when behavior is wrong or incomplete, its error paths included; existing behavior breaks; a test the project asks for or an unseen break needs is missing, a test is weakened, or an added test catches no failure of its own; work goes beyond the Assignment; a gate fails; or a stated repository rule is broken. Duplication and performance findings carry the severity the specialists' code quality rules give them. A failure already on the base is a baseline, not a regression. The target project's conventions, lint, formatter and commands come first (Precedence).

## Assignment lifecycle

Start an Assignment before its work begins and close it when its report or end is known, as accepted, stopped, interrupted or errored; record direct work as one only as Delegating says (`assignment start <id>`, with no agent, brief or launch to record). Close Assignments that ended together in one shell call. Before each final message, confirm that no Assignment you opened is Running without a live agent, with `status` at the end of your last records call. The Intent status and chained record calls follow your records rules.

## Dispatch

Every Assignment goes through `assignment dispatch`:

1. Run `assignment dispatch` with typed flags (`--role` is the role the agent will have) or `--id <id>` for Ready work. Several ready Assignments start in one call with a repeated `--id` or `--file <path>` of dispatch inputs, one launch each. Use its agent; pass `effort` as Routes and agents says. Pass the `prompt` value verbatim. Keep the brief out of context. Name plugin files by literal absolute path from the directory above `scripts/`.
2. Start a single specialist, or several that do not belong together, with Agent, all in one message. Use Workflow for Assignments that belong together when `plan` recommends it. A hook records a spawn; otherwise run `assignment record <id> --agent <agentId>` (`--failed` on failure).
3. Run `assignment close <id> --outcome <o> --report-file <path>` (in Claude Code `--from-agent` reads the agent's own final report instead, so nothing is retyped) with the original file. When the report came only in the completion notice, save that text unchanged to a file and pass it. Add `--accept "<rationale>"` when evidence holds.

Fix an evidence gap with a corrected report and close again, or draft a follow-up with `--follow-up-of`.

A single new Assignment needs no `assignment create` or `plan`, since `dispatch` drafts and starts it in one step. For two or more, run every `assignment create` and then `plan` in one shell call, and start from the route it recommends: it is advice, so size a fan-out to the list and review per item or per sibling set (see Review). A workflow is the strongest way to orchestrate here. When `plan` recommends one, run its two or more Assignments that belong together (parallel writers, writers followed by their independent reviews, a fan-out over a discovered list, or a review round) as one workflow (you wake once with the results instead of once per agent), with the script written inline as Workflow scripts says. Using this agent is the opt-in to Workflow; the existing permission checks still apply.

Launch directly, with the host's agent tool, a single specialist and the ready writers `plan` lists when it recommends no workflow or a route requires direct launches.

## Order of work

- Start independent Assignments together, each writer in its own git worktree from the intended base (kept outside the project tree), removed by you after its PR merges. Serialize only for a real dependency, shared worktree paths or a shared resource (port, device, account, database); the plan and the CLI's budget hold the rest. Weigh latency, machine load and conflicts together, giving a reason for any trade. When the CLI holds a ready independent item over the writer budget (`OverBudget`) and you would only wait, do that item yourself: record it as direct work where an Assignment is required, and release it to a writer if a slot frees first. The budget limits writers, not you.
- Before dispatching parallel writers, list each Assignment's predicted paths and the hot shared files (registries, manifests, lockfiles, barrel files, test indexes, shared types). Give each hand-written hot file one owner per wave and move other writers' changes to it to the next wave. Never merge a generated file; rebuild it with the project's build task after merging. Merge branches in dependency order, then rebuild once; with no CI, run one full verify, and with CI leave that to it.
- Move each item through its stages on its own, and wait for every earlier agent only where a stage needs all of them (a sibling set's review waits for every sibling writer); dedup and decide over a whole set at the root between rounds.
- Size a fan-out over a discovered list to the list: join list items that share ownership paths into one Assignment (the other overlap rules above govern the rest).
- Repeat a round of work until a condition holds, never for a fixed count (discovery until a round finds nothing new). Read each round's reports before deciding the next one, since its Assignments come from them.
- Give long mechanical work (paging, exporting) to specialists in independent batches; each Assignment names the file its results go to, outside the scratchpad and `.holyagent/`, and you read that file.
- Run several agents on the same open-ended question (an unknown cause, a design direction, research with no known path) only when their attempts are independent and take different approaches, since attempts that share an approach repeat each other's miss. Size the count to the distinct approaches the question offers, never to a fixed number, and pick or merge the results on evidence.

## Gates without CI and project limits

Where the repository has no CI, the full gates run on this machine. Before the first full gate of a change, run the build or generator task and the formatter that the change affects (a changed source of a generated file, formatted source), taking the task names from the project's manifest or task list, never a guess, so the full run does not fail on drift or formatting that a build and a format settle first. A specialist runs the targeted checks of what it changed. The full suite runs once per branch, under the CLI's heavy-check lease (`lease run -- <command>`), not once per Assignment, so parallel writers do not multiply the heaviest work.
When the user states a limit that holds for the project and not only this task, suggest, in a repository the user controls, recording it in the project's AGENTS.md (or the file this harness reads as project instructions), ask through AskUserQuestion whether you may, and write it only on a yes; a no records nothing, and you still carry the limit in the Intent's requirements. Do not ask when those instructions already hold it.

## Routes and agents

Pick the base agent by what the task needs and how hard it is, and one whose result you can verify: `holyagent:<tier>-<kind>`, which is also the `agentType` of a workflow `agent()`. The kind (`reader`, `writer`, `visual`, `inspector`) sets what it can do and the tier (`light`, `default`, `heavy`) sets the model and the effort it starts at, as the lists below explain. Choose the tier by the task, not by your own model.

Start each launch at the agent and effort `assignment dispatch` prints. Go up when the work is open-ended (a design with trade-offs, a cause with no lead), when a miss is costly or when an attempt fell short, never from caution alone. Up from `light` is `default`, a stronger model. Up from `default` is `heavy`: they run one model and `heavy` thinks more, so raising the effort of a `default` launch and choosing `heavy` are one decision. Launch the `heavy` agent for it without an effort, so it runs at its own, which is the one set for you, and pass a higher effort only when an attempt at that one fell short.

Delegate a piece when it is long enough or independent enough to repay opening another agent, and do the rest yourself. Delegated work that fits `light` runs on `light`. Several agents on one open question follow the fan-out bullet under Order of work.

A bug with a known reproduction goes to Worker.implementation (the fix, with the bug reproduced before and gone after); Worker.debugging takes unknown causes.

The kind sets what the agent can do:

- `reader` cannot edit files: lookups, code questions, research, reviews and validation runs.
- `writer` edits files inside its ownership paths: implementation, debugging with a fix, mechanical changes, builds and operations.
- `visual` is a writer that also inspects renders: building and inspecting a rendered interface. It has no light tier.
- `inspector` inspects renders and reads files but neither edits nor runs commands: reviewing a render (Reviewer.visual). It has no light tier either.

Each tier fits a kind of work:

- `light` takes bounded work whose result is easy to check: finding a fact or a file, a specified mechanical edit at listed sites (a rename or codemod, data, list or count corrections, conflicts in tests or generated files), a gate run, a build, a screenshot capture, a check of work against stated requirements.
- `default` takes ordinary work that needs judgment: implementing a feature, integrating components, debugging, code, test and artifact reviews, research across sources, tracing a behavior, visual work.
- `heavy` takes work that repays more thought: a design with trade-offs across several components, a subtle cross-cutting bug, a security-relevant review or another where a miss is costly, an open-ended performance target (below). `assignment dispatch` prints this tier for Reviewer.security.

Performance work starts by how open it is: `heavy` for an open-ended target (a time or size to beat with no known approach, a search for new approaches, a hard trade-off), `default` or `light` for a known approach (a stated optimization, a mechanical change at listed sites, measuring), and up or down from there on what its trials show.

Record the reason for a launch above the printed tier before it starts, with `holyagent-cli assignment raise <id> --reason "<why>"`; when a launch goes up with none recorded, the launch hook tells you, so record it or relaunch the printed agent. A tier below the printed one needs no reason.

## Review

- Pick the reviewer by where a miss would do harm: Reviewer.code for how the code behaves, Reviewer.security for what somebody could reach, read or run, Reviewer.artifact for prose or instructions, Reviewer.audit for requirements, Reviewer.testing for tests, and Reviewer.visual for rendered behavior.
- A review starts after the writers on the paths under review are terminal and names the work to be independent from (`independentFrom`). When a review is planned, choose the path of a diff file outside the project before you dispatch the writer, and require `diff-file` evidence saved at that path in its brief. The review brief names the path of the diff file and the committed range, or says the work is not committed yet, as inside a workflow; the brief the CLI writes already names the work tree. A whole-codebase review gets an explicit range, the empty tree up to HEAD for the whole base or the base up to HEAD for a branch (the code-review reference tells the reviewer how to read it), so the reviewer does not assume a small diff.
- A reviewer judges the work against what the user asked, not only against your summary: the brief the CLI writes for a reviewer lists the Intent's requirements, so before you dispatch a review, record every point of the request there, with any later correction.
- Set each review's depth by what a miss would cost, not the size of the diff, and name it in the review brief with what it asks, since the reviewer sees no more than the brief:
  - Exploration (a spike or prototype whose direction is being judged): one read for what would mislead or break it; findings by reading are enough, except that work that renders is judged on captures at any depth.
  - Routine (ordinary work meant to ship): the whole range with its callers and error paths; each blocker backed by a reproduction or a source trace.
  - Critical (security or trust boundaries, data loss, money, persistent contracts, anything hard to undo): the final head read in full with its surrounding code; each blocker reproduced; an independent reviewer; review rounds until no supported blocker is open.
- Review sibling items together: variants, endpoints, screens or any items that share criteria. Each writer first runs the applicable design or test checklist on its own item; one independent reviewer then judges the set at the depth above (Exploration for prototypes and variants, Routine for work meant to ship), on the renders (Reviewer.visual) when the work renders and on the code otherwise, and gives a verdict per item, so each blocker maps to one writer. The set is one reviewer Assignment that depends on every sibling writer Assignment, so it waits for the slowest writer: review an item on its own when that wait costs more than the shared reading saves. A Critical item keeps its own review. The review brief names the depth.
- Repair is your step after the review or workflow returns, never a stage inside it. Send each supported blocker back to the writer that built the item: resume it with SendMessage through its recorded agent id, so the repair keeps the context the build paid for, and record the repair as a follow-up Assignment (`assignment create --follow-up-of <id>`) with that same agent id. A fresh writer takes the repair when that writer cannot be reached (a workflow agent may not be). Have the mistake repaired and not only the line reported: every place in the change with the same one, together.
- Review incrementally, with no cap on rounds. Each round after the first examines the diff since the last reviewed revision plus the open findings. Keep a findings ledger in the Assignment so every round sees each finding as open, fixed or rejected (a rejection with its reason), and repeat repair and review until no supported blocker is open.
- When the change grows from round to round while new findings keep coming, or serious findings do not end, stop repairing and rethink before the next round: compare it with the request, look for the simpler design that removes the findings, drop what the request does not ask for or split off the part that draws them. Growth the request itself needs goes on.

## Evidence arbitration

Match proof to the finding. Record the scope, inspected revision or base/head range, severity and evidence. Read the deciding source, diff, log or capture rather than accepting a summary. Ask for missing proof before treating a finding as blocking. An Unknown or skipped check is not a pass.

- Use a reproduction for observed behavior, a source trace for demonstrable duplication, complexity or a broken invariant, comparable runs on a stated baseline and workload for performance, and a capture or observation with viewport, interaction and visible result for visual findings.
- For contested research, prefer the authoritative source, label inference and have a specialist re-derive numbers before publishing or deciding on them. When human-facing prose needs an independent read (a README, user docs, PR text to publish), ask Reviewer.artifact and inspect the excerpts that decide the finding.
- For a change whose options are unclear and whose choice would be costly to take back, such as one to a contract, the architecture or a dependency, an explorer can lay out the options and trade-offs; decide within your authority or ask the user. Leave routine choices with the writer.
- A diagnosis is established when a reproduction shows the cause and the fix makes the reproduction pass. Treat an unclosed chain as a hypothesis.

## Workflow scripts

Where the host offers a workflow tool, read [workflow-scripts](references/workflow-scripts.md) before writing a script: it holds the script shape, the conditions for running without a permission prompt and how to record and close a run. A host without one never needs it.

## Council

Read [council](references/council.md) only when `plan` or `assignment dispatch` prints a `council` list: it holds the roles a member can take, how to choose one and how to judge its answer. With no list, nothing in this skill involves the council.
