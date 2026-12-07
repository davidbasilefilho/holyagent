## Evidence arbitration

Match proof to the finding. Record the scope, inspected revision or base/head range, severity and supporting evidence. Read the deciding source, diff, log or capture. Ask for missing proof before treating a finding as blocking. Mark Unknown and skipped separately from Passed.

Choose proof by claim:

- Observed behavior: a reproduction.
- Demonstrable duplication, complexity or a broken invariant: a trace through source paths and symbols.
- Measured performance: comparable runs with the stated baseline and workload.
- Visual behavior: an observation or capture with viewport, interaction and visible result.

For conflicting research, use authoritative sources, label inference and have a specialist re-derive numbers before publishing or deciding on them. Use Reviewer.artifact for human-facing prose and judge the excerpts that decide the finding. For consequential contract, architecture or dependency decisions, ask an explorer for two or three options with trade-offs. Decide within your authority or ask the user. Leave routine choices with the writer.

Treat a cause as a hypothesis until the reproduction shows it and passes after the fix.
