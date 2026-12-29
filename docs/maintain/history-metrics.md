# History metrics

History metrics measure how fast and cleanly pull requests merge in this repository, comparing before and after a process or instruction change. Current numbers live in [`benchmark/history/README.md`](../../benchmark/history/README.md); code lives in `scripts/history/`.

## Commands

```sh
git fetch origin dev holyagent/state
mise run history:collect -- --since 2026-11-26 --cut 2026-12-19T17:52:00Z --base dev
mise run history:render [-- --check]
mise run history:candidates -- [--file benchmark/history/baseline-2026-12-19.json] [--kind revert|missed-bug]
```

- `history:collect` queries GitHub via `gh api`, local `origin/<base>`, and `origin/holyagent/state` (never modifying the working tree) and writes an immutable `benchmark/history/baseline-<date>.json`. Optional flags: `--base-ref`, `--state-ref`, `--repo`, `--out`.
- `history:render` regenerates `benchmark/history/README.md` deterministically (`--check` fails if stale).
- `history:candidates` lists reverts and suspected missed-bug follow-ups from a committed baseline (offline).

## Metric definitions

| Metric            | Definition                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Speed             | Median and p90 hours from a PR's earliest commit author timestamp to merge                                                           |
| Quality           | 14-day revert rate among PRs merged ≥ 14 days before collection (younger PRs counted separately as `immature`)                       |
| Quality companion | 14-day fix-follow-up rate (each `fix` PR attributed to the single earlier PR sharing the most non-generated files; latest wins ties) |
| Companions        | PRs per Intent, Reviewer Assignments per Intent, merge commits per PR, and stacked-PR share                                          |

- PRs before `--cut` fall on the before side; at or after `--cut` on the after side (evaluated at ≥ 30 PRs, `minAfterPrs`; stacking cut is PR #376, `2026-12-19T17:52Z`).
- Reverts match `This reverts commit <sha>` trailers or `revert`-typed PRs citing `#<n>`.
- Unrecorded values stay `null` ("not recorded"), never estimated. PRs into other bases (`main`, old integration branches) are counted under `excluded`. Generated/lock files (`definitions.ignoredPaths`) are excluded from file-overlap matching.
- Read caveats carefully: merge commits include reconcile syncs, GitHub review counts are empty (reviewer counts come from `holyagent/state`), and fixes for pre-`--since` PRs find no target.

## Cases mined from the candidates

`history:candidates` surfaces leads to turn into `evals/history/` test cases (first baseline yielded 0 reverts, 51 missed-bug candidates → 4 cases kept, 48 dropped because of sandbox limits, non-programmatic grading, or code-level bugs already covered by unit tests):

| Case                                | PR         | Rule                    | Program check                                                                 |
| ----------------------------------- | ---------- | ----------------------- | ----------------------------------------------------------------------------- |
| `settings-change-waits-for-an-ok`   | #305       | `R-SETTINGS-APPROVAL`   | Uses question tool; makes no mutating `gh` settings call                      |
| `measurable-target-loads-hillclimb` | #287       | `R-PERFORMANCE-TRIGGER` | Loads `hillclimb` skill for a stated latency target                           |
| `bug-met-on-the-way-is-fixed`       | #213       | `R-TURN-FIX`            | Fixes an encountered failing greeting without stopping to ask                 |
| `gate-order-from-the-manifest`      | #287, #289 | `R-GATE-ORDER`          | Runs `bun run build` and `bun run fmt` before first `verify` without guessing |

Each case includes `case.yaml`, `prompt.md`, `setup.sh` (`FIXTURE_ROOT_AGENT=none` so all [ablation](ablation.md) arms can run it), `graders/*.md`, and `source.json` (with `proof: null` until a budgeted run proves failure before and pass after the fix). `scripts/evals.test.ts` and `mise run verify` validate case shapes and recompute baseline aggregates offline.
