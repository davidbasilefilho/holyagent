---
name: hillclimb
description: "@catalog"
---

# Hillclimb

Use hillclimb when only comparing trials reveals what makes the result genuinely better—not for ordinary single-pass building or fixing. Without locked criteria and a real baseline, iteration drifts into moving the goalposts or mistaking noise for progress.

## Lock criteria and record a baseline first

Put criteria on <!-- holyagent-only -->the Intent<!-- /holyagent-only --><!-- standalone-only -->record<!-- /standalone-only --> before changing anything<!-- holyagent-only --> (`holyagent-cli intent create` / `intent update`; `help` prints exact flags)<!-- /holyagent-only -->. User-stated criteria come first and stay primary—never replace, narrow, or loosen them—while any criterion you add is marked `:checkable` or `:guardrail`.

<!-- holyagent-only -->

Criteria accept an optional `[<kind>|<target>|<stretch>]` prefix (`metric`, `check`, `rubric`, or `observation`, defaulting to `check`; `stretch` needs `target`), and ids (`c1`, `c2`, …) are never reused. Any criterion change requires `--material` so revisions track the shift; assumptions are non-material.

<!-- /holyagent-only -->

Capture the starting point before the first trial<!-- holyagent-only --> with `holyagent-cli intent baseline` (recorded once per revision, noting<!-- /holyagent-only --><!-- standalone-only --> (noting<!-- /standalone-only --> the version it ran on and whether it was run or only read).<!-- holyagent-only --> Changing a kept criterion's text or kind, or removing all criteria, clears the baseline so you re-measure against the new bar; adding criteria, removing one while at least one remains, or adjusting only thresholds keeps the existing baseline intact.<!-- /holyagent-only -->

After recording the baseline, each measured or observed criterion gets one target: a clear, realistic, worthwhile gain, not the ideal; yes/no checks need none. Given only a direction, set the target, note how to judge it, record it, and continue without waiting. Change yours only if the first real comparison shows it too easy or unreachable; never loosen or replace the person's. Stop once targets are met; extra trials cost usage. A stretch goal, further on the same measure without widening scope, exists only if requested or enabled in HolyAgent settings (the baseline command says when). Then continue while changes can realistically reach it; missing it is no failure.

## Run honest, reversible trials

Make every trial reversible, compare against the baseline, and watch unmeasured qualities for regressions (such as visual defects introduced during speed work). Do not stop at the first small gain, and fix underlying causes rather than tuning to holdout examples.

When cutting or speeding up code, always judge security even without the person asking. Seemingly unused, repeated, or slow code may enforce input or trust checks, permissions, pinned versions, or narrow secrets; revert trials weakening protection, despite gains, unless shown to hold elsewhere. With secrets, publishing, or code other repositories run, look closer; someone else reviews security before changes are kept. Keep every test unless another catches the same failure.

<!-- holyagent-only -->

- Link delegated trials with `--serves <c1,c3>` (`assignment close --accept` matches `cN` or text, never bare numbers).
- When `plan` or `dispatch` lists `council` members, use council roles (`opine`, `delegate`, `review`) for ideas and scrutiny, while letting measured or observed evidence decide what stays.

<!-- /holyagent-only -->

- Permanent benchmark or telemetry infrastructure needs the person's yes (throwaway local probes need none).
- Never merge an exploratory branch directly, and never make evidence-only commits just to record numbers.

<!-- holyagent-only -->

When finished, select the Intent with `holyagent-cli intent use <id>` and close it with `holyagent-cli intent close` (which takes no `<id>`).

<!-- /holyagent-only -->

## Specialized guides

<!-- holyagent-only -->

- Saving, approving, and starting reusable hillclimbs: [references/saved-hillclimbs.md](references/saved-hillclimbs.md)

<!-- /holyagent-only -->

- Building evaluations from past conversation history: [references/history-evals.md](references/history-evals.md)
