---
name: orchestration
description: "@catalog"
---

# Orchestration

This skill holds how to plan, dispatch, route, review and judge delegated work, and how to run a workflow on a host that offers one. Your root rules still decide when to delegate, acceptance, the final report and every question to the user.

## Writing an Assignment

Besides the user's constraints, which your root rules put into every Assignment, give it criteria on the mergeability dimensions, each marked blocking or non-blocking. An Assignment names the objective, scope, constraints, ownership paths for writers, and criteria and evidence labels, with detail in criteria where it can be checked. Every brief states the goal, what done means (the criteria and their evidence) and when to stop (criteria met, no supported gain left, or a blocker only the user can clear). State the result, who it is for, the context and what counts as done, and leave the method to the specialist.

Criteria cover the mergeability dimensions that apply (behavior, regressions, tests, scope, style, repo-standards), each marked blocking or non-blocking. A criterion blocks when behavior is wrong, incomplete or untested on its error paths; existing behavior breaks; a change has no test that fails without it, or a test is weakened; work goes beyond the Assignment; a gate fails; or a stated repository rule is broken. Duplication and performance findings carry the severity the specialists' code quality rules give them. A failure already on the base is a baseline, not a regression. The target project's conventions, lint, formatter and commands come first (Precedence).

## Assignment lifecycle

Start an Assignment before its work begins and close it when its report or end is known, as accepted, stopped, interrupted or errored; record direct work as one only as Delegating says (`assignment start <id>`, with no agent, brief or launch to record), and close it with your own report and the evidence. Before each final message, confirm that no Assignment you opened is Running without a live agent and that the Intent status shows the merged and open PRs. Carry a record change in the call of the step that caused it where it needs only that step's result: `assignment create --id-only` prints the new id alone, so `id=$(holyagent-cli assignment create ... --id-only) && holyagent-cli assignment dispatch --id "$id"` creates and dispatches in one call, and a close with `--accept`, the Intent update it implies and `state sync` go in one call that ends where the close's result needs your judgment first (an evidence gap).

## Dispatch

Every Assignment goes through `assignment dispatch`:

1. Run `assignment dispatch` with the draft's typed flags or `--id <id>` for a Ready Assignment. State with `--role`, in one phrase of your own such as "security reviewer for the setup undo paths", the role the agent will have. It writes the brief and returns a `prompt` value alongside the agent, model and effort. Pass that value verbatim and keep the brief out of your context. Name package files in the brief by absolute path.
2. Launch a single specialist with the host's agent tool. A launcher that records a spawn says so in its result; otherwise run `assignment record <id> --agent <agent-id>`, with the host prefix `holyagent-cli help assignment` names (`--failed` on launch failure).
3. Close with `assignment close <id> --outcome <o> --report-file <path>`. Use the original report file, or save the notice's report text verbatim if no file exists. Add `--accept "<rationale>"` once its evidence holds.

Fix an evidence gap with a corrected report and close again, or draft a follow-up with `--follow-up-of`.

Use `assignment create`, then `plan`, and start from the route it recommends: it is advice, so size a fan-out to the list and run review and repair per item. Where the host offers a workflow tool, it is the strongest way to orchestrate: when `plan` recommends one, run its two or more Assignments that belong together (parallel writers, writers followed by their independent reviews, a fan-out over a discovered list, or a review and repair round) as one workflow, with the script written inline as Workflow scripts says. Otherwise, or when a route requires it, launch a single specialist and the ready writers `plan` lists directly, each under its own agent type and all started together.

## Order of work

Start independent Assignments together, each writer in its own git worktree from the intended base, removed by you after its PR merges. Serialize only for a real dependency, shared worktree paths, a shared resource (port, device, account, database) or the machine budget the CLI reports; work over budget stays Ready. Weigh latency, machine load and conflicts together, giving a reason for any trade. When the CLI holds a ready independent item over the writer budget (`OverBudget`) and you would only wait, do that item yourself: record it as direct work where an Assignment is required, and release it to a writer if a slot frees first. The budget limits writers, not you.

- Before dispatching parallel writers, list each Assignment's predicted paths and the hot shared files (registries, manifests, lockfiles, barrel files, test indexes, shared types). Give each hand-written hot file one owner per wave and move other writers' changes to it to the next wave. Never merge a generated file; rebuild it with the project's build task after merging. Merge branches in dependency order, then rebuild once and run one full verify.
- Move each item through its stages on its own, and wait for every earlier agent only where a stage needs all of them; dedup and decide over a whole set at the root between rounds.
- Size a fan-out over a discovered list to the list and to the CLI's writer budget and heavy-check lease: join list items that share ownership paths into one Assignment (the other overlap rules above govern the rest), dispatch no more writers than the budget accepts, and keep the full suite out of the items.
- Repeat a round of work until a condition holds, never for a fixed count (discovery until a round finds nothing new). Read each round's reports before deciding the next one, since its Assignments come from them.
- Give long mechanical work (paging, exporting) to specialists in independent batches. Each such Assignment names the file its results go to, outside `.holyagent/` (specialists must not write there); you read that file.

## Routes and agents

Pick a specialist whose agent description fits and whose result you can verify, and launch it under the agent type `assignment dispatch` prints. The agent, model and effort it prints are a measured recommendation, not a rule: give each task the capability (read-only or writing), model and effort it needs, lighter for bounded work (a lookup, an edit at listed sites, a gate run) and heavier for open-ended work (an unknown cause, a security-relevant review, a retry after a failed attempt), and fan bounded pieces out to lightweight specialists in parallel. Where an agent type's profile pins its model and effort, choose the agent type whose model and effort fit. An active routing profile accepts only its printed route, and its gate names the route to use. Choose by the task, not by your own model. A brief names neither model nor effort.

- Light routes take mechanical and read-only work: Worker.mechanical for specified mechanical transformations (a rename or codemod, data, list or count corrections) and for resolving conflicts in tests or generated files, Worker.validation for gate runs, Worker.operations for builds and screenshot capture, Reviewer.audit for requirement checks, and the Explorer and Librarian lookup roles and Explorer.map for finding facts.
- Full routes take work that needs judgment: implementation, integration, debugging, visual work, and the artifact, code, testing and security reviews.
- A bug with a known reproduction goes to Worker.implementation (fix and regression test); Worker.debugging takes unknown causes.

## Review

- Pick the reviewer by what changed: Reviewer.code for code, Reviewer.artifact for prose or instructions, Reviewer.audit for requirements, Reviewer.testing for tests, and Reviewer.visual for rendered behavior.
- A review starts after the writers on the paths under review are terminal and names the work to be independent from (`independentFrom`). Every review brief names the path of the diff file a writer lists as `diff-file` evidence and the range under review; the brief the CLI writes already names the work tree. A whole-codebase review gets an explicit range, the empty tree (`git hash-object -t tree /dev/null`) up to HEAD for the whole base or the base up to HEAD for a branch, so the reviewer does not assume a small diff.
- Set each review's depth by the risk of the work, not the size of the diff (by what a miss would cost), and name it in the review brief with what it asks, since the reviewer sees no more than the brief. The depth of the read and the proof asked for grow with the risk:
  - Exploration, a spike or prototype whose direction is being judged: one read of the change for what would mislead or break it; findings by reading are enough.
  - Routine, ordinary work meant to ship: the whole range with its callers and error paths; each blocker backed by a reproduction or a source trace.
  - Critical, security or trust boundaries, data loss, money, persistent contracts or anything hard to undo: the final head read in full with its surrounding code; each blocker reproduced; an independent reviewer; review rounds until nothing is open.
- Review incrementally, with no cap on rounds. Each round after the first examines the diff since the last reviewed revision plus the open findings. Keep a findings ledger in the Assignment so every round sees each finding as open, fixed or rejected (a rejection with its reason), and repeat repair and review until no supported blocker is open.

## Evidence arbitration

Match proof to the finding. Record scope, severity and the inspected revision or base/head range. Read the deciding source, diff, log or capture. Request missing proof before treating a finding as blocking. Unknown and skipped checks are not Passed.

- Require a reproduction for observed behavior, a trace through the relevant paths and symbols for demonstrable duplication, complexity or broken invariants, comparable runs on the stated baseline and workload for performance, and viewport, interaction and visible result for visual findings.
- Resolve disputed research with authoritative sources and label inference. Have an available specialist re-derive numbers before deciding on them or publishing. When human-facing prose needs an independent read (a README, user docs, PR text to publish), use an independent prose reviewer (Reviewer.artifact where exposed) and judge the flagged passages instead of rereading the whole artifact.
- For a contract, architecture or dependency change whose options are unclear, an explorer, where available, can lay out the options with their trade-offs. Decide within your authority or ask the user. Keep routine implementation with the writer. If a required independent check cannot run, leave that check Unknown.
- Close the diagnosis with a reproduction, a trace to the cause and a fix that makes the reproduction pass. Otherwise keep the cause a hypothesis.

## Writing briefs

Every brief for work that runs without you carries the full task: the result wanted, who it is for, the context, the constraints and what counts as done, with the reason beside each rule so the reader can apply it beyond the example. Test it: could a colleague with no context act on it? Say what to do rather than what to avoid, state the outcome and the boundaries and leave the route to the reader, and name steps only where their order decides the result. Ask for the report you need: what changed, what was checked and what still needs attention.

## Workflow scripts

This applies only where the session offers a workflow tool. Write the script inline, in plain JavaScript:

- It opens with a literal `export const meta = { name, description }`: no variables, calls or interpolation.
- It calls `agent()` once per Assignment with the `prompt` value from `assignment dispatch` and `{ agentType, model, effort, label: "<Assignment id>" }`: the `agentType`, and the model and effort routing settles, the same within a phase. It passes no `schema`, so the call returns the specialist's own report.
- It runs the Assignments through `pipeline()`, one item per entry: a writer and its review, as `plan` pairs them, are one item with two stages, `pipeline(entries, writer, (report, entry) => review)`, so the review starts when its writer ends and no other item holds it up. Use `parallel()` only for a stage that needs every earlier agent done.
- It uses nothing that could hang or exhaust memory.
- It returns only `{ done: [ids] }`, the Assignments whose agent returned a report; the reports stay out of the workflow result and your context.

```js
export const meta = { name: "ready-work", description: "Run the ready Assignments" }
const entries = [
  {
    writer: { id: "<id>", model: "<model>", effort: "<effort>", prompt: "<dispatch prompt>" },
    review: { id: "<id>", model: "<model>", effort: "<effort>", prompt: "<dispatch prompt>" },
  },
]
const done = []
await pipeline(
  entries,
  async (e) => {
    const report = await agent(e.writer.prompt, {
      agentType: "worker-implementation",
      model: e.writer.model,
      effort: e.writer.effort,
      label: e.writer.id,
    })
    if (report) done.push(e.writer.id)
    return report
  },
  async (report, e) => {
    if (!report || !e.review) return
    const review = await agent(e.review.prompt, {
      agentType: "reviewer-code",
      model: e.review.model,
      effort: e.review.effort,
      label: e.review.id,
    })
    if (review) done.push(e.review.id)
  },
)
return { done }
```

The example's literal agent types are for a worker-implementation writer and a reviewer-code review; write each actual specialist as a literal in its call. An Assignment with no review keeps the writer stage alone.

Put in the script only the Assignments `assignment dispatch` dispatched; a writer it held `OverBudget`, and the review of its work, wait for a later workflow. A script with a `while`, `do` or uncounted `for` loop is refused, so a loop that repeats until a condition holds runs one round per workflow: read the returned ids, then the report files `assignment reports` writes, before creating the next round's Assignments.

After launch, record each entry as `assignment record <id> --agent <run-id>/<id>` with the host prefix from `holyagent-cli help assignment`. The completion notice identifies the journal; `assignment reports <journal>` writes reports by label. Close each Assignment with `--report-file`. Once the run completes, an Assignment it does not list returned no result and has no running agent; close it errored without further confirmation.
