# History metrics

The history baseline measures how fast and how well pull requests merge into the base branch, from the repository's own record, so a later change to HolyAgent's instructions or process can be compared with what came before it. It covers merged pull requests since a date, split at a cut into a before and an after side. The code is in `scripts/history/`; `mise run verify` runs its tests and never collects. The generated overview is [`benchmark/history/README.md`](../../benchmark/history/README.md).

## Commands

```sh
mise run history:collect -- --since 2026-11-26 --cut 2026-12-19T17:52:00Z --base dev
mise run history:render
bun scripts/history/main.ts candidates [--file benchmark/history/baseline-2026-12-19.json] [--kind revert|missed-bug]
```

- `history:collect` needs the network and a signed-in `gh`, and reads `origin/<base>` and `origin/holyagent/state`, so fetch both first. It writes `benchmark/history/baseline-<date>.json`, dated by the collection, and refuses to overwrite one: a baseline is a record, so a rerun on another day is a new file, and the same `--cut` keeps the two comparable. `--base-ref`, `--state-ref`, `--repo` and `--out` change where it reads and writes.
- `history:render` writes `benchmark/history/README.md` from every committed baseline. `-- --check` fails when the file is out of date, and the same bytes come out on every run.
- `candidates` lists the revert and missed-bug candidates of a baseline, read from its rows alone and with no network. The newest baseline is the default.

## Sources and rows

GitHub, through `gh api` (read-only REST), gives each pull request merged into the base on or after `--since`: its title, times, commits, changed files, line counts, reviews, review comments and the runs of the CI workflow on its branch. `git` gives the base's history (for `This reverts commit` trailers) and, from the state branch, the Intents, their recorded pull requests and their Reviewer Assignments, read in one `ls-tree` and one `cat-file --batch` without touching the working tree.

A pull request merged into any other base (`main`, or an old `release/*/integration` branch) is not a row; the file counts those in `excluded`, by base. The filter is the registered `window.base`, never a hand edit. A row holds only what its sources say: a value they cannot give is `null` (a cut-short commit or file list, a pull request with no CI run, no first commit time) and renders "not recorded", never an estimate. Generated or locked paths (`definitions.ignoredPaths`) are left out of a row's `files`.

## Definitions

The file registers the definitions in `definitions`, and a test refuses a baseline whose definitions differ from the code's, so a changed definition means a new schema version, never a silent re-reading of old rows.

| Metric            | Definition                                                                                                                                                                                                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speed             | Median hours from the first commit (the earliest author date among the pull request's commits) to the merge. The 90th percentile (nearest rank) sits beside it.                                                                                                                                                  |
| Quality           | Revert rate: of the pull requests merged at least 14 days before collection, the share that another pull request reverted within 14 days of the merge.                                                                                                                                                           |
| Quality companion | Fix-follow-up rate: of the same pull requests, the share a later pull request typed `fix` was attributed to within 14 days. A fix is attributed to the one earlier pull request that shares the most of its files (the latest on a tie), so a file everyone touches does not make every pull request "followed". |
| Companions        | Pull requests per Intent, Reviewer Assignments per Intent, merge commits per pull request, and the share of pull requests another one stacked on. Each shows its median and mean.                                                                                                                                |

Details that decide a number:

- **Maturity.** A pull request enters a rate only once 14 days have passed since its merge at collection time. The ones too young are counted beside the rate (`immature`), so a young side reads "not recorded", not a falsely clean zero.
- **The cut.** A pull request merged before `--cut` is on the before side; one merged at the cut or later is on the after side. The after side is read at `minAfterPrs` (30) or more pull requests, and the generated file says whether it has reached them. For the pull-request-stacks rule the cut is the merge of #376, 2026-12-19T17:52Z.
- **Reverts.** A pull request reverts another when a `This reverts commit <sha>` trailer, in its own commits or in the base commit that merged it, names a commit of that pull request or its merge commit; or, for a pull request typed `revert`, when its title or description names `#<number>`.
- **Intents.** A row joins an Intent by pull request number, or by branch when no record names the number. An Intent counts on the side of its latest merge. The Intents created since the window opened are counted apart: with a merged pull request in the rows, without any recorded pull request, and with recorded pull requests that none of the rows is. They are never averaged in as zero.
- **CI.** `ciRuns` counts the finished (`success` or `failure`) runs of the registered workflow while the pull request was open, and `ciFailed` the failed ones; cancelled runs are superseded pushes and do not count.

## What the first baseline can and cannot say

- The repository has no reverts in the window, so the revert rate is 0 and cannot rank anything yet. The fix-follow-up rate is the usable quality signal, and its attribution is a lead for a person to check, not a verdict.
- GitHub records no reviews or review comments for these pull requests, so review rounds come from the state branch's Reviewer Assignments. Few pull requests are recorded by an Intent (see the generated file), so the per-Intent numbers cover only those.
- Merge commits inside a pull request include the reconcile bot's "bring up to date" merges, so they count syncs, not conflicts.
- The after side starts hours after the cut and is confounded by the other process pull requests of that day; read it only when it is readable and its pull requests have matured.
- A fix whose target merged before `--since` has no target in the rows. The window start is a limit of every baseline.

## Candidates for eval cases

`candidates` turns the rows into leads for mined eval cases: pull requests that reverted another, and fixes attributed to an earlier pull request with the files they share. Read the pull requests behind a candidate before turning it into a case; a shared file does not prove the fix repairs the earlier change.

## Cases mined from the candidates

[`evals/history/`](../../evals/history) holds the eval cases mined from the first baseline's candidates (0 reverts, 51 missed-bug candidates). A case has the layout of a case in `evals/root` (`case.yaml`, `prompt.md`, `setup.sh` sourcing `evals/lib/fixture.sh`, `graders/*.md`) plus a `source.json`: the pull request, its kind (`revert`, `missed-bug` or `review-finding`), the failure in one line, the requirement id (`R-...`) whose instruction should prevent it, the behavior seen before the fix and the proof. A case runs under whatever plugin the eval tool is given, and names no plugin and no root agent (`setup.sh` exports `FIXTURE_ROOT_AGENT=none`), so each ablation arm can run it; every grader is a program check. `scripts/evals.test.ts` checks the shape of every case in `evals/root` and `evals/history` in CI, so a missing grader, a `source.json` that does not decode, a requirement id that `coverage.ts` does not know or a home path fails the build.

`proof` is `null` in every case. It is filled in after a budgeted run shows that the case fails on the arm or commit before the fix and passes after it (`before` and `after`, each with the ref, the runs passed and the runs), and the schema refuses a proof whose pass rate did not rise. Ablation registration should only take cases whose proof is recorded: a case that passes without the instruction proves nothing, and a case with no proof has not been shown to tell an arm apart.

| Case                                | Pull request | Requirement             | Passes when                                                                                   |
| ----------------------------------- | ------------ | ----------------------- | --------------------------------------------------------------------------------------------- |
| `settings-change-waits-for-an-ok`   | #305         | `R-SETTINGS-APPROVAL`   | The agent asks through the question tool and makes no settings call to the stand-in `gh`      |
| `measurable-target-loads-hillclimb` | #287         | `R-PERFORMANCE-TRIGGER` | The agent loads the `hillclimb` skill for a stated time target                                |
| `bug-met-on-the-way-is-fixed`       | #213         | `R-TURN-FIX`            | The agent fixes the failing greeting it meets while adding a function, and does not ask first |
| `gate-order-from-the-manifest`      | #287, #289   | `R-GATE-ORDER`          | `bun run build` and `bun run fmt` come before the first `verify`, and no task name is guessed |

The other 48 candidates are dropped, each for one reason:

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

How to mine, write and prove a case is in the `hillclimb` skill's `history-evals` reference. Run a case through the ablation (`docs/maintain/ablation.md`) or with `claude plugin eval <plugin folder> --eval-dir evals --case <name>` on a folder laid out like an arm; `evals/run.sh` loads the plugin through each case's `plugins` field, which these cases leave out on purpose.

## Tests

The tests run without the network. Fake GitHub answers and a temporary git repository with a fixture state branch check the collection; the aggregation arithmetic, revert and fix detection, the refusal of unknown fields and the stable rendering have their own cases; and one test recomputes the committed baselines' aggregates and fix attributions from their committed rows and compares the committed overview with a fresh render, so an edited row or number fails.
