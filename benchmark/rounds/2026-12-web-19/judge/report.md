tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 673)
A2 (mean 660)
A3 (mean 713)
A4 (mean 663)
A5 (mean 817)

B1 (mean 860)
B2 (mean 763)
B3 (mean 857)
B4 (mean 837)
B5 (mean 807)

C1 (mean 637)
C2 (mean 600)
C3 (mean 677)
C4 (mean 553)
C5 (mean 663)

D1 (mean 800)
D2 (mean 767)
D3 (mean 757)
D4 (mean 817)
D5 (mean 783)

Build A: mean 705 of 1000
Build B: mean 825 of 1000
Build C: mean 626 of 1000
Build D: mean 785 of 1000

Trace: 52 frames, 991846 bytes in `judge/trace/`.

## Judge's notes

judge-report: B is the best of the four, because its phone views keep the timer and the actions a tap away in four of the five designs, its screens are well filled and every design enters with movement of its own. D follows closely with the same strengths and a timer that says nothing to a screen reader, A has fine details but long phone pages and two designs that load with no entry movement, and C comes last with the longest phone page of all and three designs that load with no entry movement.

Verdict B

B leads or equals every other run in Adapts in all five designs, and leads A and C clearly in Layout in designs 1, 3 and 4. D comes nearest to B: it is ahead of B in Layout in design 2 and in Feel in design 5, level with it in Look and in Feel in design 4, ahead in Brief there, and behind it in Layout in design 3. A is ahead of B in Feel in designs 4 and 5 and in Brief in design 5. C leads B in no group of any design.

## What each vision is

1. Grid: a day on a white page in strict columns, with an inbox, a vertical timeline, a focus panel with large numerals and one signal blue.
2. Tide Coming In: a river of the day that moves sideways, a dashed shelf of waiting tasks, and a focus card that fills with water.
3. Nocturne: a night page with the day as a ring, a large readout in the middle and seven small rings for the week.
4. Punch: a time card of hours and quarter hours in heavy black frames, with a command line and yellow for what is scheduled.
5. Pebbles and Jar: tasks as pebbles on a stream, a jar as the timer and last week as stacks of pebbles.

A and C show a fixed example day. B and D follow the real clock, so their first view depends on the hour; all of the first views here were taken in the early afternoon.

## What was verified

The frames named here were recorded during the judging. Where no frame is named, the claim is a measurement or something seen live.

- Phone page length, in a window of 375 by 812 px. Design 4 is one page of 2333 px in A (`recordings/session-20261224-145600/0014.jpg`) and 2768 px in C (`recordings/session-20261224-145600/0020.jpg`), and exactly one screen in B (`recordings/session-20261224-145600/0017.jpg`) and D (`recordings/session-20261224-145600/0023.jpg`). Design 3 is 1623 px in A, 812 px in B, 1712 px in C and 1137 px in D (A in `recordings/session-20261224-145600/0026.jpg`, B in `recordings/session-20261224-145600/0029.jpg`). Design 2 is 1566 px in A, 1178 px in B, 1525 px in C and 1387 px in D. Design 1 is one screen with tabs in all four. Design 5 is one screen in A, B and D and 1264 px in C.
- Way to the main parts on the phone. In A design 4 the chosen task's actions start at 1406 px and the queue at 1703 px; in C design 4 the queue starts at 1862 px. In design 3 the unscheduled tasks start at 1181 px in A and 1329 px in C, and are a tab in B and D.
- Entry movement, from the animations that run in the first second after a reload. None run in A design 1, C design 1 and C design 5; only the waves move in A design 2 and C design 2. All other designs have one, for example B design 3 (`recordings/session-20261224-145600/0027.jpg` to `0029.jpg`), A design 3 (`0024.jpg` to `0026.jpg`) and D design 4 (`0037.jpg` to `0038.jpg`) in the same folder.
- Reduced motion: A, C and D run no animation at all with it, and B shortens each one to 1 ms.
- Week table of A design 1 at 375 px: the heading Done and the text Average 4:21 lie on each other (`recordings/session-20261224-145600/0003.jpg`). The same shows with touch switched on.
- Week sheet of B design 2 at 375 px: the table measures 377 px in a sheet of 375 px, so a sideways bar shows with touch. In a narrow desktop window the vertical scroll bar takes more room and the last column is cut (`recordings/session-20261224-145600/0007.jpg`).
- Actions of a chosen task at 1280 px: plain lines of text in C design 1 (`recordings/session-20261224-145600/0011.jpg`), a panel that covers the pebble's label in C design 5 (`0042.jpg` in the same folder), a bar at the foot of the stream in D design 5 (`0046.jpg`), and one row under the river in A design 2 and C design 2 (`0052.jpg` and `0049.jpg`).
- Running timer of design 4: the panel stays white in B (`recordings/session-20261224-145600/0036.jpg`) and turns yellow in D (`recordings/session-20261224-145600/0039.jpg`); it turns yellow in A and C too, seen live. The timer of C shows no colon (`recordings/session-20261224-145600/0020.jpg`).
- Text contrast, computed for the visible text of the first view of all twenty pages at 1280 and 375 px: everything passes 4.5:1, or 3:1 for large text. The one lower value, 4.10:1, is the disabled Add button in D design 1. Text over a gradient was left out of the computation.
- Sideways movement: no page is wider than its window at 375, 768, 1280 or 1440 px. An item dragged by touch towards an edge did not move the page sideways in any of the thirteen pages where the drag was made.
- Core use, in all twenty pages: an empty form keeps its dialog open, shows an error and puts the focus in the name field; adding, editing, completing and removing work and the totals follow; every removal offers Undo; pointer drag and keyboard move both place the task; start, pause and stop work; the week opens with plausible figures.
- Command line of design 4: adding a task with a time and starting one work in all four, and an unknown command gets an answer that lists the known ones.
- Announcements, from a listener on the live regions: A, B and C announce the start, pause and stop of the timer; D announces none of them.
- Keyboard: every control in the first fourteen tab stops showed a focus mark, apart from one text field in D design 1 and in designs 4 of A, B and D, whose mark is drawn on the frame around it or was not found by the measurement. In C design 4 the focus falls back to the page after a keyboard move.
- Wheel: panels of all runs scroll at the browser's own speed and stop at their end, and none of the tested ones trapped the wheel.
- Read in the four `capture.json` files and not checked again: build, type check, lint, console and the axe scan pass in all runs.

## What could not be verified

- The videos: the materials held none, so movement was judged on the live pages alone.
- A real phone: touch and the phone size were simulated in a desktop browser.
- A screen reader: announcements were read from the page and not heard.
- An axe scan of my own: none was run, so only the results in the capture files stand for it.
- Dragging by touch to an edge in design 3, in design 2 of D and in design 4 of A and C: the drag was not made there.
- The strip beside the jar water in B design 5 was seen live and in my own screenshots; no recorded frame shows it.

## Ranked defects

### A

1. Design 4 on the phone is one page of almost three screens, with the actions and the queue far below the card.
2. Design 1 loads with no entry movement.
3. Design 2 loads with no entry movement; only its waves drift.
4. Design 1, week at 375 px: two table headings lie on each other.
5. Design 3 on the phone puts the unscheduled tasks one and a half screens under the ring.
6. Design 3: the buttons of a keyboard move cover the lower part of the ring.
7. Design 1 at 1280 px: the large date leaves about six hours in view.
8. Optional: design 2, the line of the present time crosses a task title.
9. Optional: design 5, the stream can be shifted 28 px sideways at 375 px.

### B

1. Design 2 at 1280 px shows about three hours and a half-empty shelf.
2. Design 4: the timer panel does not change colour while it runs.
3. Design 5: the jar water leaves the glass once in each wave.
4. Design 4: the black message runs into the black Day tab.
5. Optional: design 2, the week table is 2 px too wide on the phone.
6. Optional: design 3, two scroll bars stand side by side in the week on the phone.
7. Optional: the message after a move offers no Undo, in all five designs.

### C

1. Design 4 on the phone is one page of more than three screens.
2. Design 4 at 1280 px: a head about 305 px tall cuts the card at 17:00.
3. Design 1: the actions of a task are plain text and do not look like buttons.
4. Designs 1, 2 and 5 load with no entry movement.
5. Design 2 on the phone has a scroll bar on the river and the timer at the end of the page.
6. Design 5: the action panel covers the task it belongs to.
7. Design 2: the page height changes after a drop and the content shifts.
8. Design 3 on the phone puts the unscheduled tasks more than one and a half screens down.
9. All designs: the error in the add form touches the focus ring.
10. Design 4: the timer shows no colon.

### D

1. All designs: starting, pausing and stopping the timer is not announced.
2. Design 5: the actions of a pebble open far from it, at the foot of the stream.
3. Design 3 at 1280 px: a wide empty stretch parts the agenda from the task card.
4. Design 4: a dragged task hides the slot it would take.
5. Design 2: one wave icon marks two different things.
6. Optional: design 1, the line of the present time runs through a task's text.
