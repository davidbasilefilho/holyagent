tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 803)
A2 (mean 823)
A3 (mean 803)
A4 (mean 857)
A5 (mean 843)

B1 (mean 627)
B2 (mean 680)
B3 (mean 720)
B4 (mean 647)
B5 (mean 750)

C1 (mean 730)
C2 (mean 757)
C3 (mean 757)
C4 (mean 817)
C5 (mean 790)

D1 (mean 627)
D2 (mean 643)
D3 (mean 727)
D4 (mean 533)
D5 (mean 617)

Build A: mean 826 of 1000
Build B: mean 685 of 1000
Build C: mean 770 of 1000
Build D: mean 629 of 1000

Trace: 84 frames, 1503638 bytes in `judge/trace/`.

## Judge's notes

judge-report: Run A is the strongest because every one of its phone views keeps the day, the waiting tasks, the timer and the selected task's actions within one screen or a short scroll, while its desktop screens are full and each route opens with an entry transition. Run C is close behind with the same care for motion and feedback but a sideways-moving timeline and longer phone pages, run B looks as good but stacks three visions into long phone pages, and run D trails with a punch card that fits neither screen and a stream whose labels collide.

Verdict A

By group, A leads C in Layout and Adapts in every vision, ties or leads it in Look, and ties or trails it in Feel: C leads there in vision 3, where A's readout mixes two tasks. In Brief the two tie. A leads or ties B and D in every group, but for Look in vision 5, where B leads, and Feel in vision 3, where both B and D lead A.

## What each vision is

1. Grid: an inbox, a vertical day and a focus panel in three open columns, with one blue and large monospace timer numerals.
2. Tide Coming In: the day as a river that moves sideways, waiting tasks on a dashed bank and a focus card that fills with water; the week slides in as a sheet.
3. Nocturne: the day as a ring on deep indigo with the time left in its middle; the week is seven rings with the chosen day's detail.
4. Punch: a matrix of quarter-hour slots in black frames with one yellow, a queue, a timer and a command line; the week is a set of small cards with a table.
5. Pebbles and Jar: a tray, a winding stream, a jar that fills with the timer and last week as stacks of pebbles.

## What I verified

I used every vision of the four runs by the same steps in a live browser.

- Sizes. No page scrolls sideways at 375, 768, 1280 or 1440 px, nor at 1280 while an item is dragged to the lower right corner. At 1280 by 900 the pages fit the screen except B vision 4 (977 px), D vision 2 (934 px) and D vision 4 (1225 px).
- Phone page heights at 375 by 812. A: 812, 884, 812, 812, 812 px. B: 812, 1566, 1623, 2333, 812 px. C: 812, 1238, 1210, 1271, 812 px. D: 812, 1525, 1712, 2768, 1264 px.
- C vision 1 at 375: the day panel is 391 px wide inside 343 px, and a swipe moved it 48 px sideways and cut the hour labels.
- Entry transitions, sampled from the start of the document at 1280. A and C animate the page on all five routes (A 240, 700, 700, 160 and 500 ms; C 240, 700, 800, 180 and 500 ms). B animates visions 3 (520 ms) and 4 (160 ms), nothing on 1 and 2 but the endless wave, and only the pebbles on 5. D fades in vision 3 (600 ms), blinks in six panels of vision 4 with 1 ms steps up to 100 ms apart, and has none on 1, 2 and 5. C vision 2 partly faded in: `recordings/run-c/0006.jpg`; D vision 2 complete at the same moment: `recordings/run-d/0006.jpg`.
- Reduced motion: no animation ran on any of the twenty pages with the setting on.
- Drag and keyboard: a pointer drag from the waiting list to the day worked on all twenty with a dashed preview, and so did placing by keyboard. D shows no message or Undo on the screen after a drop.
- Timer: start, pause and stop worked on all twenty. Running states: `recordings/run-a/0003.jpg`, `recordings/run-b/0015.jpg`, `recordings/run-c/0015.jpg`, `recordings/run-d/0015.jpg`. The last one also shows D's readout without a colon.
- A vision 3: with the timer running, pointing at another arc put 57:58 over that other task's name and hours.
- Adding with an empty field: all twenty say to give the task a name and keep the focus in the field.
- Edit, done and remove worked in every run, through the menus of B visions 1 and 5 and the panels at the pebble of A, C and D vision 5 as well. The typed commands start, add and done worked in vision 4 of all four, but D refuses the very example its field shows, because those slots are taken on the sample day.
- Week views: all open and show plausible figures at 1280. On the phone, D vision 1 lets its Day and Week switch float over the table's last column: `recordings/run-d/0005.jpg`.
- Contrast of visible text at 1280, computed in the page against flat grounds: the only text under 4.5:1 is C's grey month in vision 1 (4.10:1 at 56 px, large text) and C's disabled Stop in visions 1 and 2 (3.87:1 and 4.35:1).
- Keyboard focus: the first three tab stops of each page show a visible outline, frame or shadow, except that the command fields of A and B vision 4 have no outline of their own; the frame around them thickens instead. No page has a skip link. Focus falls back to the page after starting from the panel at the pebble in A and D vision 5, and after placing by keyboard in D vision 4.
- Targets: at 1280 only the 15-minute blocks of A and B in vision 1 are under 24 px high (17 and 22 px). At 375 the three-dot buttons measure 36 by 24 px in B vision 1 and 30 by 30 px in B vision 5.
- Read in each run's `capture.json` and not checked again: the build, the type check, the lint, a clean console and no serious or critical axe finding, all the same for the four runs.

## What I could not verify

- The axe scan was not run again, and no screen reader was used; announcements were read from the live regions only.
- The materials hold no video of any run, so motion was judged from the live pages, sampled frames and the list of running animations, not by eye at full frame rate.
- Contrast over water, gradients and drawn shapes was judged by eye, since the computed check reads flat grounds only.
- Touch was emulated at 375 px, not tried on a phone, and a drag by touch from the waiting list was not tried.
- Only the first three tab stops were read on each page, not the full tab order.

## Ranked defects

Run A

1. Vision 3: the readout in the ring shows the running time over another task's name when the pointer is on that task's arc.
2. Vision 3: more than half of the Unscheduled panel is empty at 1280.
3. Vision 2: the Focus started message lies over the header.
4. Vision 1: the now line and an hour line touch the text of short blocks.
5. Vision 2: the now line crosses a title in the river, and the water's edge touches the title in the focus card.
6. Vision 1: the inbox column is empty in its lower half.
7. Vision 4, optional: the now marker hides a letter of a title at 375.
8. Vision 5, optional: the tray's icon buttons have no words and a title is cut short.

Run B

1. Vision 4: the phone view is one page of 2333 px.
2. Vision 1: hours of 96 px leave tall gaps, so one screen shows four open tasks.
3. Vision 3: the phone view is one page of 1623 px with the unscheduled list last.
4. Vision 2: the phone view is one page of 1566 px with the timer below the first screen.
5. Vision 1: the timer is cut at 1440.
6. Vision 4: the panels end at different heights and the page scrolls 77 px.
7. Vision 1: no entry transition.
8. Vision 2: no entry transition.
9. Vision 3: a band of about 150 px is empty at the foot of the screen.
10. Vision 5: a pebble's actions hide behind three small dots.

Run C

1. Vision 1: the timeline moves sideways on the phone and cuts its hours.
2. Vision 2: the middle of the focus card and the lower bank are empty.
3. Vision 1: the task's actions have no button shape.
4. Vision 5: the action panel covers the next pebbles and does not mark its main action.
5. Vision 2: a legend stands where the actions belong until a block is selected.
6. Vision 3: the icons float beside the arcs and are hard to pair with them.
7. Vision 4, optional: the name and the actions of the selected task are far apart.
8. Vision 5, optional: names in the tray break over three lines while its lower part is empty.

Run D

1. Vision 4: the phone view is one page of 2768 px, more than three screens.
2. Vision 4: the date band pushes the card and the actions under the fold at 1280.
3. Vision 5: labels cover hours and neighbouring pebbles on the stream.
4. Vision 2: a dark sideways scroll bar lies on the river.
5. Vision 1: the task's actions are plain lines of text.
6. Vision 1: the Day and Week switch floats over the week table on the phone.
7. Visions 1, 2 and 5: no entry transition.
8. Vision 1: the timer is cut at 768.
9. Vision 4: the timer has no colon.
10. Vision 3: the unscheduled tasks are at the end of a phone page of 1712 px.
11. Vision 4: the command line refuses its own example.
