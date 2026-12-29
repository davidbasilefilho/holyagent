---
name: hillclimb
description: "@catalog"
---

# Hillclimb

A hillclimb makes something demonstrably better by comparing trials against a starting point. Use it when only comparison shows what helps, not for building or fixing something once.

## Criteria and starting point

Write down the criteria before changing anything. Criteria the person named come first and are never replaced, narrowed or loosened; any criterion you add is marked `:checkable` or `:guardrail`.<!-- holyagent-only --> Criteria go on the Intent (`holyagent-cli intent create` and `intent update`), each with an optional prefix `[<kind>|<target>|<stretch>]`, where kind is `metric`, `check`, `rubric` or `observation`; changing one takes `--material`.<!-- /holyagent-only -->

Measure the starting point before the first trial, noting the version and whether it was run or only read.<!-- holyagent-only --> Record it with `holyagent-cli intent baseline`, which also prints what comes next.<!-- /holyagent-only -->

## Targets and stopping

After measuring the starting point, give each measured or observed criterion one target: a clear, worthwhile gain that can be reached, not the ideal. A yes-or-no check needs none. When the person gave only a direction, set the target, write down how it is judged and go on. Change your own target only when the first real comparison shows it was too easy or out of reach, and never change the person's.

Reaching the targets ends the run, because more trials cost use of the plan. A stretch, a goal beyond the target on the same measure, exists only when the person asked for it.<!-- holyagent-only --> It also exists when turned on in HolyAgent's settings.<!-- /holyagent-only --> With a stretch, the run goes on while a change has a real chance, and missing it is no failure.

## Trials and measurement

Each trial must be reversible and judged against the starting point by the same measure. Watch what is not measured too, since a gain can hide a loss (a faster page that looks broken). A change that only fits the test cases is no gain. Differences within the noise of the measure count as none; run measurements with no other heavy work beside them.

## Security and tests

When code is cut or made faster, always judge security, even when nobody asked: what looks unused, repeated or slow may be a check of input, trust or permission, a pinned version or a narrow secret. Take back any trial that weakens a protection, whatever it gained, unless the protection is shown to hold elsewhere. For secrets, publishing and code other repositories run, someone who did not make the change reviews it. Remove a test only when another one catches the same failure.

## Branches and tooling

Permanent machinery for benchmarks or telemetry needs the person's yes; a throwaway probe does not. Do not merge trial branches as they are, and make no commit only to hold numbers.

<!-- holyagent-only -->

Save a hillclimb worth running again with `holyagent-cli hillclimb`; `references/saved-hillclimbs.md` says how.
<!-- /holyagent-only -->
