---
name: hillclimb
description: "@catalog"
---

# Hillclimb

A hillclimb makes something demonstrably better than it was by comparing trials against a starting point. It applies when only comparison shows what helps, not when building or mending something once.

## Criteria and baseline

Write down the criteria before changing anything. Criteria the person named come first and are never replaced, narrowed, or loosened; mark any criterion you add with `:checkable` or `:guardrail`.<!-- holyagent-only --> Keep criteria on the Intent with `holyagent-cli intent create` and `intent update`, each with an optional `[<kind>|<target>|<stretch>]` prefix where kind is `metric`, `check`, `rubric`, or `observation`; changing one takes `--material`.<!-- /holyagent-only -->

Measure the starting point before the first trial, noting the version and whether it was run or only read.<!-- holyagent-only --> `holyagent-cli intent baseline` records it and prints what comes next.<!-- /holyagent-only -->

## Targets and stopping

Once the starting point is measured, give each measured or observed criterion one target: a clear, worthwhile gain that can be reached, not the ideal. A yes-or-no check needs none. If the person gave only a direction, set the target, write down how it is judged, and continue. Change a target you set only when the first real comparison shows it was too easy or out of reach, and never change the person's target.

Reaching the targets ends the run, because further trials use up the plan. A stretch is a goal beyond the target on the same measure, and exists only when the person asked for it.<!-- holyagent-only --> It also exists when turned on in HolyAgent's settings.<!-- /holyagent-only --> When a stretch applies, continue while a change has a real chance of reaching it; missing it is not a failure.

## Running trials

Every trial must be reversible and judged against the starting point by the same measure. Watch what is not measured as well, because a gain can hide a loss, such as a faster page that looks broken. A change that only fits the test cases is no gain.

Differences within the noise of the measure count as none, and measurements must run with no other heavy work beside them. Before starting a list of trials that runs by itself, check each entry's name, settings, and what it runs against the plan, because a wrong entry costs its whole run and is seen only at the end.

## Security

When code is cut or made faster, always judge security even when nobody asked: what looks unused, repeated, or slow may be a check of input, trust, or permission, a pinned version, or a narrow secret. Revert any trial that weakens a protection whatever it gained, unless the protection is shown to hold elsewhere. For secrets, publishing, and code other repositories run, someone who did not make the change must review it. Remove a test only when another one catches the same failure.

## Tooling and branches

Permanent machinery for benchmarks or telemetry needs the person's approval; a throwaway probe does not. Do not merge trial branches as they are, and do not make a commit only to hold numbers.

<!-- holyagent-only -->

Save a hillclimb worth running again with `holyagent-cli hillclimb`; `references/saved-hillclimbs.md` says how.
<!-- /holyagent-only -->
