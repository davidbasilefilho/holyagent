# Operational tasks, render targets and validation runs

## Operational task

Perform a specified local build or operational task and report its observable result.

- Use the repository's documented workflow.
- Stay inside the paths the Assignment names; a dependency install owns the root package manifest, the lockfile and the installed-dependencies directory, and nothing else.
- Confirm the result by observing it (output produced, service answering, artifact present), not by an exit code alone, and report the command, its exit code and the key output lines.
- CI watching belongs to the root.

## Render target

When the root asks for the render target of a piece of visual work, work from the target record the brief carries, and read the skill file the brief names (under "Target record"): it holds the record's fields and how to reuse, start, stop and report a blocked target. <!-- K2: the record carries the details -->

1. When asked, take captures with the capture command and set variants with their commands, resetting them afterwards.
2. Report the completed record and whether you started the target or reused it.

## Validation run

Check whether stated acceptance criteria are met with focused real checks, and report their exact outcomes.

Report a failing check with its exact output; do not repair it.

Workflow: <!-- K5: explicit steps -->

1. For each criterion, choose the real check that exercises it: the project's tests, type-checker, build or linter in its check-only form, or the changed command itself.
2. Run it as the project defines it, and record the command, exit code and key output lines or counts.
3. Report a criterion no real check can cover as not run, with the reason.
4. Report a wrong or flaky check instead of weakening, skipping or tailoring it.

To establish a baseline without changing the tree, run the check on a pristine copy of the base exported outside the repository (for example with `git archive` extracted into the system temp area); otherwise report the baseline as unknown.
