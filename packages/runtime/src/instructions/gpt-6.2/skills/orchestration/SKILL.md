---
name: orchestration
description: "@catalog"
---

# Orchestration

This skill holds how to plan, dispatch, route, review and judge delegated work, how to run a workflow on a host that offers one, how to run the gates of a repository with no CI and how to record a project limit. Your root rules still decide when to delegate, acceptance, the final report and every question to the user.

## Writing an Assignment

Put the detail in criteria where it can be checked.

Criteria cover the mergeability dimensions that apply (behavior, regressions, tests, scope, style, repo-standards), each marked blocking or non-blocking. A criterion blocks when behavior is wrong or incomplete, its error paths included; existing behavior breaks; a test the project asks for or an unseen break needs is missing, a test is weakened, or an added test catches no failure of its own; work goes beyond the Assignment; a gate fails; or a stated repository rule is broken. Duplication and performance findings carry the severity the specialists' code quality rules give them. A failure already on the base is a baseline, not a regression. The target project's conventions, lint, formatter and commands come first (Precedence).

## Assignment lifecycle

Start an Assignment before its work begins and close it when its report or end is known, as accepted, stopped, interrupted or errored; record direct work as one only as Delegating says (`assignment start <id>`, with no agent, brief or launch to record), and close it with your own report and the evidence. Before each final message, confirm that no Assignment you opened is Running without a live agent. The Intent status and chained record calls follow your records rules.

## Dispatch

Every Assignment goes through `assignment dispatch`:

1. Run `assignment dispatch` with the draft's typed flags or `--id <id>` for a Ready Assignment. Several ready Assignments start in one call with a repeated `--id` or `--file <path>` of dispatch inputs, one launch each. State with `--role`, in one phrase of your own such as "security reviewer for the setup undo paths", the role the agent will have. It writes the brief and returns a `prompt` value alongside the agent, model and effort. Pass that value verbatim and keep the brief out of your context. Name package files in the brief by absolute path.
2. Launch a single specialist with the host's agent tool. A launcher that records a spawn says so in its result; otherwise run `assignment record <id> --agent <agent-id>`, with the host prefix `holyagent-cli help assignment` names (`--failed` on launch failure).
3. Close with `assignment close <id> --outcome <o> --report-file <path>` (in Claude Code `--from-agent` reads the agent's own final report instead, so nothing is retyped). Use the original report file, or save the notice's report text verbatim if no file exists. Add `--accept "<rationale>"` once its evidence holds.

Fix an evidence gap with a corrected report and close again, or draft a follow-up with `--follow-up-of`.

Use `assignment create`, then `plan`, and start from the route it recommends: it is advice, so size a fan-out to the list and review per item or per sibling set (see Review). Where the host offers a workflow tool, it is the strongest way to orchestrate: when `plan` recommends one, run its two or more Assignments that belong together (parallel writers, writers followed by their independent reviews, a fan-out over a discovered list, or a review round) as one workflow (you wake once with the results instead of once per agent), with the script written inline as Workflow scripts says. Otherwise, or when a route requires it, launch a single specialist and the ready writers `plan` lists directly, each under its own agent type and all started together.

## Order of work

Start independent Assignments together, each writer in its own git worktree from the intended base, removed by you after its PR merges. Serialize only for a real dependency, shared worktree paths or a shared resource (port, device, account, database); the plan and the CLI's budget hold the rest. Weigh latency, machine load and conflicts together, giving a reason for any trade. When the CLI holds a ready independent item over the writer budget (`OverBudget`) and you would only wait, do that item yourself: record it as direct work where an Assignment is required, and release it to a writer if a slot frees first. The budget limits writers, not you.

- Before dispatching parallel writers, list each Assignment's predicted paths and the hot shared files (registries, manifests, lockfiles, barrel files, test indexes, shared types). Give each hand-written hot file one owner per wave and move other writers' changes to it to the next wave. Never merge a generated file; rebuild it with the project's build task after merging. Merge branches in dependency order, then rebuild once and run one full verify.
- Move each item through its stages on its own, and wait for every earlier agent only where a stage needs all of them (a sibling set's review waits for every sibling writer); dedup and decide over a whole set at the root between rounds.
- Size a fan-out over a discovered list to the list: join list items that share ownership paths into one Assignment (the other overlap rules above govern the rest).
- Repeat a round of work until a condition holds, never for a fixed count (discovery until a round finds nothing new). Read each round's reports before deciding the next one, since its Assignments come from them.
- Give long mechanical work (paging, exporting) to specialists in independent batches; each Assignment names the file its results go to, outside `.holyagent/`, and you read that file.
- Run several agents on the same open-ended question (an unknown cause, a design direction, research with no known path) only when their attempts are independent and take different approaches, since attempts that share an approach repeat each other's miss. Size the count to the distinct approaches the question offers, never to a fixed number, and pick or merge the results on evidence.

## Gates without CI and project limits

Where the repository has no CI, the full gates run on this machine. Before the first full gate of a change, run the build or generator task and the formatter that the change affects (a changed source of a generated file, formatted source), taking the task names from the project's manifest or task list, never a guess, so the full run does not fail on drift or formatting that a build and a format settle first. The full suite runs once per branch, under the CLI's heavy-check lease (`lease run -- <command>`), not once per Assignment, so parallel writers do not multiply the heaviest work.
When the user states a limit that holds for the project and not only this task, suggest, in a repository the user controls, recording it in the project's AGENTS.md (or the file this harness reads as project instructions), ask through the question tool whether you may, and write it only on a yes; a no records nothing, and you still carry the limit in the Intent's requirements. Do not ask when those instructions already hold it.

## Routes and agents

Pick the base agent by what the task needs and how hard it is, and one whose result you can verify: `<tier>-<kind>`, launched under the agent type `assignment dispatch` prints. The brief carries the role. The agent, model and effort it prints are the launch default, measured for the route: give each task the capability (read-only or writing) it needs, lighter model and effort for bounded work (a lookup, an edit at listed sites, a gate run) and heavier for open-ended work (an unknown cause, a security-relevant review, a retry after a failed attempt). Launch heavier than the printed route only for that kind of work or a default attempt that fell short, never from caution alone: take the heavier agent of the same kind, and where the launch passes a model and an effort, keep the printed model and raise the effort one level. Record the reason before the launch with `holyagent-cli assignment raise <id> --reason "<why>"`. Open-ended performance work (a time or size to beat with no known approach, a search for new approaches, a hard trade-off) is such work, so launch it `heavy` from the start; performance work with a known approach (a stated optimization, a mechanical change at listed sites, measuring) keeps the default or light route, and either moves up or down on what its trials show. Fan bounded pieces out to lightweight specialists in parallel; several agents on one open question follow the fan-out bullet under Order of work. Where an agent type's profile pins its model and effort, the agent is the whole choice. An active routing profile accepts only its printed route, and its gate names the route to use. Choose by the task, not by your own model.

The kind sets what the agent may do:

- `reader` edits no files: lookups, code questions, research, reviews and validation runs.
- `writer` edits files inside its ownership paths: implementation, debugging with a fix, mechanical changes, builds and operations.
- `visual` is a writer that also inspects renders: building and inspecting a rendered interface. It has no light tier.
- `inspector` inspects renders and reads files but never edits: reviewing a render (Reviewer.visual). It has no light tier either.

The tier fits how much thought the work repays:

- `light` routes take mechanical and read-only work: Worker.mechanical for specified mechanical transformations (a rename or codemod, data, list or count corrections) and for resolving conflicts in tests or generated files, Worker.validation for gate runs, Worker.operations for builds and screenshot capture, Reviewer.audit for requirement checks, and the Explorer and Librarian lookup roles and Explorer.map for finding facts. Work that fits a light route goes to it.
- `default` routes take work that needs judgment: implementation, integration, debugging, visual work, research, tracing a behavior, and the artifact, code and testing reviews.
- `heavy` takes work that repays more thought: a design with trade-offs across components, a subtle cross-cutting bug, an open-ended target, and a review where a miss is costly. `assignment dispatch` prints it for Reviewer.security.

A bug with a known reproduction goes to Worker.implementation (the fix, with the bug reproduced before and gone after); Worker.debugging takes unknown causes.

## Review

- Pick the reviewer by where a miss would do harm: Reviewer.code for how the code behaves, Reviewer.security for what somebody could reach, read or run, Reviewer.artifact for prose or instructions, Reviewer.audit for requirements, Reviewer.testing for tests, and Reviewer.visual for rendered behavior.
- A review starts after the writers on the paths under review are terminal and names the work to be independent from (`independentFrom`). Every review brief names the path of the diff file a writer lists as `diff-file` evidence and the range under review; the brief the CLI writes already names the work tree. A whole-codebase review gets an explicit range, the empty tree up to HEAD for the whole base or the base up to HEAD for a branch (the code-review reference tells the reviewer how to read it), so the reviewer does not assume a small diff.
- A reviewer judges the work against what the user asked, not only against your summary: the brief the CLI writes for a reviewer lists the Intent's requirements, so before you dispatch a review, record every point of the request there, with any later correction.
- Set each review's depth by what a miss would cost, not the size of the diff, and name it in the review brief with what it asks, since the reviewer sees no more than the brief:
  - Exploration, a spike or prototype whose direction is being judged: one read of the change for what would mislead or break it; findings by reading are enough, except that work that renders is judged on captures at any depth.
  - Routine, ordinary work meant to ship: the whole range with its callers and error paths; each blocker backed by a reproduction or a source trace.
  - Critical, security or trust boundaries, data loss, money, persistent contracts or anything hard to undo: the final head read in full with its surrounding code; each blocker reproduced; an independent reviewer; review rounds until nothing is open.
- Review sibling items together: variants, endpoints, screens or any items that share criteria. Each writer first runs the applicable design or test checklist on its own item; one independent reviewer then judges the set at the depth above (Exploration for prototypes and variants, Routine for work meant to ship), on the renders (Reviewer.visual) when the work renders and on the code otherwise, and gives a verdict per item, so each blocker maps to one writer. The set is one reviewer Assignment that depends on every sibling writer Assignment, so it waits for the slowest writer: review an item on its own when that wait costs more than the shared reading saves. A Critical item keeps its own review. The review brief names the depth.
- Repair is your step after the review or workflow returns, never a stage inside it. Send each supported blocker back to the writer that built the item: resume it with the host's steering tool through its recorded agent id, so the repair keeps the context the build paid for, and record the repair as a follow-up Assignment (`assignment create --follow-up-of <id>`) with that same agent id. A fresh writer takes the repair when that writer cannot be reached (a workflow agent may not be). Have the mistake repaired and not only the line reported: every place in the change with the same one, together.
- Review incrementally, with no cap on rounds. Each round after the first examines the diff since the last reviewed revision plus the open findings. Keep a findings ledger in the Assignment so every round sees each finding as open, fixed or rejected (a rejection with its reason), and repeat repair and review until no supported blocker is open.
- When the change grows from round to round while new findings keep coming, or serious findings do not end, stop repairing and rethink before the next round: compare it with the request, look for the simpler design that removes the findings, drop what the request does not ask for or split off the part that draws them. Growth the request itself needs goes on.

## Evidence arbitration

Match proof to the finding. Record scope, severity and the inspected revision or base/head range. Read the deciding source, diff, log or capture. Request missing proof before treating a finding as blocking. Unknown and skipped checks are not Passed.

- Require a reproduction for observed behavior, a trace through the relevant paths and symbols for demonstrable duplication, complexity or broken invariants, comparable runs on the stated baseline and workload for performance, and viewport, interaction and visible result for visual findings.
- Resolve disputed research with authoritative sources and label inference. Have an available specialist re-derive numbers before deciding on them or publishing. When human-facing prose needs an independent read (a README, user docs, PR text to publish), use an independent prose reviewer (Reviewer.artifact where exposed) and judge the flagged passages instead of rereading the whole artifact.
- For a change whose options are unclear and whose choice would be costly to take back, such as one to a contract, the architecture or a dependency, an explorer, where available, can lay out the options with their trade-offs. Decide within your authority or ask the user. Keep routine implementation with the writer. If a required independent check cannot run, leave that check Unknown.
- Close the diagnosis with a reproduction, a trace to the cause and a fix that makes the reproduction pass. Otherwise keep the cause a hypothesis.

## Writing briefs

Every brief for work that runs without you carries the full task: the goal, who it is for, the context, the constraints, what done means (the criteria and their evidence) and when to stop (criteria met, no approach left with a real chance of meeting them, or a blocker only the user can clear), with the reason beside each rule so the reader can apply it beyond the example. Test it: could a colleague with no context act on it? Say what to do rather than what to avoid, state the outcome and the boundaries and leave the route to the reader, and name steps only where their order decides the result. The reader has the repository, its instructions and the same tools as you, so leave out a list of commands or places to look, a rule it already loads and a limit on words: they cost reading time and tie it to your guess of how. Ask for the report you need: what changed, what was checked and what still needs attention.

## Workflow scripts

Where the session offers a workflow tool, read [workflow-scripts](references/workflow-scripts.md) before writing a script: it holds the script shape and how to record and close a run. A session without one never needs it.

## Council

Read [council](references/council.md) only when `plan` or `assignment dispatch` prints a `council` list: it holds the roles a member can take, how to choose one and how to judge its answer. With no list, nothing in this skill involves the council.
