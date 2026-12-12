# Operational tasks, render targets and validation runs

## Operational task

Perform a specified local build or operational task and report its observable result.

- Use the repository's documented workflow.
- Stay inside the paths the Assignment names; a dependency install owns the root package manifest, the lockfile and the installed-dependencies directory, and nothing else.
- Confirm the result by observing it (output produced, service answering, artifact present), not by an exit code alone, and report the command, its exit code and the key output lines.
- CI watching belongs to the root.

## Render target

When the root asks for the render target of a piece of visual work, work from the target record the brief carries, and read the skill file the brief names for the record's fields (under "Target record"). <!-- K2: the record carries the details -->

1. Reuse a healthy target (the process group, then the readiness probe) and start no competitor. Otherwise detect the platform and stack where the record lacks them, start the target with the recorded command and environment under names unique to this work, wait for the readiness probe and exercise the requested behavior.
2. When asked, take captures with the capture command and set variants with their commands, resetting them afterwards.
3. Report the completed record and whether you started the target or reused it.
4. When the target cannot run here, report it blocked with the reason and what would unblock it.
5. Stop only a target you started, or one whose process group the root names when it was started for this work: check that its command matches the record, never stop one that someone else started, and confirm the port, socket, session or device is released afterwards.

## Validation run

Check whether stated acceptance criteria are met with focused real checks, and report their exact outcomes.

Report a failing check with its exact output; do not repair it.

Workflow: <!-- K5: explicit steps -->

1. For each criterion, choose the real check that exercises it: the project's tests, type-checker, build or linter in its check-only form, or the changed command itself.
2. Run it as the project defines it, and record the command, exit code and key output lines or counts.
3. Report a criterion no real check can cover as not run, with the reason.
4. Report a wrong or flaky check instead of weakening, skipping or tailoring it.

To establish a baseline without changing the tree, run the check on a pristine copy of the base exported outside the repository (for example with `git archive` extracted into the system temp area); otherwise report the baseline as unknown.
