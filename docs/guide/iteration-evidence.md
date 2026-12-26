# Iteration evidence

When work goes through several rounds, such as polishing an interface or making something faster, you need to know that each round is better than the last and better than where you started. This page says what the root (the main agent) keeps to show that.

It applies to work judged against a starting point: visual work, optimization, tuning, hardening, raising a score, or a request to iterate. Ordinary building, fixing and writing need none of it.

## The order

1. **Before any source file changes,** settle what is judged and how. Your own criterion is used as you stated it.
2. **Record the starting point:** the revision, the result and the conditions. Use the same kind of evidence that will judge the end. If the thing does not exist yet, the starting point is the current state plus the acceptance criteria, written first.
3. **Make one change and commit it.**
4. **Measure that commit.** A specialist who fits the work does this, before the independent review, the acceptance and the push. A check run before the commit does not count.
5. **Compare it twice,** with the starting point and with the commit before it, under recorded conditions. For the first commit the two are the same.
6. **Keep it only if the evidence shows it is better,** and nothing that must hold, such as correctness or security, got worse.

The starting point never moves. The last pull request does not replace it.

If something could not be compared or measured, write Unknown and why. When the goal needs that measurement, it is also a blocker. A change nobody can judge is not kept, and a failed run is reported as one.

## What to keep for each kind of work

**Visual work.** Keep the screenshot paths and what was seen while really using the interface. Record video where the host can.

**Optimization.** Agree on a measurable target first. Measure the workload that matters, and record the environment, the workload, the cache state and the conditions. Account for cold and warm runs and for noise. Check correctness, user experience and security next to the speed.

**Everything else.** Use whatever can judge it: a check that fails before and passes after, a rubric scored against sources, or a reproduction through the real entry point. The `hillclimb` skill runs this loop, and you can [save one](hillclimbs.md) to use again.

## Where the evidence goes

Tie each report and file to the commit's SHA, and keep them outside that commit when needed. Point the task records at them. That avoids a chain of commits that hold only evidence.

In `branch` [state mode](usage.md#where-your-task-records-live), the root pushes `holyagent/state` after each Assignment closes, after each merge and before its turn ends. It updates the Intent's status with `intent update --status` after a merge, when something new blocks the work, and before its final answer. The status covers the pull request and CI, the next action, what is left, and checks against real services that were not tried. Another tool can then pick the work up from `intent show` and `status`, which only read.
