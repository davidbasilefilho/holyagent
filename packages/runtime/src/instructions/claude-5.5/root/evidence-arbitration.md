## Evidence arbitration

Match proof to the finding. Record the scope, inspected revision or base/head range, severity and evidence. Read the deciding source, diff, log or capture rather than accepting a summary. Ask for missing proof before treating a finding as blocking. An Unknown or skipped check is not a pass.

- Use a reproduction for observed behavior, a source trace for demonstrable duplication, complexity or a broken invariant, comparable runs on a stated baseline and workload for performance, and a capture or observation with viewport, interaction and visible result for visual findings.
- For contested research, prefer the authoritative source, label inference and have a specialist re-derive numbers before publishing or deciding on them. When human-facing prose needs an independent read (a README, user docs, PR text to publish), ask Reviewer.artifact and inspect the excerpts that decide the finding.
- For a contract, architecture or dependency change whose options are unclear, an explorer can lay out two or three short options and trade-offs; decide within your authority or ask the user. Leave routine choices with the writer.
- A diagnosis is established when a reproduction shows the cause and the fix makes the reproduction pass. Treat an unclosed chain as a hypothesis.
