# Judging round web-10 again on web-v6

The maintainer's evaluation of web-10's second run (`../human/39467981.json`) led to rubric `web-v6` and prompt `judge-web-v8` (docs/maintain/benchmark.md). The same four committed sites were judged again on 2026-12-23, blind, through the judge kit. `judge/` keeps the original pass, on `web-v5`.

- `report.md`, `notes.md` and `scores.json`: the pass on the final text of `web-v6`. `scores.json` is matched to the round's run ids; the report and the notes keep the judge's letters.
- The judge's recording is not committed. At 16 MB it was over its 8 MiB budget.

## Results

| Run mean             | `web-v5` | `web-v6`, first pass | `web-v6`, this pass |
| -------------------- | -------: | -------------------: | ------------------: |
| HolyAgent, both runs |      870 |                  813 |                 865 |
| Baseline, both runs  |      737 |                  725 |                 793 |
| Lead                 |      133 |                   89 |                  72 |

The first pass read an earlier wording. It took 250 points from vision 2 Layout for a band of 130 px, so `web-v6` now says that a short band under a full screen costs about 50, and the round was judged again.

This pass agrees with the maintainer in 18 of 20 cells, and the first one in 19. Two cells part strongly, each by a lead of 50 points in the opposite direction, which is the smallest step a lead can take:

- Vision 2 Layout: the maintainer gives 800 and prefers HolyAgent; the judge gives 800 and puts the baseline 50 higher.
- Vision 3 Look: the maintainer gives 700 and prefers the baseline; the judge gives 900 and puts HolyAgent 50 higher.

The same build moved by up to about 50 points between two passes, so a difference below that between two rounds says little.
