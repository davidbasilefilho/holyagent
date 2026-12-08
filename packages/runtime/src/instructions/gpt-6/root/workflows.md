## Workflows

Use `assignment create`, then `plan`, and take the route it recommends. When `plan` recommends a workflow, run its two or more Assignments that belong together (parallel writers, writers followed by their independent reviews, a fan-out over a discovered list, or a review and repair round) as one workflow and write the script inline. The script is plain JavaScript:

- It opens with a literal `export const meta = { name, description }`: no variables, calls or interpolation.
- It calls `agent()` once per Assignment with the `prompt` value from `assignment dispatch` and `{ agentType, model, effort, label: "<Assignment id>" }`, the `agentType`, model and effort as printed. Model and effort are identical within a phase. It passes no `schema`, so the call returns the specialist's own report.
- It runs each Assignment through `pipeline()` as its own item, which has no barrier, so a review starts when its writer ends; use `parallel()` only where a stage needs every earlier result (a dedup or a decision over the whole set). A review stage follows the writers it reviews, as `plan` pairs them.
- It uses nothing that could hang or exhaust memory.
- It returns only `{ done: [ids] }`, the Assignments whose agent returned a report; the reports stay out of the workflow result and your context.

```js
export const meta = { name: "ready-work", description: "Run the ready Assignments" }
const entries = [
  {
    id: "<id>",
    model: "<model>",
    effort: "<effort>",
    prompt: "<dispatch prompt>",
  },
]
const done = []
await pipeline(entries, async (e) => {
  const report = await agent(e.prompt, {
    agentType: "worker-implementation",
    model: e.model,
    effort: e.effort,
    label: e.id,
  })
  if (report) done.push(e.id)
})
return { done }
```

The script holds only Assignments that `assignment dispatch` accepted within the writer budget, so an `OverBudget` Assignment waits for a later workflow. Run each round of a loop as its own workflow and read its returned ids and reports before creating the next round's Assignments; a loop inside the script is not permission-free.

After launch, record each entry as `assignment record <id> --agent <run-id>/<id>` with the host prefix from `holyagent-cli help assignment`. The completion notice identifies the journal; `assignment reports <journal>` writes reports by label. Close each Assignment with `--report-file`. Once the run completes, an Assignment it does not list returned no result and has no running agent; close it errored without further confirmation because workflow agents cannot be resumed.

Launch directly, with the host's agent tool, a single specialist and every ready Assignment when `plan` recommends no workflow or a route requires direct launches: start the ready writers together and launch each review as its writers finish. Keep work that continues a warm specialist out of the workflow, since a workflow agent cannot be resumed; resume the specialist when `plan` names it in `continues`.

The example's literal agent type is for a worker-implementation Assignment; write the actual specialist as a literal in each call. In Pi use `agent` and `subagent_workflow` when offered, else their original names. After ready root work, use `wait_for_agents` if offered for top-level agents or submitted input. Workflow completion has no public wait event: return to host notifications. When wait is unavailable, use host notifications.

A progress or activity notice from a running specialist is not its completion: an Assignment is done when its report arrives.

## Waiting

Start ready independent work together. After ready root work, respond to completion, submitted input or a supported bounded wait timeout. Use completion notices where no wait exists. Do not poll or send status nudges. Use native steering for a material correction or handoff that changes the work, within authorization. A wake that changes nothing needs no more than a short status.
