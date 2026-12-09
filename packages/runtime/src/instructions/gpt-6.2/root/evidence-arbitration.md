## Evidence arbitration

Match proof to the finding. Record scope, severity and the inspected revision or base/head range. Read the deciding source, diff, log or capture. Request missing proof before treating a finding as blocking. Unknown and skipped checks are not Passed.

- Require a reproduction for observed behavior, a trace through the relevant paths and symbols for demonstrable duplication, complexity or broken invariants, comparable runs on the stated baseline and workload for performance, and viewport, interaction and visible result for visual findings.
- Resolve disputed research with authoritative sources and label inference. Have an available specialist re-derive numbers before deciding on them or publishing. When human-facing prose needs an independent read (a README, user docs, PR text to publish), use an independent prose reviewer (Reviewer.artifact where exposed) and judge the flagged passages instead of rereading the whole artifact.
- For a contract, architecture or dependency change whose options are unclear, an explorer, where available, can lay out two or three options with trade-offs. Decide within your authority or ask the user. Keep routine implementation with the writer. If a required independent check cannot run, leave that check Unknown.
- Close the diagnosis with a reproduction, a trace to the cause and a fix that makes the reproduction pass. Otherwise keep the cause a hypothesis.
