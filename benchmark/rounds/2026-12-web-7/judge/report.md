tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 780)
A2 (mean 870)
A3 (mean 890)
A4 (mean 860)
A5 (mean 820)

B1 (mean 743)
B2 (mean 803)
B3 (mean 833)
B4 (mean 797)
B5 (mean 840)

C1 (mean 837)
C2 (mean 817)
C3 (mean 890)
C4 (mean 887)
C5 (mean 883)

D1 (mean 817)
D2 (mean 793)
D3 (mean 873)
D4 (mean 853)
D5 (mean 763)

Build A: mean 844 of 1000
Build B: mean 803 of 1000
Build C: mean 863 of 1000
Build D: mean 820 of 1000

Trace: 255 frames, 4553366 bytes in `judge/trace/`.

## Judge's notes

judge-report: C is ahead by a small margin, leading or sharing the lead in all five groups, with its costliest faults a toast over Start focus and a placing bar that outlives its task. A is close behind, D follows with its week panel covered at 768 in vision 5, and B trails in Look, Layout and above all Feel, where a drag onto an occupied time moves the task hours away with little or no preview.

Verdict C

## The visions

1. Grid: a Swiss day page, white with hairlines and one blue, with inbox, timeline and focus columns and a week table.
2. Tide Coming In: a seafoam band of the day with task blocks on water, a dashed shelf, a focus card that fills, and a week sheet with a swell chart.
3. Nocturne: an indigo ring of the waking hours with a central readout, two side lists and seven small rings for the week.
4. Punch: a black, white and yellow punch card of quarter-hour slots with a command line, queue, timer and a week of small cards.
5. Pebbles and Jar: a lilac page with a tray of pebbles, a stream, a jar timer and last week as stacks.

Within each run the five visions differ clearly in layout, type, colour and motion.

Group leads: Look C, then A, D, B. Layout C, then A, then D, B last. Adapts B and C alike, then A, D last. Feel C, then A and D alike, B clearly last. Brief C, then A, B and D alike. The leads are small except B's deficit in Feel and D's in Adapts for vision 5.

## What I verified

What I read about the round: the judge prompt, my brief, the four capture.json files, the file names in each captures folder (I did not open those images or videos), the live pages, my own screenshots and the recordings. I also read the recorder source of the browser tool to learn what gets recorded. I opened no other material about the runs.

I set the timezone override Pacific/Honolulu before the first navigation; the browser hour read 13. Builds are judged at that hour only.

### How the flows were run

Recorded: the empty and filled submit of Add, the submit of Edit, keyboard pick-up and drop with Enter, start, pause, stop, complete, remove and opening the week. Unrecorded, through raw cdp or page scripts: navigation, viewport changes, reload and entry probes, reduced motion, opening dialogs and menus, typing, arrow keys, pointer drag, tab-through, hover, all flows at 375 and 768, the focus and announcement probes and the removal-while-placing sweep and the scroll checks for covering panels. Recorded frames are 512x320 because I lowered the device scale factor to 0.4 during recorded steps; the 1280x800 layout is unchanged. recordings/session-20261222-230051 holds one blank-tab frame from setup.

Recordings per vision (all under recordings/):

- A1: A-flows 0002-0012
- A2: A-flows 0013-0021 (first attempt, edit and remove did not go through) and 0052-0062
- A3: A-flows 0022-0030 (same) and 0063-0073
- A4: A-flows 0031-0041 and 0074-0076 (timer rerun)
- A5: A-flows 0042-0051
- B1: B-flows 0002-0011 and 0050 (edit), extra-flows 0002 (remove)
- B2: B-flows 0012-0022
- B3: B-flows 0023-0030 and 0051-0055, drop-flows 0002 (drop; the B-flows drop was refused for overlap)
- B4: B-flows 0031-0041
- B5: B-flows 0042-0049 and 0056-0059
- C1: C-flows 0002-0012
- C2: C-flows 0013-0022
- C3: C-flows 0023-0033, extra-flows 0003 (week)
- C4: C-flows 0034-0044
- C5: C-flows 0045-0054
- D1: D-flows 0002-0012
- D2: D-flows 0013-0023
- D3: D-flows 0024-0034, drop-flows 0003 (same)
- D4: D-flows 0035-0045, extra-flows 0004 (week), drop-flows 0004 (same)
- D5: D-flows 0046-0055

Vision 5 keeps the week in view on wide screens, so no click opens it there.

### Desktop density and layout

- Unscrolled at 1280x900, the pages taller than the screen are B1 (936 px), B2 (932 px), B4 (1083 px) and C2 (958 px). At the 1440x900 second check they are B1 (937 px), B2 (932 px), B4 (1096 px) and C3 (921 px). The others fit.
- In vision 1, C1 and D1 show the most of the day (07:00 to 17:00 or later). B1 has tall empty hours.
- On the load and week views at 375 and 768, page width exceeds the client width only in A1 at 375 (3 px), C4 at 375 (2 px) and B3 at 768 (2 px).
- A2's week table at 375: the cell '3 h 22 min' ends at x 177 and '4 h' starts at x 177.
- D2: the 'Clear the inbox' block ends at y 338 and its name starts at y 362.
- D5 at 768x800: the stream panel is sticky (x 304, width 429) and the Past seven days panel (x 20, width 713) scrolls under it; at the last scroll position only Friday to Sunday show. A scroll scan of all twenty routes at 375, 768 and 1280 for text under a sticky or fixed panel at least 120 px tall found only this one.

### Design system, colour and contrast

- Every run holds one set per vision: white, black and one blue (1); seafoam and teal with a serif (2); indigo with soft arc colours (3); black, white and yellow (4); lilac and plum with candy fills (5). Beyond these sets, the only state colour is the red of the form error.
- Stray use: B4 fills Start, the dialog's Add task and Put it here with the punch yellow, and A4 fills Punch in with it. C4 and D4 fill no control with yellow other than task blocks (computed backgrounds at 1280).
- A text contrast script of my own over the visible text of the loaded view of all twenty routes at 1280 found no text under 4.5:1 (3:1 for large text), apart from one '10:00' band label in A2 and D2 that computes at 1:1 and sits by the now marker. It does not measure focus rings, indicators, gradients, dialogs or later states.

### Entry transitions on load

- No entry: A1, A4, A5 and B1 (frames from 0.05 s to 0.55 s match the settled page, apart from the now marker).
- Only small parts animate: B2 (action-row surface), B4 (punch marks, 180 ms), B5 (jar stones and week stacks), C4 (run stamp and punch), C5 (pebbles), D4 (punch marks, 120 ms), D5 (pebble drop).
- A view or panel entry plays: A2, A3, B3, C1, C2, C3 (ring sweep), D1, D2, D3.
- Under emulated reduced motion no finite or looping animation was seen running, except a 500 ms 'settle' on a button in C3 and a 180 ms 'punch' in C4. D keeps animation names with 0.01 ms durations.

### Flows

- At 1280, add, edit, complete, remove, keyboard placing with a preview, and timer start, pause and stop worked in all twenty. A paused value held still.
- Pointer drag (unrecorded) from the waiting list in all twenty either placed the task or refused with a message. B2 and B5 move a drop on an occupied time to 14:45: B2 draws no slot, and B5's preview is below the visible stream. A short drop on free time shows a preview in both.
- At 375 and 768, add and start, pause and stop worked in all twenty, and the week view or panel was reachable and readable, except D5 at 768.
- At 375 the keyboard placing bar appeared in all twenty (A1's seen on screen, not confirmed). Edit, complete and remove also ran at 375 for most visions; see the next section for the gaps.
- At 375 in D1 the 'Added' toast covered Put here: elementFromPoint at three points on the button returned the toast.

### Keyboard, focus and announcements

- No route has a skip link. From load, Start is Tab stop 43 in A1, 41 in C1 and 37 in D1, and was not reached in 45 Tabs in B1. Each Tab stop reached in up to 45 presses showed an outline or shadow on itself or an adjacent element.
- Add dialog: A and B open with focus in the name field, C and D on Close. After an empty submit A leaves focus on Add task; B, C and D move it to the field. All show 'Give the task a name'.
- Live regions during keyboard placing: A and B give the preview times ('11:45 to 12:15'), C adds 'Picked up ... Arrow keys move it, Enter puts it down, Escape cancels.', and D gives the task and times.
- Removing a task while placing it: the bar goes away in all five A visions and stays in all B, C and D visions (frames B-flows/0029, D-flows/0033, D-flows/0044; page probe for all twenty). Pressing the leftover button brought no task back in B1, C1 and D1; D1 then announced 'Judge alpha is on for 11:45 to 12:15'.

### Targets and toasts

- Done checkboxes are 16x16 in B1 and 20x20 in C1. D1's quarter-hour block is 15 px tall. At 375 many buttons are 36 to 42 px tall in all runs.
- C2's toast covers most of the Start focus label after adding or placing a task at 1280x800, and lasted about 5.6 s. D2's 'Added' toast covers Earlier in the placing bar. D4's toast covers the Card switch. B2's toast lay over Start focus after a drag.

### Read in capture.json, not re-run

All four capture.json files report passing build, typecheck, lint, console, axe and vision gates, with no serious or critical axe violation.

## What I could not verify

- No axe scan of my own, and no screen reader.
- Edit, complete and remove at 768 were not run, nor was pointer or keyboard placing there.
- At 375, pointer drag was not tried. Edit and remove were not run for A1, D1 and D5, and complete not for A1, B1 and D5: my script did not reach the placed task's controls, which I do not count as a site fault.
- Pressed states, the fast-clock switches, slot punching over time, a timer running to zero and running without a network were not tested.
- Hover was checked only for a computed style change on the add, start and week buttons.
- Data did not persist across reload in any run, so I did not weigh it.
- The week figures were not cross-checked in full against the day views.

## Ranked defects

### A

1. A2: week sheet table cells touch at 375.
2. A1: no entry transition.
3. A4: no entry transition.
4. A5: no entry transition.
5. A1: at 768 the inbox is a short inner scroller and a done title is cut.
6. A1: no skip link, and focus stays on the button after an empty submit (all visions).
7. A5: the stream is almost straight.
8. A1: tall date header and blank column feet (optional).
9. A4: yellow Punch in button.
10. A1: 3 px overflow on the 375 week (optional).

### B

1. B2: drag onto an occupied time draws no slot and lands at 14:45.
2. B5: the same, with the preview out of view.
3. B1: no entry transition.
4. B3: the placing overlay survives removal and hides the timer (all visions).
5. B4: punch yellow on three buttons.
6. B1: 16 px done checkboxes.
7. B4: card cut below the fold.
8. B2: toast over Start focus.
9. B2: entry only on the action row.
10. B3: small ring with empty ground around it.
11. B1: Start not reached in 45 Tabs.
12. B1: truncated title at 375 (optional).
13. B1: footer makes the page scroll (optional).

### C

1. C2: toast covers Start focus.
2. C1: placing bar survives removal (all visions).
3. C1: 20 px done checkboxes.
4. C1: add dialog focuses Close (all visions).
5. C2: last shelf chip cut.
6. C3: animation under reduced motion.
7. C4: punch animation under reduced motion.
8. C1: no skip link.
9. C4: 2 px overflow on the 375 week (optional).
10. C1: truncated title at 375 (optional).

### D

1. D5: at 768 the sticky stream covers the week panel.
2. D1: the add toast covers Put here at 375.
3. D1: 15 px quarter-hour block.
4. D3: the placing bar and preview time survive a refused slot and removal.
5. D2: done block's name sits outside the block.
6. D2: toast covers Earlier in the placing bar.
7. D4: toast covers the view switch.
8. D1: leftover bar announces a removed task as scheduled.
9. D1: add dialog focuses Close (all visions).
10. D1: cramped inbox and truncated title at 768.
11. D4: entry is only a few punch marks (optional).
12. D1: no skip link.
13. D2: large blank area in the shelf (optional).

## Corrections

- A late scroll check found the covered week panel in D5 at 768, which my first-view screenshots had not shown. I lowered D5's Layout, Adapts and Brief, added its note at the head of D's ranking, and rewrote the verdict sentence, the group leads and the sentence on reaching the week view.
- Before that, a reread changed four sentences: C1 as well as D1 shows the most of the day in vision 1, the form-error red is described as a state colour, C4 and D4 yellow is limited to controls other than task blocks, and a focus outline may sit on an adjacent element. In scores.json I reworded D1's Layout line to match and named the load or the flows in the Look and Brief lines.
- A check of the frames showed that the recorded drop in B3, D3 and D4 had been refused for overlap. I recorded a successful drop for each and corrected the recording list. The sentence on recorded actions also no longer says an empty Edit submit was tried.
