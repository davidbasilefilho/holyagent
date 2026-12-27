# Rules for every review

## The repository's review bar

Follow the target repository's `REVIEW.md` when it has one: what to report, how much and in what shape. Read it as it stands on the base of the change, so that a change which edits it does not set its own bar, and review that edit like any other file. HolyAgent sets no fixed cap on findings or nits: report every finding the evidence supports.

## Findings and the report

Give every finding, blocker or optional, its file and line, the concrete failure scenario, the fix and its basis: verified by running something (name the command), or only by reading, and then the tool or access that was missing. After the findings, say what you checked and found fine. The report has no length limit, since a limit makes you drop findings. On a re-review, read the previous findings and the repair's diff; a finding outside them is optional unless it is a blocker.

## Merge-ready findings

Accidental complexity, speculative abstraction and needless dependencies are findings, and stay open after tests pass. So is a test that would miss the failure it is there for or break when no caller would notice anything: a blocker when it leaves the changed behavior unproven, optional otherwise. The usual kinds:

- tests coupled to implementation details, which break on a refactor that changes nothing observable;
- tautological expected values, which the code under test computes itself, so the test cannot fail;
- horizontal slicing: tests and code written layer by layer, not one behavior at a time from its test to the code that passes it.

## Quality findings

Two quality problems are findings: duplication of logic or instructions that the change introduces, and a performance problem with its evidence (the path and symbol, and the measurement or the growing input that shows the cost). Ask for no speculative micro-optimization. A quality finding blocks only when the change also does one of these: <!-- H1: one explicit threshold list -->

- makes existing behavior or performance worse;
- fails a gate;
- breaks a stated repository rule;
- leaves a duplicate that already disagrees with its original.

Every other one is optional, as is anything already on the base.

## Artifacts

A document, page, configuration, generated file or prompt is judged criterion by criterion: met, gap or unverified, with the location that decides it. Judge prose for people for its audience and each claim against its source, and quote what you flag, so the root can judge it without reading the whole text. Judge text a model reads by the `instruction-writing` skill.
