tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 633)
A2 (mean 637)
A3 (mean 697)
A4 (mean 603)
A5 (mean 717)

B1 (mean 837)
B2 (mean 813)
B3 (mean 860)
B4 (mean 860)
B5 (mean 840)

C1 (mean 810)
C2 (mean 757)
C3 (mean 790)
C4 (mean 767)
C5 (mean 797)

D1 (mean 707)
D2 (mean 733)
D3 (mean 730)
D4 (mean 700)
D5 (mean 823)

Build A: mean 657 of 1000
Build B: mean 842 of 1000
Build C: mean 784 of 1000
Build D: mean 739 of 1000

Trace: 490 frames, 9135294 bytes in `judge/trace/`.

## Judge's notes

judge-report: B is the strongest of the four runs, because its phone views keep each part close at hand, its desktop screens fit the task without page scroll and its actions are icon and label buttons near the item. C follows with menus at the item and good phone views, D has the richest look but long phone pages and two routes with no entry transition, and A is last, with actions as plain text, the tallest pages and three routes with no entry transition.

Verdict B

B leads or ties every other run in Layout, Adapts, Feel and Brief on all five visions. C matches it in Feel on visions 1 and 4, and D matches it in Feel on vision 4 and in Layout on vision 5. In Look, D leads B on visions 2 and 5 and the two match on visions 1 and 3. Between C and D, C is ahead in Adapts on all five visions and in Layout on visions 1, 3 and 4, and D is ahead in Look on visions 2, 3 and 5.

## What each vision is

1. Grid: a white Swiss page with an inbox, a vertical timeline, a focus panel with large numerals and a week table with a bar in each row.
2. Tide: the day as a sideways band of water, waiting tasks on a shelf, a timer that fills with water and a week drawn as a swell.
3. Nocturne: the day as a dark ring with the timer in its centre, an agenda beside it and a week of small rings.
4. Punch: an hour by quarter card in black and yellow, with a command line, punched slots and a week of small cards.
5. Pebbles and Jar: tasks as pebbles on a winding stream, a jar as the timer and a week of pebble stacks.

All four runs built all five. The clocks differ: A and D always show 10:42, B shows the real time, and C shows 11:35 at night with a line that says so and the real time from 06:00.

## What I verified

Page heights at 1280 by 900:

- A: vision 2 is 934 px, vision 4 is 1225 px, the others fit. Dropping one more task in vision 3 makes that page scroll too.
- B: all five fit in 900 px.
- C: vision 3 is 901 px, which is enough for a white scroll bar on the dark page (`recordings/evidence/0022.jpg`). The others fit.
- D: vision 4 is 977 px (`recordings/evidence/0032.jpg`). The others fit.

Page heights at 375 by 812, visions 1 to 5:

- A: 812, 1525, 1712, 2768 and 1264 px.
- B: 812, 1126, 812, 812 and 812 px.
- C: 812, 1489, 984, 1387 and 913 px.
- D: 812, 1566, 1623, 2333 and 812 px.

No page scrolled sideways at 375, 768, 1280 or 1440 px, after a sideways swipe, or while a task was dragged to the lower right corner at 1280 px.

Entry transition, by listing the running animations in the first 1.5 seconds after a reload:

- A: none in vision 1, only endless waves or ripples in visions 2 and 5, arcs drawn over 1000 ms in vision 3, slots snapping in on vision 4.
- B: 220 ms in vision 1, 700 ms in vision 2, 900 ms in vision 3, 150 ms steps in vision 4, 640 to 760 ms in vision 5.
- C: 200 ms in vision 1, 500 ms in vision 2, 900 ms in vision 3, snaps in vision 4, 700 to 800 ms in vision 5.
- D: none in vision 1, only endless waves in vision 2, 1300 ms in vision 3, 160 ms steps in vision 4, 620 to 760 ms in vision 5.

With reduced motion no animation ran on any of the twenty routes.

Contrast, computed from the text and background colours on each first view at 1280 and 375 px: enabled small text is at least 5.3:1 in A, 4.66:1 in B, 5.35:1 in C and 5.6:1 in D. The large grey month in B's vision 1 is 4.15:1. Only the disabled Stop buttons of C fall lower, down to 2.71:1. The smallest type is 12 px in every run.

Flows, used on every vision of every run at 1280 px:

- An empty add is refused with a message and the focus stays in the field. A filled one adds the task and announces it.
- A pointer drag shows a dashed place, a taken place is refused by the name of the task that holds it, and a free place takes the task. I dropped tasks on both kinds of place.
- Placing by keyboard works with the arrow keys and Enter, and has Earlier, Later and Cancel buttons.
- Start, pause and stop work and are announced. Done, edit and remove work, and remove offers Undo.
- Commands in vision 4: `add Zz swim 45m at 17:00` is accepted by all four, and an unknown command gets a helpful line.

Selected tasks at 1280 px:

- A's vision 1 lists the actions as plain text (`recordings/evidence/0002.jpg`).
- B's vision 1 draws five icon and label buttons under the timer (`recordings/evidence/0004.jpg`), and its visions 2 and 3 do the same (`recordings/evidence/0012.jpg`, `recordings/evidence/0020.jpg`).
- C opens a menu at the item in visions 1 and 5 (`recordings/evidence/0006.jpg`, `recordings/evidence/0038.jpg`).
- D's visions 1 and 5 select the item but keep the actions behind dots (`recordings/evidence/0008.jpg`, `recordings/evidence/0040.jpg`).

Phone views:

- After Start focus in vision 2, A shows no readout on the screen (`recordings/evidence/0011.jpg`), B shows it below a one-line shelf (`recordings/evidence/0013.jpg`) and C shows a floating bar with the time (`recordings/evidence/0015.jpg`).
- B's vision 3 holds ring, timer, actions and tasks on one screen (`recordings/evidence/0021.jpg`). A and D put the details card next and the unscheduled tasks last (`recordings/evidence/0019.jpg`, `recordings/evidence/0025.jpg`).
- B's vision 4 has four tabs (`recordings/evidence/0029.jpg`), C fixes timer and actions at the bottom (`recordings/evidence/0031.jpg`), and A and D stack everything (`recordings/evidence/0027.jpg`, `recordings/evidence/0033.jpg`).
- In vision 5 the Jar tab of B and C shows the running time while another tab is open. The Jar tab of A and D does not.
- D's week table prints Average 4:21 over Done (`recordings/evidence/0009.jpg`).

Other sizes:

- D's vision 1 at 1440 by 900 clips the last digit of 54:00. The panel is 306 px wide and its content 309 px (`recordings/evidence/0042.jpg`).
- A's vision 1 at 768 px cuts the focus panel under This task. The panel is 276 px wide and its content 280 px (`recordings/evidence/0043.jpg`).
- A's vision 4 timer shows 48 00 with no visible colon (`recordings/evidence/0027.jpg`).

Wheel and touch scrolling moved the page or the panel under the pointer in every vision that scrolls, and stopped at its end.

Read in each run's `capture.json` and not checked again: build, type check, lint, console and the axe scan all pass, with no serious or critical axe finding.

## What I could not verify

- No video was among the materials, so I judged motion from the live pages, from lists of running animations and from frames of the first second of eight routes.
- No screen reader was used. I read the live regions and the focused element's name instead.
- Dragging with a finger was not tested. On the phone I moved tasks with the Move buttons.
- I did not let a focus session run to its end, so I do not know what each run shows when a timer reaches zero.
- B's and C's clocks follow the real time and I worked between about 05:50 and 06:35, so their afternoon states were not seen.
- The trace shows selection, phone and size states. The add, drag, entry and keyboard checks were made on the live pages, and the measurements above are their evidence.

## Ranked defects

### Run A

1. Vision 1: the selected task's actions are plain text lines, not buttons.
2. Vision 4: the phone page is 3.4 screens with no way to jump between its parts.
3. Vision 4: the date band and a 1225 px page cut the task's actions and the late hours at 1280 by 900.
4. Vision 1: the focus panel is cut at 768 px, with a sideways scroll bar and a clipped digit.
5. Vision 2: on the phone the timer runs below the bank, out of sight after Start focus.
6. Vision 3: one more task makes the desktop page scroll and cuts the selected agenda row.
7. Vision 1: no entry transition. Visions 2 and 5 have none either.
8. Vision 2: a scroll bar runs across the water.
9. Vision 4: the timer has no visible colon.
10. Vision 5: the time marker and labels cover each other. Optional.

### Run B

1. Vision 2: the upper half of the band is blank, and on the phone it opens with no task in view.
2. Vision 1: the focus column is empty below the actions.
3. Vision 3: three agenda titles are cut although there is room below.
4. Vision 5: the stream shows only about seven hours and an hour mark touches its pebble.
5. Vision 4: a task's second row holds only a small shape. Optional.
6. Vision 1: a title is cut in a tall block on the phone. Optional.

### Run C

1. Vision 2: wide blank gaps in the focus card and an empty lower shelf at 1280 px.
2. Vision 2: two rows of tall buttons on the phone, with the timer card last.
3. Vision 1: the focus panel keeps only Mark as done, underlined.
4. Vision 3: the page is one pixel too tall and shows a white scroll bar.
5. Vision 4: a task that starts late in the hour leaves its first slots unnamed.
6. Vision 1: the timeline goes back to 6:00 after the week. Optional.
7. Vision 5: the labels give no time. Optional.

### Run D

1. Vision 4: the phone page is 2.9 screens with the queue far down.
2. Vision 1: the timer is clipped at 1440 by 900.
3. Vision 1: Average 4:21 covers the heading Done in the phone week.
4. Vision 2: the shelf is the last part of a 1566 px phone page.
5. Vision 1: no entry transition. Vision 2 has none either.
6. Vision 3: the unscheduled tasks are at the end of a 1623 px phone page.
7. Vision 3: focus falls to the page body after starting a task from its menu. Optional.
8. Vision 4: Run and Day touch as two black blocks. Optional.
9. Vision 5: the actions need a second tap on a 30 px button. Optional.
