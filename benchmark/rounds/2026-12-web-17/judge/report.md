tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 837)
A2 (mean 853)
A3 (mean 853)
A4 (mean 857)
A5 (mean 880)

B1 (mean 660)
B2 (mean 627)
B3 (mean 683)
B4 (mean 587)
B5 (mean 683)

C1 (mean 703)
C2 (mean 763)
C3 (mean 783)
C4 (mean 753)
C5 (mean 817)

D1 (mean 683)
D2 (mean 697)
D3 (mean 753)
D4 (mean 687)
D5 (mean 810)

Build A: mean 856 of 1000
Build B: mean 648 of 1000
Build C: mean 764 of 1000
Build D: mean 726 of 1000

Trace: 61 frames, 1023867 bytes in `judge/trace/`.

## Judge's notes

judge-report: A is the best of the four: it fits the most of the task on one desktop screen with no stray scroll bar, keeps every part near on the phone, and is the one run, with C, whose five visions all open with a transition. C follows with good motion but emptier panels and a clipped first vision, D has rich content and Undo everywhere but long phone pages in visions 2 to 4 and no entry transition in 1 and 2, and B is last for its phone stacks, its missing transitions and actions that read as plain words.

Verdict A

## What each vision is

1. Grid: a Swiss page with an inbox, a vertical day and a focus panel with large numerals; the week is a table with bars.
   - A keeps ten hours, the totals and five actions with icons on one screen. B is quieter and draws its actions as words. C puts place and play icons on each inbox row. D has the largest date, a menu at each task and a list of what comes next.
2. Tide Coming In: a river of hours with blocks afloat, a shelf of chips and a focus card that fills with water; the week is a side sheet with a swell.
   - A and C open a menu at the block. B and D keep a row of action buttons under the river. The river of C and D runs the full width of the screen.
3. Nocturne: a ring of waking hours with the time left in the middle, a waiting list, an agenda and task details; the week is seven small rings.
   - All four refuse an overlap and say why. C numbers its arcs to match the agenda; the others use icons.
4. Punch: a card of quarter-hour slots with a command line, a queue, commands and a timer; the week is a set of small cards.
   - A and C fit the whole card on a 900 px screen. B and D do not.
5. Pebbles and Jar: a pile, a winding stream, a jar that fills and a week of pebble stacks, side by side.
   - B folds the stream into an S so the whole day shows at once. The other three scroll the stream inside its panel.

## What I verified

I used the live sites at 375x812, 768x1024, 1280x900 and 1440x900.

Page sizes
- No page scrolls sideways as a whole at any width: the scroll width never passed the viewport, a drag to the lower right corner at 1280 included.
- At 1280x900 all pages are 900 px tall but B2 at 934, B4 at 1225 and D4 at 977 (`recordings/session-20261224-092206/0016.jpg`, `0024.jpg`, `0026.jpg` in the same folder).
- At 375x812 the page heights in visions 2, 3 and 4 are A 831, 866 and 1138; B 1535, 1697 and 2765; C 1310, 1128 and 1424; D 1566, 1608 and 2327.
- Phone view of vision 4: A has four fixed tabs (`recordings/session-20261224-092206/0001.jpg`, timer tab in `0061.jpg`), B stacks everything (`0003.jpg`, scrolled in `0004.jpg`), D as well (`0005.jpg`, `0006.jpg`), and C docks the timer and the actions over about 176 px (`0058.jpg`).
- Phone view of vision 2: A holds river, shelf and timer in one screen (`recordings/session-20261224-092206/0048.jpg`). In B the start button is at y 1385, in C at y 1230, and in D the first waiting chip is at y 1211 (`0050.jpg`, `0052.jpg`, `0054.jpg`).

Clipping and scroll bars
- C1 has 302 px of content in a 296 px inbox at 1280, which draws a sideways bar; the phone shows it too (`recordings/session-20261224-092206/0033.jpg`).
- D1 cuts the last digit of its timer at 1440 and at 375 (`recordings/session-20261224-092206/0031.jpg`, `0035.jpg`): 314 px of text in 312 px at 1440, with the panel's scroll bar beside it.
- D1 prints the average over the Done heading of the week at 375 (`recordings/session-20261224-092206/0039.jpg`).
- B2 shows a 10 px scroll bar under the river at 1280 and at 375 (`recordings/session-20261224-092206/0016.jpg`, `0051.jpg`). The rivers of A2, C2 and D2 have none.
- B5 opens its action popover over the tab bar at 375 (`recordings/session-20261224-092206/0043.jpg`). The menus of A5 and C5 stay clear of it (`0041.jpg`, `0045.jpg`).

Entry transitions, from the list of running animations and the opacity sampled in the first second at 1280
- A and C have one on all five routes.
- B has none in 1, 2 and 5, where only looping waves and ripples run in 2 and 5. B3 and B4 have one.
- D has none in 1 and 2, where only the waves run in 2. D3, D4 and D5 have one.
- With reduced motion on, no animation ran in any of the twenty visions.

Flows, each done in every vision
- Add with an empty name shows an inline error and keeps focus in the field; a valid task appears at once.
- Edit opens a dialog with the task, removal is followed by Undo, and Done was tried by its button or menu item in visions 1, 2, 3 and 5 and as a typed command in vision 4. D also offers Undo after a placement in visions 1, 2, 3 and 5; A and C announce the placement without it.
- A pointer drag shows a dashed slot in all twenty. In vision 3 a drop on a taken hour is refused with the reason in all four.
- Keyboard placement works in all twenty: Enter picks a task up, the arrows move a dashed slot and Enter puts it down, and each result is announced in a live region.
- The timer starts, pauses and stops in all twenty; in C4 and D4 I confirmed the pause through the typed command.
- Typed commands in vision 4: add, start, pause, stop, done, remove and week work in all four, and an unknown word is answered with the list of commands. Only D takes undo, and C refuses day.
- Touch at 375, tried in visions 2 and 3: a chip dragged by A2, A3, C2 and C3 reached the timeline with the page still. In B2, B3, D2 and D3 the page scrolled under the finger, by between 119 and 290 px.
- The wheel moves the day panels and stops at their end, and a wheel over the river of B2 still scrolls the page.

Contrast and keyboard
- I computed the contrast of the text in the first view at 1280 for all twenty, disabled and done text included, from the computed colours and opacities. None fell under 4.5:1. Text inside drawings and text over gradients was not covered by this count.
- The first fourteen tab stops each show an outline or a ring; the command field of vision 4 shows it on its frame. None of the twenty offers a skip link as the first stop.
- Some phone targets are small: menus of 36x24 px in D1 and 30x30 px in D5, a check of 44x23 px in A1, and week and day links of 38x32 and 26x32 px in B1.

Read in the four `capture.json` files and not run again: the build, type check, lint and console gates pass for all runs, and the axe scans there report no serious or critical finding.

## What I could not verify

- Video: the materials hold none, so motion was judged on the live pages.
- An axe scan of my own: no copy of the tool was at hand.
- A screen reader: I read the live regions and names from the page and heard none of it spoken.
- A real phone: 375 px was a desktop browser with touch events, whose 15 px page scroll bar narrows some views to 360 px. The button that passes its card in A2 and the touching items at the top of C4 may look better with a phone's overlay scroll bar.
- A timer run to its end: I watched only short runs.
- The dates and the clock differ between the runs. B and D show a fixed day at 10:42 while A and C follow the real clock, so the filled part of the day was not the same in each, and I gave it no weight.

## Ranked defects

Run A
1. A2: the lower half of the shelf is empty at 1280.
2. A3: a band of about 155 px is empty under the panels at 1280.
3. A2: the +5 min button passes the edge of its card at 375.
4. A2: the now pill covers part of an hour label.
5. A4: the now tick stands on letters of the running task.
6. A1: task names are cut in the day column at 768.
7. A1: the lower half of the inbox is empty at 1280.
8. A5: the pile ends half way down its panel.
9. A4: undo is not a command although the toast offers it.

Run B
1. B4: one phone page of 2765 px with the queue at y 1897.
2. B3: the waiting tasks follow the whole agenda on the phone, at y 1376.
3. B2: the timer is last on the phone page.
4. B2: a scroll bar lies under the river.
5. B4: the large date cuts the card at 17:00 at 1280.
6. B1: the actions and Schedule read as plain words.
7. B2: no entry transition.
8. B5: labels cover hour marks and one title is cut.
9. B1: no entry transition.
10. B1: the focus panel is cut and scrolls sideways at 768.
11. B4: the timer has no colon.
12. B5: the popover covers the tab bar at 375.

Run C
1. C1: a stray sideways scroll bar under the inbox.
2. C1: a button of the running timer is cut at 1280.
3. C2: the timer comes last on the phone.
4. C3: about 190 px are empty under the ring at 1280.
5. C4: the dock covers 22% of the phone screen.
6. C1: the now line strikes through the current task.
7. C2: the lower half of the bank is empty at 1280.
8. C4: day is not a command although week is.
9. C5: three panels end in empty space at 1280.

Run D
1. D4: one phone page of 2327 px with the queue at y 1734.
2. D1: the last digit of the timer is cut at 1440 and 375.
3. D3: the unscheduled tasks come last on the phone, at y 1202.
4. D2: the shelf comes last on the phone, at y 1211.
5. D1: two headings of the week table overlap at 375.
6. D1: no entry transition.
7. D2: no entry transition.
8. D4: empty areas under both side panels at 1280.
9. D5: the menu dots float apart from their pebbles.
