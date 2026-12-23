tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 730)
A2 (mean 697)
A3 (mean 700)
A4 (mean 657)
A5 (mean 777)

B1 (mean 710)
B2 (mean 613)
B3 (mean 677)
B4 (mean 597)
B5 (mean 670)

C1 (mean 750)
C2 (mean 690)
C3 (mean 747)
C4 (mean 730)
C5 (mean 743)

D1 (mean 843)
D2 (mean 837)
D3 (mean 817)
D4 (mean 840)
D5 (mean 850)

Build A: mean 712 of 1000
Build B: mean 653 of 1000
Build C: mean 732 of 1000
Build D: mean 837 of 1000

Trace: 23 frames, 443898 bytes in `judge/trace/`.

## Judge's notes

judge-report: D is the strongest run: its desktop screens are the best filled, its phone views keep the timer and the main action in reach, and every route opens with a short entry movement. C comes next and loses to blank Place buttons and to phone views that hide a task's actions, A follows with tidy pages whose actions sit in menus, and B is last with long phone pages and three routes that load with no entry.

Verdict D

D leads every other run in Look, Adapts and Feel in all five visions, and in Layout too. In Brief it leads or ties, except vision 4, where A is ahead because A's command line reads the phrase with "at" correctly and D's does not.

## What each vision is

- Vision 1, Grid: an inbox, a vertical day and a focus panel in open columns under a large date, with a week table. All four runs follow it closely. D ranks the date and month best and shows the most hours; A and C set the month as large as the weekday.
- Vision 2, Tide Coming In: the day as a band of water, chips on a shelf, a focus card that fills and a week sheet with a swell. A and C let the water run to the screen's edges, B and D put it in a card.
- Vision 3, Nocturne: a ring of the waking hours with the readout in the middle, the waiting list on one side and agenda and details on the other. The week is seven rings.
- Vision 4, Punch: a matrix of quarter hours in black frames with yellow runs, a queue, a list of commands and a command line. C and D fit all 18 hours in one desktop screen, A and B scroll the page.
- Vision 5, Pebbles and Jar: a pile, a winding stream, a jar and the week as stacks. A, C and D scroll the stream inside its panel; B draws the whole day as one S-shaped river.

## What I verified

Frames below are in `recordings/session-20261223-201919/` unless another name is given.

- Page heights at 1280 by 900: 900 px in every vision except A4 (977 px), B2 (934 px) and B4 (1225 px). No page was wider than the window at 1280 or 375 px.
- Page heights at 375 by 812: A 812, 1566, 1623, 2333 and 812 px; B 812, 1525, 1712, 2768 and 1264 px; C 812, 1422, 1197, 812 and 812 px; D 812, 1215, 1032, 1018 and 812 px, in the order of the visions.
- Distances on the phone page: in vision 2 the shelf heading is at 1166 px in A, 713 px in B, 620 px in C and 849 px in D, and the timer card's Start button at 1060, 1375, 1068 and 709 px. In vision 3 the waiting list starts at 1181 px in A and 1329 px in B, while C and D have a switch at 522 and 587 px. In vision 4 the queue starts at 1703 px in A and 1862 px in B.
- D keeps a timer bar above the tabs on the phone's Day tab while the timer runs (`0012.jpg`), shows a pebble's actions in the stream (`0015.jpg`), and has a Task choice under the ring (`0016.jpg`) and tabs on the card (`0017.jpg`, `0018.jpg`).
- A1's focus panel on the phone has its scroll bar over the totals (`0013.jpg`). A1's task actions open as a menu at the item (`0011.jpg`).
- B5's action panel opens at the pebble and covers its label (`0008.jpg`), and on the phone it also covers the bottom bar (`0014.jpg`).
- B4's timer shows no colon, idle or running (`0010.jpg`, `0020.jpg`); its markup holds a colon only in the text for screen readers.
- C's Place button in keyboard placement: text and ground have the same colour in visions 2, 4 and 5 (1:1), 1.13:1 in vision 3 and 3.08:1 in vision 1, computed from the page's own colours (`0005.jpg`, `0007.jpg`). The other three runs show a readable label there.
- C4 answers "Added Swim at 12:30." when that slot is taken, and the task goes to the queue (`0002.jpg`). A4 and B4 refuse the same phrase and name the task that holds the slot.
- D4 names the task "Swim at" when the phrase has the word "at" (`0004.jpg`). Its own list of commands shows the phrase without "at".
- Text contrast of each loaded view at 1280 px, by my own scan of text against its solid ground: no text under 4.5:1 (3:1 for large text) in any of the twenty pages. The scan skips disabled controls, and it does not see waves, gradients or pictures behind text.
- Targets under 44 px at 375 px, counted over the controls with a visible size: the Day view of A1 has 29 of 33 and its checkboxes are 24 px; D1 has 2 of 13, C5 0 of 32, D2 0 of 29 and D5 2 of 40.
- Entry on load, by sampling the running animations after a reload at 1280 px: none in A1 and B1, and only endless water movement in A2, B2 and B5. Every C and D route plays one, from 180 to 700 ms, and so do A3, A4, A5, B3 and B4, where B4's is a set of steps of 1 ms.
- Reduced motion: no animation ran on load in any of the twenty pages with the setting on.
- Pointer drag at 1280 px: all twenty show a dashed preview with a time and land the task. An overlap is refused with the other task's name in vision 3 of every run and in visions 1, 4 and 5 of C and D and in vision 4 of A; A and B move the task to the nearest free slot in visions 1 and 5, as B also does in vision 4. I did not try an overlap in vision 2.
- Keyboard placement at 1280 px: Escape cancels and returns focus to the task, and Enter lands it with an announcement, in all runs. In A4 my first Enter was on a taken slot and was refused with a reason. In B4 focus falls to the page body after Enter.
- Timer: start, pause and stop work in all twenty. After Stop, focus falls to the page body in all five visions of A; it stays on Stop in B and C and moves to Start focus in D.
- Speed controls: 60x in B and C and Fast forward in D moved the clock, the timer, the totals and the progress together. A has no such control.
- Adding with an empty name keeps focus in the field and shows "Give the task a name." in all twenty. Rename, done and remove work in all twenty, and remove offers Undo.
- Keyboard: every first Tab stop had a visible focus mark, by outline or by a heavier frame on the command line of A4, C4 and D4, seen on screen. I met no skip link in any run.
- D1's focus column scrolls sideways by 8 px at 1280 px, which is where its stray bar comes from (`0009.jpg`).
- Read in each run's `capture.json` and not checked again: build, type check, lint and console pass, and the axe scan has no serious or critical finding.

## What I could not verify

- I ran no axe scan of my own, because none was at hand without a network; the axe result is the one in the capture reports.
- No real screen reader and no real phone: announcements were read from the live regions, and touch was emulated.
- I did not drag with a finger on the phone. Tasks were tapped there, and pointer dragging was tested at 1280 px only.
- I judged 768 px from the screenshots given and did not repeat the flows there.
- I read the timer over a few seconds and in fast speed, and did not run a whole session in real time.
- Contrast over water, glow and gradients was judged by eye.

## Ranked defects

### A

1. Vision 4 on the phone is one page of 2333 px, with the selected task and the queue one and a half to two screens below the timer (`0021.jpg` shows the like stacking of vision 2).
2. Stop drops keyboard focus to the page body in all five visions.
3. Vision 3 on the phone puts the waiting tasks at 1181 px, after details and agenda.
4. Vision 2 on the phone puts the shelf at 1166 px, below two rows of actions and the focus card.
5. Visions 1 and 2 load with no entry movement.
6. Vision 1's phone focus panel has a scroll bar over its figures.
7. Vision 1 keeps a task's actions in a "..." menu with no button in sight.
8. Vision 3's morning arcs are hidden by overlapping badges.
9. Optional: vision 5's menu dots float apart from their pebbles.

### B

1. Vision 4 on the phone is one page of 2768 px, the longest of the round.
2. Vision 4's date and totals take a third of the desktop screen and push Remove below the fold.
3. Vision 2 on the phone puts the timer last, at 1375 px.
4. Vision 2 has a scroll bar under the river.
5. Vision 3 on the phone puts the waiting tasks at 1329 px, with buttons near the screen's edge.
6. Vision 4's timer has no colon.
7. Vision 1's actions read as links.
8. Vision 5's action panel covers the label and the phone's bottom bar.
9. Vision 5's labels cover pebbles and hours.

### C

1. The Place button is blank or barely readable in all five visions.
2. Vision 4's command line reports a time the task did not get.
3. Vision 4's phone card shows about six hours under many header rows.
4. Vision 2's lower half is mostly empty on the desktop.
5. Vision 3's task actions are at the end of the phone page.
6. Vision 1's Day tab shows no action for a selected block on the phone.
7. A finished task still offers Start focus in visions 1, 2, 3 and 5.
8. Vision 5's wave icon does not say that it schedules.

### D

1. Vision 4's command line takes "at" into the task's name.
2. Vision 1's focus column has a needless sideways scroll bar.
3. Vision 3 leaves empty bands above and below the ring.
4. Vision 2's Remove message covers Start focus.
5. Vision 5's phone stream loses about 240 px to three stacked bars.
6. Optional: vision 3's Task panel is narrower than its switch on the phone.
