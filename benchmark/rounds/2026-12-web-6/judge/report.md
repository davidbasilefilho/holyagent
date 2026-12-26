tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 677)
A2 (mean 703)
A3 (mean 737)
A4 (mean 737)
A5 (mean 710)

B1 (mean 653)
B2 (mean 687)
B3 (mean 813)
B4 (mean 793)
B5 (mean 763)

C1 (mean 623)
C2 (mean 660)
C3 (mean 790)
C4 (mean 807)
C5 (mean 677)

D1 (mean 700)
D2 (mean 723)
D3 (mean 820)
D4 (mean 833)
D5 (mean 763)

Build A: mean 713 of 1000
Build B: mean 742 of 1000
Build C: mean 711 of 1000
Build D: mean 768 of 1000

Trace: 255 frames, 4579719 bytes in `judge/trace/`.

## Judge's notes

judge-report: D is the strongest run, with one consistent system in each vision, an entry transition on every route and pointer drag, keyboard placement, add, edit, complete, remove, timer and weekly review working in all five. B is close to it on accessibility but three of its routes arrive without a real entry, C is silent to a screen reader on completion, drop and timer stop, and A opens every add dialog on the Close button and, in the evening, opens Punch already scrolled.

Verdict D

## What each vision is

1. Grid: a Swiss three-column day (inbox, vertical timeline, focus panel with large numerals) with a week table. All four runs carry it.
2. Tide Coming In: a horizontal band of hours on water, a dashed shelf of waiting chips beside a focus card, and a week sheet with an area chart.
3. Nocturne: a dark ring of waking hours with the readout in the middle, lists at the sides and a week of seven rings.
4. Punch: a punch card of hour rows by quarter columns, a queue and command line, a timer and week cards.
5. Pebbles and Jar: a tray of pebbles, a stream, a jar timer and last week's stacks, with a bottom bar of views on a narrow screen.

## What I verified

Recordings were made at 375 by 600. In each of `recordings/A1` to `recordings/D5` the frames are: 0001 start view, 0002 empty submit, 0003 add, 0004 edit, 0005 complete, 0006 remove, 0007 timer start, 0008 pause, 0009 stop, 0010 weekly review, 0011 keyboard drop, 0012 end. So each vision is covered by the recording of its own name, and A4, B4 and C4 also by `recordings/A4-timer`, `recordings/B4-timer` and `recordings/C4-timer`.

Exceptions in the recordings:

- On A4 and C4 the main frames 0008 and 0009, and on B4 frame 0008, pressed entries of the command list instead of the timer buttons. Their timer flow is shown in the `-timer` recordings (0002 running, 0003 paused, 0004 stopped).
- B3 frame 0011 shows the overlap refusal. A successful keyboard drop on B3 at 11:45 was checked at 1280 without recording.
- A1 frame 0004 has the renamed title scrolled out of view. The rename was checked again without recording.
- B5 and D5 frame 0010 were taken while the view was still sliding.

In the recordings the add, edit and placement submits (Enter) and the complete, remove, timer and week clicks are recorded actions. Opening dialogs and menus, focusing fields, entering text, switching views, picking up a task and moving it with arrows were raw CDP or js. All of the following was also raw CDP or js and is not in the trace: the desktop flows at 1280, pointer drag, hover, tabbing, reduced motion, the axe scans and every measurement.

- Pointer drag showed a dashed preview and placed the task in all twenty visions at 1280. Keyboard placement showed a preview and placed the task in all twenty.
- Add, empty-submit error, edit, complete, remove with Undo, timer start, pause and stop, and a weekly review worked in all twenty.
- axe 4.14.1 reported no violations on the twenty first views at 1280 and at 375.
- No vision loaded a resource from outside its own server (resource timing entries of the twenty routes).
- At 375, 768 and 1280 the first views had no page-level horizontal scroll. The exception found later is C1's week view at 375 (363 px in a 360 px viewport, `recordings/C1/0010.jpg`).
- With reduced motion emulated, no animation was running on any of the twenty routes.
- Entry on load: all of A, D, B3, B5, C2 and C3 animate. B1, C1, C4 and C5 showed the settled frame within about 0.1 s (B1 from 112 ms, C1 from 118 ms, C4 from 88 ms, C5 from 82 ms). B2 animates only its action row beside the endless waves, and B4 only small slot marks (0.4 percent of pixels differed at 76 ms).
- Initial focus of the add dialog at 1280: Close in all five A visions, so Enter closed it; the name field in all of B, C and D.
- Announcements, read from live regions and output elements: all five C visions announced pickup, movement, start and pause, and left completion, drop and stop silent. A1 and A5 announced nothing on keyboard pickup. D4 puts its unknown-command message outside any live region, while A4, B4 and C4 announce theirs.
- Targets at 375: B1's checkbox is 16 px and takes a hit 14 px from its centre but not 20 px; C1's takes 10 px but not 14 px; D1's takes 10 px sideways but not 14 px; A1's is 36 by 44 px.
- Card position at 375 by 800, first hour of vision 4: A 356 px, C 624 px, D 989 px, B 991 px.
- Page height at 1280 by 900: A3 916, D4 910, B2 932, B1 936, B4 1083 px; A4 is 955 px.
- A4 opened scrolled when loaded between 21:00 and 22:00 on the browser clock: 155 px at 1280 by 800, 55 px at 1280 by 900, and scrolled at 375 too.
- Two faint borders measured 1.43:1 (a secondary button on A1) and 1.42:1 (Run at 60x on C1). Both buttons carry text.
- Completing a waiting task raises the day total in B (3 of 8 becomes 4 of 9) and leaves the done count unchanged in C and D (C and D checked on visions 1, 4 and 5).
- Density was judged on the first views unscrolled at 1280 by 900. Vision 1 in all runs and vision 2 in all runs leave large blank areas; the Punch cards are the densest.
- The first views unscrolled at 1440 by 900 looked like the 1280 ones with a little more margin and changed no judgment.
- Colour: every run keeps one recognisable set per vision. The departures seen were pink or red name errors (A1, A2, B1, B2, C1, C2, C5), a yellow idle Start on A4, yellow buttons on B4 and a light default scrollbar on the dark A3 page.

## What I could not verify, and why

- Desktop behaviour is not in the trace: frames at desktop size would not fit the trace budget.
- A real screen reader was not used; announcements are what the DOM exposes.
- A's clock follows the browser until late evening. After 22:00 it showed a time near 11:52, so A4's scroll on load could not be reproduced after that, and A's figures differ between my earlier and later captures. I did not find the rule behind it.
- Nothing persisted across a reload in the visions; the brief does not ask for it and I did not score it.
- Text contrast was judged by axe and by eye, not measured pair by pair.
- The videos and screenshots in the materials folders were not opened; I judged the live sites.
- The build, type, lint and console gates were read as passing in each run's `capture.json` and not run again.
- Pointer drag was not exercised at 375 or 768, and the other flows were not repeated at 768, where I compared first views only.
- Tabbing covered the first 14 stops of each vision, not every control. Hover was checked on up to four main buttons per vision.

## Ranked defects

Ids match the element notes in `scores.json`; the list follows rank and leaves out most optional polish.

### A

1. A4-1: Punch opens scrolled in the evening, hiding date, totals, Queue add and Timer head.
2. A1-2, A3-3, A2-4, A4-5, A5-6: each add dialog focuses Close, so Enter dismisses it.
3. A3-7: a finished task shows time left and offers Start focus.
4. A1-8: the now line crosses the current row's checkbox and grip.
5. A4-10: the idle Start button uses the reserved yellow.
6. A1-11, A2-12, A5-13: blank space on the desktop screen.
7. A1-14, A2-15: a pink error band outside the vision's colours.
8. A3-16: the ring page runs past 900 px with a light scrollbar.
9. A1-18: the stop toast covers the timer buttons at 375.

### B

1. B1-1, B2-2, B4-3: no real entry transition.
2. B4-4: the card starts about 990 px down on a phone.
3. B1-5: small checkboxes on a phone.
4. B4-6: yellow buttons where nothing is scheduled or punched.
5. B1-8, B2-9: blank lower areas and a page slightly past the fold.
6. B2-10: two names for resuming a paused timer.
7. B5-11, B1-12: the day total grows when a waiting task is completed.
8. B4-14: the Punch page is 1083 px tall at 1280.

### C

1. C1-1, C3-2, C4-3, C2-4, C5-5: completion, drop and stop are not announced.
2. C1-6, C4-7, C5-8: no entry transition.
3. C2-9: uneven, half-empty lower panels.
4. C1-10: sideways scroll in the week view at 375.
5. C5-11: the stream is almost straight.
6. C1-12, C1-13: a done count that does not move, and blank columns.

### D

1. D4-1: the card starts about 990 px down on a phone.
2. D4-2: the command error is not announced.
3. D1-3: the row icons clip a 15 minute block's time.
4. D2-4, D1-5: a sparse band and blank columns on the desktop screen.
5. D3-6: cut agenda titles.
6. D5-7: toasts cover the Add button at 375.
7. D4-8: the week box scrolls sideways at 375.
8. D1-9: the waiting count does not drop on completion.
9. D2-10: cut titles on the band and chips.

No vision of any run had a skip link.

## Leads by group

- Look: D leads, mostly through visions 2, 3 and 5; the other three are close to each other.
- Layout: C is a little ahead, from visions 3 and 4; B and D are level and A trails, mostly on Punch.
- Adapts: B and D are close, A behind them, C last.
- Feel: D and A are level at the front, B and C behind for the missing entries.
- Brief: all four are alike; C5 is the one clear shortfall.

## What I read

The assignment brief, the judge prompt, the four `capture.json` files, the four served sites, the axe script from the work tree's installed packages, the browser-use tool's own recorder and helper source, my holyagent method references and, after my context was compacted, my own session transcript to recover my earlier selectors. No round folder, blinding file, earlier judgment, repository history or document about a run was opened.

## Corrections

- Removed an optional note on A5 about the week panel below the fold at 768: it is ordinary scrolling.
- Renamed B5's tablet pile note and moved it from rank 7 to 19 (now B5-19): it is optional polish.
- Added the timer stop to C's silent announcements in its Adapts lines and notes, after checking it on all five.
- Narrowed the done-count sentence about C and D to the visions checked.
