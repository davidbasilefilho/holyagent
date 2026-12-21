# Re-judging round web-4 on web-v3

The maintainer's evaluation of web-4 (`../human/39467981.json`) agreed with the judge's `web-v2` scores in 8 of 20 group cells, and 12 parted strongly. The judge moved to rubric `web-v3` and prompt `judge-web-v4` (docs/benchmark.md, "When a person and the judge part strongly"), and the same two committed sites were judged again on 2026-12-21: blind, through the judge kit (`browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18`), with the visions-v1 briefs the round was built from.

- `report.md` and `scores.json`: the judge's pass. `scores.json` is unblinded to the round's run ids; the report keeps the judge's letters (A was HolyAgent).
- `trace/`: the kit's recording, 336 frames at the cap (4.27 MiB of the 8 MiB budget).

Two mechanical edits were made to `scores.json` after the pass, and none to a score or a line of evidence: the judge had put each note's id (`A1-1`) at the start of `element` and marked polish with "(optional)" at the end of `note`; they are now the `id` and `optional` keys the schema has. Notes on the 1440 px first view name `widths: [1440]`, which the schema accepts from this change on.

## Results

| Group mean (five visions) | Person | Judge, web-v2 | Judge, web-v3 |
| ------------------------- | -----: | ------------: | ------------: |
| HolyAgent Look            |    720 |           840 |           830 |
| HolyAgent Layout          |    460 |           700 |           710 |
| HolyAgent Adapts          |    840 |           670 |           770 |
| HolyAgent Feel            |    920 |           820 |           760 |
| HolyAgent run mean        |    665 |           763 |           764 |
| Baseline run mean         |      - |           801 |           800 |

`mise run benchmark -- agreement --round 2026-12-web-4 --rounds <folder holding this pass as the round's judge>`:

```text
2026-12-web-4, davidbasilefilho: 10 of 20 cells agree, 10 part strongly
  holyagent-web-r1 vision 2 Layout: person 300, judge 750 (450 points apart; person says worse, judge's lead over the other run is +100)
  holyagent-web-r1 vision 3 Layout: person 500, judge 800 (300 points apart)
  holyagent-web-r1 vision 3 Feel: person 900, judge 750 (person says better, judge's lead over the other run is -150)
  holyagent-web-r1 vision 4 Layout: person 900, judge 600 (300 points apart; person says better, judge's lead over the other run is -150)
  holyagent-web-r1 vision 4 Adapts: person 1000, judge 700 (300 points apart)
  holyagent-web-r1 vision 4 Feel: person 1000, judge 750 (person says better, judge's lead over the other run is -150)
  holyagent-web-r1 vision 5 Look: person 400, judge 850 (450 points apart)
  holyagent-web-r1 vision 5 Layout: person 100, judge 750 (650 points apart)
  holyagent-web-r1 vision 5 Adapts: person 700, judge 800 (person says worse, judge's lead over the other run is +100)
  holyagent-web-r1 vision 5 Feel: person 1000, judge 750 (person says better, judge's lead over the other run is -150)
```

## Reading

- Agreement rose from 8 to 10 of 20 cells and Adapts moved toward the person, but the judge still parts strongly, so the judge is re-evaluated again.
- Layout is still the widest gap: the person gave vision 5 100 ("wayyy too sparse") and vision 2 300, where the judge gave 750 for both despite naming the empty space. A sparse or half-empty desktop view needs a lower ceiling than `web-v3` gives it.
- Feel parted the other way: the judge now marks HolyAgent down for its missing entry transition (only vision 2 has one) and puts the baseline ahead, while the person rates HolyAgent's Feel 900 to 1000 even though he noted the missing transition. The transition weighs less for him than how the controls respond.
- Vision 4 is the one HolyAgent vision the person rated near the top on Layout, Adapts and Feel; the judge scored it lowest of HolyAgent's.
