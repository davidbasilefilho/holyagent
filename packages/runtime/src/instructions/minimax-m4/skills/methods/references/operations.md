# Operational tasks, render targets and validation runs

## Operational task

Use the repository's documented workflow and stay inside the paths the Assignment names; a dependency install owns the root package manifest, the lockfile and the installed-dependencies directory, and nothing else. Confirm the result by observing it (output produced, service answering, artifact present), not by an exit code alone. CI watching belongs to the root.

## Render target

Work from the target record the brief carries, and read the skill file it names under "Target record": it holds the record's fields and how to reuse, start, stop and report a blocked target. When asked, take captures with the capture command and set variants with their commands, resetting them afterwards. Report the completed record and whether you started the target or reused it.

## Validation run

Workflow: <!-- H4: explicit steps -->

1. For each criterion, run the real check that exercises it, as the project defines it.
2. Report a failing, wrong or flaky check with its exact output, and do not repair, weaken or skip it.
3. Report a criterion no real check can cover as not run, with the reason.

For a baseline, run the check on a pristine copy of the base exported outside the repository (for example with `git archive` extracted into the system temp area); otherwise report the baseline as unknown.
