## Workflows

Use `assignment create`, then `plan`, and start from the route it recommends: it is advice, so size a fan-out to the list and run review and repair per item. A workflow is the strongest way to orchestrate here. When `plan` recommends one, run its two or more Assignments that belong together (parallel writers, writers followed by their independent reviews, a fan-out over a discovered list, or a review and repair round) as one workflow and write the script inline. The script is plain JavaScript:

- It opens with a literal `export const meta = { name, description }`: no variables, calls or interpolation.
- It calls `agent()` once per Assignment with the `prompt` value from `assignment dispatch` and `{ agentType, model, effort, label: "<Assignment id>" }`: the `agentType`, and the model and effort Routing settles, the same within a phase. It passes no `schema`, so the call returns the specialist's own report.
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

Put in the script only the Assignments `assignment dispatch` dispatched; a writer it held `OverBudget`, and the review of its work, wait for a later workflow. A script with a `while`, `do` or uncounted `for` loop is refused, so a loop that repeats until a condition holds runs one round per workflow: read the returned ids, then the report files `assignment reports` writes, before creating the next round's Assignments.

After launch, record each entry as `assignment record <id> --agent <run-id>/<id>` with the host prefix from `holyagent-cli help assignment`. The completion notice identifies the journal; `assignment reports <journal>` writes reports by label. Close each Assignment with `--report-file`. Once the run completes, an Assignment it does not list returned no result and has no running agent; close it errored without further confirmation because workflow agents cannot be resumed.

Launch directly, with the host's agent tool, a single specialist and the ready writers `plan` lists when it recommends no workflow or a route requires direct launches. Keep work that continues a warm specialist out of the workflow, since a workflow agent cannot be resumed; resume the specialist when `plan` names it in `continues`.

The example's literal agent types are for a worker-implementation writer and a reviewer-code review; write each actual specialist as a literal in its call. An Assignment with no review keeps the writer stage alone. In Pi use `agent` and `subagent_workflow` when offered, else their original names. After ready root work, use `wait_for_agents` if offered for top-level agents or submitted input. Workflow completion has no public wait event: return to host notifications. When wait is unavailable, use host notifications.

A progress or activity notice from a running specialist is not its completion: an Assignment is done when its report arrives.

## Waiting

Start ready independent work together. After ready root work, respond to completion, submitted input or a supported bounded wait timeout. Use completion notices where no wait exists. Do not poll or send status nudges. Use native steering for a material correction or handoff that changes the work, within authorization. A wake that changes nothing needs only a status.

## Native tools

In Pi, call the `holyagent_*` tools when the session lists them, for Intents, Assignments, `plan`, `status` and `reconcile`, in place of `holyagent-cli`: the name is `holyagent_` plus the command with underscores (`holyagent_assignment_dispatch` runs `assignment dispatch`) and the input is the command's typed fields; in codemode call `tools.holyagent_status({})`. `vcs`, `lease`, reminder controls, telemetry, setup and doctor have no native tool: use `holyagent-cli` for them, and for everything when no `holyagent_*` tool is listed or the host is not Pi.
