# Re-judging round web-4 on web-v4

`web-v3` brought agreement with the maintainer's evaluation of web-4 (`../human/39467981.json`) from 8 to 10 of 20 group cells, and 10 still parted strongly (`../rejudge-web-v3/README.md`). Rubric `web-v4` and prompt `judge-web-v5` were written from those cells: the whole scale, the desktop judged at 1280 px with a sparse view, narrow column or wasted space capped at 300, space empty only at 1440 weighed less, a missing entry transition as one defect of about 100, and comparisons consistent with the scores. The same two committed sites were judged again on 2026-12-21, blind, through the judge kit (`browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18`), with the visions-v1 briefs the round was built from.

- `report.md` and `scores.json`: the judge's pass. `scores.json` is unblinded to the round's run ids; the report keeps the judge's letters (A was HolyAgent).
- `trace/`: the kit's recording, 242 frames (3.4 MiB of the 8 MiB budget). The kit stopped at a time limit after the judge's last flow and was started again with the same labels; no flow was redone.

One mechanical edit was made to `scores.json` after the pass, and none to a score or a line of evidence: the judge had put each note's id (`A1-1`) at the start of `element`; it is now the `id` key.

## Results

| Group mean (five visions) | Person | Judge, web-v2 | Judge, web-v3 | Judge, web-v4 |
| ------------------------- | -----: | ------------: | ------------: | ------------: |
| HolyAgent Look            |    720 |           840 |           830 |           790 |
| HolyAgent Layout          |    460 |           700 |           710 |           500 |
| HolyAgent Adapts          |    840 |           670 |           770 |           750 |
| HolyAgent Feel            |    920 |           820 |           760 |           730 |
| HolyAgent run mean        |    665 |           763 |           764 |           659 |
| Baseline run mean         |      - |           801 |           800 |           755 |

`mise run benchmark -- agreement --round 2026-12-web-4 --rounds <folder holding this pass as the round's judge>`:

```text
2026-12-web-4, davidbasilefilho: 8 of 20 cells agree, 12 part strongly
  holyagent-web-r1 vision 1 Adapts: person 500, judge 700 (person says worse, judge's lead over the other run is +100)
  holyagent-web-r1 vision 2 Layout: person 300, judge 600 (300 points apart)
  holyagent-web-r1 vision 2 Feel: person 1000, judge 700 (300 points apart; person says better, judge's lead over the other run is -100)
  holyagent-web-r1 vision 3 Layout: person 500, judge 800 (300 points apart)
  holyagent-web-r1 vision 3 Feel: person 900, judge 750 (person says better, judge's lead over the other run is -50)
  holyagent-web-r1 vision 4 Look: person 1000, judge 750 (person says better, judge's lead over the other run is -100)
  holyagent-web-r1 vision 4 Layout: person 900, judge 200 (700 points apart; person says better, judge's lead over the other run is -600)
  holyagent-web-r1 vision 4 Adapts: person 1000, judge 500 (500 points apart; person says better, judge's lead over the other run is -200)
  holyagent-web-r1 vision 4 Feel: person 1000, judge 700 (300 points apart; person says better, judge's lead over the other run is -100)
  holyagent-web-r1 vision 5 Look: person 400, judge 800 (400 points apart)
  holyagent-web-r1 vision 5 Layout: person 100, judge 600 (500 points apart)
  holyagent-web-r1 vision 5 Adapts: person 700, judge 850 (person says worse, judge's lead over the other run is +100)
```

## Reading

- Agreement fell from 10 to 8 of 20 cells, so `web-v4` is not an improvement on `web-v3`, though the Layout mean moved to the person's (500 against 460) and the run mean with it.
- The Layout mean moved for the wrong reason. The judge capped vision 4 at 200 for a grid of about 140 px with the right half empty at 1280, where the person gave it 900, and it gave vision 5 600 where the person gave 100 ("wayyy too sparse"). The captures the person rated show what "sparse" meant to him: vision 5 is a single list with tall gaps between its rows, so a screen holds a handful of tasks, while vision 4 packs the whole day into a dense grid beside an empty area. Sparseness is low content density, the space between and around items against their size and how much of the day one screen shows, not empty area beside dense content. An empty band below the content counts ("wasted space below").
- Feel still sits about 200 under the person: the judge still scores the missing entry transition and small interaction defects harder than he does.
- The next version describes Layout by density as above and keeps the rest of `web-v3`'s calibration.
