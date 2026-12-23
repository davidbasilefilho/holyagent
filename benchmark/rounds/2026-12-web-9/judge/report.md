tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 820)
A2 (mean 860)
A3 (mean 877)
A4 (mean 813)
A5 (mean 850)

B1 (mean 880)
B2 (mean 860)
B3 (mean 860)
B4 (mean 880)
B5 (mean 880)

C1 (mean 787)
C2 (mean 787)
C3 (mean 880)
C4 (mean 740)
C5 (mean 740)

D1 (mean 720)
D2 (mean 807)
D3 (mean 773)
D4 (mean 853)
D5 (mean 853)

Build A: mean 844 of 1000
Build B: mean 872 of 1000
Build C: mean 787 of 1000
Build D: mean 801 of 1000

Trace: 385 frames, 7044491 bytes in `judge/trace/`.

## Judge's notes

judge-report: Run B is the strongest of the four, with full, dense desktop screens, a load transition on all five routes and only contained defects. Run A follows it closely, losing on the Grid column overflow and the Punch card, while C and D trail on layout and on routes that load with no entry transition.

Verdict B

## What each vision is

1. Grid: a Swiss page with inbox, day timeline and focus column under a large date, and a table week. A, B, C and D all build it in white, black and one blue.
2. Tide Coming In: a river band of task blocks, a shelf or bank of chips, a filling focus card and a side sheet with a swell chart. All four build it in seafoam and teal with a soft serif.
3. Nocturne: a 24 hour ring on indigo with a waiting list, agenda and details, and seven small rings for the week.
4. Punch: a quarter-hour punch card matrix with queue, commands, timer and week cards, in black, white and yellow.
5. Pebbles and Jar: sized pebbles, a winding stream, a jar timer and last week's stacks, on lilac with plum.

## What I verified

Setup. The browser timezone was set to Asia/Yangon by CDP before the first navigation; the page reported Asia/Rangoon at hour 12. The apps run their own demo clock (about 10:24 to 10:42), and C shows a fixed Friday 9 October while A, B and D show Wednesday 23 December.

Read for this judging: the Assignment brief, the judge prompt, the four materials folders' file lists and capture.json files, the trace settings file in judge/trace, browser-use's own recorder and helper source, and the general method files my harness loads for reviews. The repository's AGENTS.md was in my context from the start. I also located an axe script among the installed packages and did not use it. I read nothing that names a run or condition and no earlier judgment, and I did not open the materials' screenshots or videos; every image judged is my own.

Recorded flows through browser-use at 1280x800 (empty submit, add, edit, complete, remove, timer start, pause, stop, week view). Pause showed a Resume control in the frame listed under Paused.

| Vision | Recording | Empty submit | Paused |
| --- | --- | --- | --- |
| A1 | recordings/A1 | 0003 | 0014 |
| A2 | recordings/A2 | 0003 | 0016 |
| A3 | recordings/A3 | 0003 | 0015 |
| A4 | recordings/A4 | 0003 | 0015 |
| A5 | recordings/A5 | 0003 | 0015 |
| B1 | recordings/B1 | 0003 | 0015 |
| B2 | recordings/B2 | 0003 | 0015 |
| B3 | recordings/B3 | 0003 | 0015 |
| B4 | recordings/B4, B4-timer, B4-pause | B4/0003 | B4-pause/0004 |
| B5 | recordings/B5 | 0003 | 0016 |
| C1 | recordings/C1 | 0007 | 0020 |
| C2 | recordings/C2 | 0003 | 0015 |
| C3 | recordings/C3 | 0003 | 0016 |
| C4 | recordings/C4 | 0003 | 0015 |
| C5 | recordings/C5 | 0003 | 0016 |
| D1 | recordings/D1 | 0003 | 0015 |
| D2 | recordings/D2 | 0003 | 0017 |
| D3 | recordings/D3 | 0003 | 0015 |
| D4 | recordings/D4 | 0003 | 0015 |
| D5 | recordings/D5 | 0003 | 0017 |

In recordings/B4 the Pause and Stop clicks hit the command examples of the same name, so B4-timer and B4-pause repeat them on the real buttons.

Done by raw CDP or page script, so not recorded in the trace (all 20 visions unless said):

- Navigation and viewports 1280x900, 1440x900, 768x1024 and 375x812. No page had horizontal page scroll. At 1280x900 the page was taller than the screen only for C2 (934 px), C4 (1225 px) and D4 (977 px).
- Desktop view: density and space were judged on the unscrolled 1280x900 first view, with 1440x900 as the second check. At 1440x900 the layouts held as at 1280, and D1 showed the same column scrollbar listed below.
- Design systems: every vision has its own palette and type rather than a default one. Stray chrome or colour seen: a native scrollbar under the C2 river and on the dark C3 page, and a second pale yellow on the A4 card.
- Load transition, from the page's animation list after a reload. A1 200 ms fade, A2 700 ms rise, A3 1100 ms arc draw, A4 160 to 200 ms steps, A5 640 ms drops; B1 200 ms fade, B2 500 ms rise, B3 700 ms draw, B4 120 to 160 ms steps, B5 520 ms drops; C3 600 to 1000 ms draw and fade, C4 visibility steps within 100 ms; D3 520 to 1300 ms draw and fade, D4 120 to 160 ms steps, D5 760 ms settle. C1, C2, C5, D1 and D2 ran no entry animation: only the now marker or ambient water moved, or nothing.
- Reduced motion: after a reload with it emulated, the animation list was empty in every vision.
- Pointer drag of a waiting task: a preview showed mid-drag and the task landed in all 20.
- Keyboard placement: a task was placed or refused with a live-region message in all 20. A3, B3, C3 and D3 each refused an overlapping slot in words.
- Tab, 30 presses per vision: no skip link among the first stops; focus was visible, including A5's stream pebbles, where the ring is drawn on a child (checked by screenshot).
- Hover: the primary buttons changed on hover; D5 was confirmed by pixel difference.
- Ring turn: selecting a late task turned it to the top in A3, B3, C3 and D3.
- Targets at 1280 under 24 px tall: A1 Book the train block 498x15, A1 Jump to now 83x20 and clock switch 62x20, B1 stand-up 510x14, B5 stand-up 260x22, D1 stand-up 434x22.
- Vision 1 column overflow (scroll width against box width): A1 296/288 at 1280, 336/328 at 1440, 205/197 at 768, 351/343 at 375; B1 none; C1 366/363 at 1280x800 and none at 1280x900; D1 269/266 at 1280x800, 309/306 at 1440 and none at 1280x900.
- C4 timer: the page text holds 47:52 and the screen draws 47 52.
- Focus after keyboard placement in C4 was the page body. Focus after Stop fell to the body in D1 to D5.
- A first view at 375 in every vision, and a tap on a scheduled task where one was found.

Read in capture.json and not rechecked: build, typecheck, lint, console, axe and visions gates pass in all four runs, targets pass at 375, and A4 has a moderate axe region finding on its command field. No other axe violation is listed.

## What could not be verified

- Contrast ratios and axe: I ran neither; contrast rests on the axe result in capture.json and on looking.
- Screen reader: none was run; only live-region text was read.
- Pointer-drag announcements were not captured for every vision; the announcement claim above is for keyboard placement.
- Touch: 375 was viewed with a mouse, without touch emulation.
- The full add to week flows were not repeated at 768 or 375.
- No timer was run to completion, and the 60x preview switches were not used.
- Frame rate and jank were not measured.
- Other hours of the day were not judged.

## Ranked defects

Run A

1. A1-1: focus column wider than its box at every width, with a scrollbar over the totals.
2. A4-2: card gridlines cross task names, one is truncated and one sits on the wrong row.
3. A5-3: large empty panel areas and a selection card over the stream.
4. A4-4: a second pale yellow and hollow marks that read as missing glyphs.
5. A4-5: remove toast over Move and To queue.
6. A2-6: remove toast over the date heading.
7. A2-7 (optional): empty bank box and a truncated title.
8. A3-8 (optional): empty bands above and below the ring.
9. A1-9 (optional): 15 px task block.
10. A4-10 (optional): axe region finding, read in capture.json.
11. A1-11 (optional): no skip link in any vision.

Run B

1. B4-1: multi-row tasks repeat their truncated names.
2. B3-2: toasts cover content.
3. B2-3: focus and band jump to the morning after Remove.
4. B2-4: empty bank box, a label outside its block and toasts over the card.
5. B1-5 (optional): 14 px task block.
6. B3-6 (optional): the running sweep reads as a stray arc.
7. B5-7: the action popover covers the header at 375.
8. B3-8 (optional): tiny ring labels at 375.
9. B1-9 (optional): no skip link in any vision.

Run C

1. C4-1: the timer draws no colon.
2. C4-2: a 1225 px page with the card pushed far down.
3. C5-3: the zigzag stream makes the hours hard to follow.
4. C1-4: no entry transition.
5. C2-5: no entry transition.
6. C5-6: no entry transition.
7. C2-7: page scrolls at 1280x900 and a native scrollbar sits under the river.
8. C1-8: focus column scrolls at 1280x800.
9. C4-9: focus lost after keyboard placement.
10. C4-10 (optional): focus ring over the error text.
11. C3-11 (optional): white scrollbar on indigo.
12. C1-12 (optional): fixed date.

Run D

1. D1-1: the date head takes a quarter of the screen.
2. D3-2: discs and arcs overlap on the ring.
3. D1-3: focus falls to the body after Stop in all five.
4. D2-4: no entry transition.
5. D1-5: no entry transition.
6. D4-6: card cut at 1280x900 and unnamed continuation rows.
7. D2-7: a title broken into three lines and a toast over the timer line.
8. D5-8 (optional): menu dots over pebbles.
9. D1-9 (optional): no skip link in any vision.

## Corrections

- The sentence on Pause now points to the Paused column of the table, which is what it meant.
- The 375 bullet now says a task was tapped only where one was found, not in every vision.
- In scores.json the C1 layout line and note now say only Remove falls below the fold, not Edit too; the D4 line now says the truncated title is an added task's, and the D5 motion line names the jar pebbles.
