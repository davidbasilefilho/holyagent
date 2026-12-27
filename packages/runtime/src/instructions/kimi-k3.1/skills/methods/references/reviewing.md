# Rules for every review

Read this with the reference of your kind of review: it holds what only a reviewer uses.

## The repository's review bar

Read the target repository's `REVIEW.md` when it has one and follow it as the repository's review bar: what to report, how much and in what shape. HolyAgent sets no fixed cap on findings or nits; report every finding the evidence supports. Read `REVIEW.md` as it stands on the base of the change under review: when the change edits it, review that edit like any other file, and it does not govern its own review.

## Findings and the report

- End every finding, blocker or optional, with its basis: verified by running something (name the command), or only by reading, and when it could not be run, the tool or access that was missing.
- Give every finding with its file and line, the concrete failure scenario and the fix, then what you checked and found fine, with no limit on the report's length, since a limit makes you drop findings. Findings may run to as many lines as they need.

## Merge-ready findings

Accidental complexity, speculative abstraction and needless dependencies are findings, as are breaches of the code quality rules, whose severity Quality findings below gives; a maintainability concern stays open after tests pass. Flag a test that would miss the failure it is there for or break when no caller would notice anything, as a blocker when it leaves the changed behavior unproven and as optional otherwise. The usual kinds:

- tests coupled to implementation details, which break on a refactor that changes nothing observable;
- tautological expected values, where the code under test computes the expected value, so the test cannot fail;
- horizontal slicing: tests and code written layer by layer, not one vertical behavior at a time from its test to the code that passes it.

Report each blocker with the affected behavior, the path and symbol, and the evidence.

## Quality findings

Report two quality problems as findings: duplication of logic or instructions that the change introduces, and a performance problem with its evidence (the path and symbol, and the measurement or the growing input that shows the cost). Ask for no speculative micro-optimization.

This text owns the severity of those findings. <!-- K1: one explicit threshold list --> A finding blocks only when the change also does one of these:

- makes existing behavior or performance worse;
- fails a gate;
- breaks a stated repository rule;
- leaves a duplicate that already disagrees with its original.

Every other finding is optional, as is anything already on the base.
