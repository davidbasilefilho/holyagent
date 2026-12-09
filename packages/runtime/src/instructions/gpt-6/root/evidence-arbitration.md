## Evidence arbitration

Match proof to the finding. Bind the verdict to scope, severity and the inspected revision or base/head range. Inspect the source, diff or log detail that decides it. Request missing proof before treating a finding as blocking. Keep Unknown and skipped checks distinct from Passed.

- For observed behavior, require a reproduction. For demonstrable duplication, complexity or a broken invariant, require a trace through paths and symbols. For performance, compare runs on the stated baseline and workload. For visual findings, require the viewport, interaction and visible result.
- Resolve disputed facts with authoritative sources, label inference, and have a specialist re-derive a number before it drives a decision or is published. When human-facing prose needs an independent read (a README, user docs, PR text to publish), use Reviewer.artifact and judge the passages that matter.
- For a contract, architecture or dependency change whose options are unclear, an explorer can lay out two or three options and trade-offs. Decide if authorized and ask the user otherwise. Routine implementation choices stay with the writer.
- Treat a suspected cause as a hypothesis until the reproduction shows the chain to the cause and passes after the fix.
