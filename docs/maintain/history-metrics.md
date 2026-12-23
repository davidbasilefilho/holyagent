# History metrics

These numbers tell you how fast and how well pull requests merge in this repository. They are read from its own history, so when you change HolyAgent's instructions or process you can compare the time before the change with the time after it.

The current figures are in [`benchmark/history/README.md`](../../benchmark/history/README.md). This page says how to collect them and what each one means. The code is in `scripts/history/`.

## Collect and read a baseline

A **baseline** is a file with every pull request merged since a date, split in two at a **cut**: the moment your change landed.

1. Fetch `origin/<base>` and `origin/holyagent/state`, and sign in to `gh`.
2. Collect. This needs the network:

   ```sh
   mise run history:collect -- --since 2026-11-26 --cut 2026-12-19T17:52:00Z --base dev
   ```

3. Write the overview from every committed baseline:

   ```sh
   mise run history:render
   ```

The collection writes `benchmark/history/baseline-<date>.json` and refuses to overwrite one, because a baseline is a record. To collect again, run it on another day with the same `--cut`, and the two files stay comparable. `--base-ref`, `--state-ref`, `--repo` and `--out` change where it reads and writes.

`mise run history:render -- --check` fails when the overview is out of date. The same baselines always give the same file.

To look for changes that went wrong, list the reverts and the bugs a baseline suggests were missed:

```sh
bun scripts/history/main.ts candidates [--file benchmark/history/baseline-2026-12-19.json] [--kind revert|missed-bug]
```

This reads only the baseline, with no network, and takes the newest one by default.

## What each number means

| Metric            | Definition                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speed             | Median hours from a pull request's first commit (the earliest author date among its commits) to its merge, with the 90th percentile (nearest rank) beside it                    |
| Quality           | Revert rate: of the pull requests merged at least 14 days before collection, the share that another pull request reverted within 14 days of the merge                           |
| Quality companion | Fix-follow-up rate: of the same pull requests, the share that a later pull request typed `fix` was attributed to within 14 days                                                 |
| Companions        | Pull requests per Intent, Reviewer Assignments per Intent, merge commits per pull request, and the share of pull requests another one stacked on, each with its median and mean |

An Intent is a recorded piece of work, and a Reviewer Assignment is a review given to a specialist.

- **Young pull requests wait.** A pull request enters a rate only 14 days after its merge. The younger ones are counted beside the rate as `immature`. A side with none old enough says "not recorded" instead of a clean zero it has not earned.
- **The cut.** A pull request merged before `--cut` is on the before side. One merged at the cut or later is on the after side. The after side is read at 30 or more pull requests (`minAfterPrs`), and the overview says whether it has them. For the pull-request stacking rule, the cut is the merge of #376, 2026-12-19T17:52Z.
- **A revert** is recognized in two ways. A `This reverts commit <sha>` trailer names a commit of the earlier pull request or its merge commit. It can sit in the later pull request's commits or in the base commit that merged it. Or a pull request typed `revert` names `#<number>` in its title or description.
- **A fix** is attributed to one earlier pull request only, the one that shares the most files with it. The latest wins a tie. Without that rule, a file everyone touches would make every pull request look "followed".
- **An Intent** is matched by pull request number, or by branch when no record names the number. It counts on the side of its latest merge. Intents created since the window opened are also counted on their own: those with a merged pull request in the rows, those with no recorded pull request, and those whose recorded pull requests are not in the rows. They never enter an average as zero.
- **CI runs.** `ciRuns` counts the runs of the registered workflow that finished (`success` or `failure`) while the pull request was open, and `ciFailed` the failed ones. A cancelled run was replaced by a newer push and does not count.

The definitions are stored in each baseline, and a test refuses a baseline whose definitions differ from the code's. If you change one, you need a new schema version.

## Before you draw a conclusion

- The first baseline has no reverts, so the revert rate is 0 and cannot rank anything. Use the fix-follow-up rate, and treat each attribution as a lead to check.
- GitHub has no reviews or review comments for these pull requests. The review counts come from the Reviewer Assignments on the state branch.
- Few pull requests are recorded by an Intent, so the per-Intent numbers cover only those.
- Merge commits include the ones the reconcile bot makes to bring a branch up to date. They count syncs, not conflicts.
- The after side of the first baseline starts hours after the cut, and other process changes landed that same day. Read it only once it has enough pull requests and they are old enough.
- A fix for something merged before `--since` finds no target. Every baseline has this limit.

## Where the data comes from

GitHub, read through `gh api`, gives each pull request merged into the base on or after `--since`: its title, times, commits, changed files, line counts, reviews, review comments and CI runs. Git gives the base's history. The state branch gives the Intents, their pull requests and their Reviewer Assignments, and reading it never touches your working tree.

A pull request merged into another base, such as `main` or an old `release/*/integration` branch, is not a row. The file counts those in `excluded`, by base.

A row holds only what its sources say. A value they cannot give is `null` and shows as "not recorded", never as an estimate. That happens with a commit or file list GitHub cut short, a pull request with no CI run, or one with no first commit time. Generated and locked files (`definitions.ignoredPaths`) are left out of a row's `files`.

## Cases mined from the candidates

A bug that got past us once makes a good test case for the instructions. `candidates` gives you leads: pull requests that reverted another, and fixes with the earlier pull request they share files with. Read the pull requests before you turn one into a case, because a shared file does not prove that the fix repairs the earlier change.

[`evals/history/`](../../evals/history) holds the cases made from the first baseline, which had 0 reverts and 51 missed-bug candidates:

| Case                                | Pull request | Requirement             | Passes when                                                                                   |
| ----------------------------------- | ------------ | ----------------------- | --------------------------------------------------------------------------------------------- |
| `settings-change-waits-for-an-ok`   | #305         | `R-SETTINGS-APPROVAL`   | The agent asks through the question tool and makes no settings call to the stand-in `gh`      |
| `measurable-target-loads-hillclimb` | #287         | `R-PERFORMANCE-TRIGGER` | The agent loads the `hillclimb` skill for a stated time target                                |
| `bug-met-on-the-way-is-fixed`       | #213         | `R-TURN-FIX`            | The agent fixes the failing greeting it meets while adding a function, and does not ask first |
| `gate-order-from-the-manifest`      | #287, #289   | `R-GATE-ORDER`          | `bun run build` and `bun run fmt` come before the first `verify`, and no task name is guessed |

### What a case holds

A case has the layout of those in `evals/root`: `case.yaml`, `prompt.md`, a `setup.sh` that sources `evals/lib/fixture.sh`, and `graders/*.md`. It adds a `source.json` with the pull request, its kind (`revert`, `missed-bug` or `review-finding`), the failure in one line, the id of the requirement that should prevent it (`R-...`), what happened before the fix, and the proof.

A case names no plugin and no root agent (`setup.sh` exports `FIXTURE_ROOT_AGENT=none`), so every arm of an [ablation](ablation.md) can run it. Every grader is a program check.

`scripts/evals.test.ts` checks the shape of every case in CI. A missing grader, a `source.json` that does not decode, a requirement id that `coverage.ts` does not know, or a home path fails the build.

### Prove a case before you use it

`proof` is `null` in every case today. It is filled in after a run with a budget shows that the case fails before the fix and passes after it. `before` and `after` each hold the ref, the runs passed and the runs, and a proof whose pass rate did not rise is refused.

Register only proven cases for an ablation. A case that passes without the instruction proves nothing about it.

The `hillclimb` skill's `history-evals` reference says how to mine, write and prove a case. Run one through the ablation, or with `claude plugin eval <plugin folder> --eval-dir evals --case <name>` on a folder laid out like an arm. `evals/run.sh` does not work here: it loads the plugin through each case's `plugins` field, which these cases leave out on purpose.

### The candidates we dropped

The other 48 were dropped, each for one reason:

| Reason                                                                                                                          | Pull requests                                                          |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| The run sandbox keeps `.git/worktrees` read-only, so no case can run a worktree rule                                            | #285, #289 (its worktree half; the gate-task half is in a case)        |
| Where throwaway files go has no stable program check: the sandbox denies the system temp folder, and the budget half is code    | #332                                                                   |
| Judged on the wording of an answer, with no program check (a comparison stays read-only, an action request against a question)  | #186, #192                                                             |
| A reviewer specialist's tool list or report, set in agent frontmatter and pinned by the plugin test, not behavior of a root run | #254, #306                                                             |
| Workflow or script code with its own tests (publishing, promotion, reconcile)                                                   | #187, #208, #224, #225, #248, #300, #302, #311, #317                   |
| Setup, install or packaging code with its own tests                                                                             | #168, #181, #184, #193, #194, #195, #220, #222, #247, #266, #278, #312 |
| Telemetry code                                                                                                                  | #274, #276, #298, #301, #314, #356                                     |
| CLI, state, lease or status code                                                                                                | #212, #284, #309, #327, #350, #363                                     |
| Benchmark or design-benchmark harness code                                                                                      | #323, #329, #360, #362, #373                                           |
| Release-review repairs across runtime, core, Pi and Codex code, with no single instruction behind them                          | #307, #308                                                             |
| One change of 113 files with no single behavior to grade                                                                        | #234                                                                   |

## Tests

`mise run verify` runs the tests of this code, with no network, and never collects. Fake GitHub answers and a temporary Git repository stand in for the real ones.

One test works out the aggregates and fix attributions of the committed baselines again from their rows, and compares the committed overview with a fresh one. A row or number edited by hand fails it.
