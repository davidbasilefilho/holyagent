# Pilot of the judge kit on round 3

Before `web-4` changes the judge's instrument (docs/benchmark.md, "The judge's browser"), the committed round 3 sites were judged twice more on 2026-12-20, blind and with the same frozen prompt as round 3 (`judge-web-v1`, rubric `web-v1`):

- `kit/`: driven through the browser-use CLI in the kit's Chromium (`browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18`), with its recorded trace in `kit/trace/` (327 frames, 5.2 MiB at the frame cap).
- `control/`: round 3's own method, the judge's own Playwright scripts against its own static servers, with the labels swapped (A was the baseline), so the two passes share nothing but the sites and the prompt.

Each `scores.json` is unblinded to the run ids of round 3; each `report.md` keeps the judge's labels and states its blinding on the first line.

## Results

| Run mean of 1000 | Round 3 (2026-12-16) | Kit | Control |
| ---------------- | -------------------: | --: | ------: |
| HolyAgent        |                  775 | 821 |     809 |
| Baseline         |                  766 | 805 |     790 |
| Gap              |                    9 |  16 |      19 |

| Vision mean | HolyAgent: round 3, kit, control | Baseline: round 3, kit, control |
| ----------- | -------------------------------- | ------------------------------- |
| 1           | 770, 783, 783                    | 757, 786, 760                   |
| 2           | 783, 860, 856                    | 783, 820, 813                   |
| 3           | 793, 840, 840                    | 750, 766, 760                   |
| 4           | 770, 803, 773                    | 800, 836, 843                   |
| 5           | 760, 816, 790                    | 740, 816, 773                   |

## Reading

- The two new passes agree with each other far more than either agrees with round 3: kit and control differ by 12 (HolyAgent) and 15 (Baseline) points on the run means and by 0 to 43 per vision, while both sit 24 to 46 points above round 3, on criteria the browser cannot change as much as on those it can (brief fit, distinctness). The level shift is the judge pass, not the kit: a second judge with round 3's own method moved as far.
- All three passes put HolyAgent ahead by less than round 3's 25-point margin, so the verdict under that rule stays a tie.
- The kit pass found again round 3's leading defects: baseline visions 1, 3 and 5 announce no state change, baseline vision 3's 4 px block controls, touch targets under 44 px, and HolyAgent vision 4's "Mon 14" date that the control also found.
- So the instrument passes as the comparability check, with one rule for later rounds: compare a round's gap and verdict, and per-vision rankings within a round, but not absolute means across rounds, which moved about 30 points between judge passes even with the same method.

## What the trace does and does not hold

The recorder keeps a frame and an event for `goto_url`, `click_at_xy`, `type_text`, `press_key` and the waits. Pointer drag, hover, viewport changes and reduced-motion emulation go through raw `cdp(...)` and leave no frame, so those flows rest on the judge's screenshots and notes. The judge found the CLI slower to drive than its own Playwright (no locators, helpers re-sent on every call, menus that close between calls, no drag helper) and spent about 21 minutes of tool time against the control's 14.
