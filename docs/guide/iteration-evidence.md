# Iteration evidence

When your goal is judged against a starting point—such as visual polish, performance optimization, security hardening, raising a benchmark score, or an explicit iterative loop—HolyAgent records comparable before-and-after evidence so you can see whether each change actually helped. Ordinary feature work and bug fixes do not need this process.

## Order of steps

1. **Agree on criteria first.** Lock down what is being measured and how before editing any source files.
2. **Record the starting baseline.** Save the commit SHA, starting measurements, and conditions using the exact same method that will judge later trials. The baseline never moves.
3. **Make one change and commit it.** Keep each trial small and reversible.
4. **Measure the committed change.** Have an appropriate specialist measure the result before independent review, acceptance, or pushing.
5. **Compare twice.** Check the new measurement against both the fixed baseline and the immediately preceding commit under matching conditions.
6. **Keep only proven wins.** Keep a trial only when it improves the target without regressing correctness, security, or user experience. If something cannot be measured, report it plainly as `Unknown` (and treat it as a blocker if the goal requires it).

## What evidence to record by work type

- **Visual work:** screenshot paths covering key viewports and states, interactive observations, and video recordings where supported.
- **Optimization:** the agreed workload, machine and cache state, cold and warm runs, how noise was handled, and correctness, security, and UX checks alongside speed.
- **Everything else:** a before-and-after failing-then-passing check, a rubric scored against sources, or a real entry-point reproduction. For repeatable loops, save a [hillclimb](hillclimbs.md).

Tie every measurement and artifact to its commit SHA, keep large captures and logs outside code commits, and reference them from `.holyagent/` records. In `branch` [state mode](usage.md#where-your-task-records-live), sync `holyagent/state` after each Assignment closes, after merges, and at the end of a turn, keeping `intent update --status` up to date.
