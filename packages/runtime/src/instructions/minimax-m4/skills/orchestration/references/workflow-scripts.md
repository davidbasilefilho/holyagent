# Workflow scripts

This applies only where the session offers `subagent_workflow`. Write the script inline, in plain JavaScript:

- It opens with a literal `export const meta = { name, description }`: no variables, calls or interpolation.
- It calls `agent()` once per Assignment with the `prompt` value from `assignment dispatch` and `{ agentType, model, effort, label: "<Assignment id>" }`: the `agentType`, and the model and effort Routes and agents settles, the same within a phase. It passes no `schema`, so the call returns the specialist's own report.
- It runs the Assignments through `pipeline()`, one item per entry: a writer and its review, as `plan` pairs them, are one item with two stages, `pipeline(entries, writer, (report, entry) => review)`, so the review starts when its writer ends and no other item holds it up. A sibling set that one reviewer judges together (the Review rules) is the other shape: pipeline the writers, then run the one review stage through `parallel()`, since it needs every earlier agent done; it waits for the slowest writer, and the reviewer gives a verdict per item. Use `parallel()` only for such a stage.
- It uses nothing that could hang or exhaust memory.
- It returns only `{ done: [ids] }`; `assignment reports` reads the completed Pi workflow journal and writes each report to a file.

<!-- H5: one short example of the script shape; the placeholders are filled from the printed dispatch. -->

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

The example's literal types are for a worker-implementation writer and a reviewer-code review; put each dispatched specialist's name as a literal in its call. An Assignment with no review keeps the writer stage alone.

Put in the script only the Assignments `assignment dispatch` dispatched; a writer it held `OverBudget`, and the review of its work, wait for a later workflow. A script with a `while`, `do` or uncounted `for` loop is refused, so a loop that repeats until a condition holds runs one round per workflow: read the returned ids, then the report files `assignment reports` writes, before creating the next round's Assignments. A repair is never a stage of the script: the root resumes the writer once the review returns (the Review rules), so the script resumes no agent.

Right after launch, take the run id from the `subagent_workflow` result and record each entry with `assignment record <id> --agent pi-workflow:<run-id>/<id>`. The completion notice identifies the journal; `assignment reports <journal>` writes reports by label. Close each Assignment with `--report-file`. Once the run completes, an Assignment it does not list returned no result and has no running agent; close it errored without further confirmation.
