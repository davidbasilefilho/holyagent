tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 690)
A2 (mean 657)
A3 (mean 650)
A4 (mean 577)
A5 (mean 620)

B1 (mean 690)
B2 (mean 673)
B3 (mean 660)
B4 (mean 667)
B5 (mean 797)

C1 (mean 773)
C2 (mean 850)
C3 (mean 823)
C4 (mean 840)
C5 (mean 783)

D1 (mean 787)
D2 (mean 790)
D3 (mean 760)
D4 (mean 767)
D5 (mean 790)

Build A: mean 639 of 1000
Build B: mean 697 of 1000
Build C: mean 814 of 1000
Build D: mean 779 of 1000

Trace: 20 frames, 361758 bytes in `judge/trace/`.

## Judge's notes

judge-report: C is the best of the four runs, because every one of its visions opens with its own movement, fits a 1280 by 900 screen and stays within reach of the thumb on a phone; D follows closely, and is held back by tapped tasks that show no actions on a phone in two visions. B has the most tactile pebbles but long phone pages and two visions that appear without any entry, and A comes last with the longest phone pages, no entry in three visions and almost none in a fourth, and task actions that read as plain text.

Verdict C

## What each vision is

All four runs answer the same five briefs, and each brief is recognisable in every run.

1. **Grid**: a white page with three open columns (inbox, day, focus), one blue, mono times and a table for the week. A keeps it barest. B sets day and month at the same giant size. C adds figures and the next tasks. D gives every action an icon and fills the screen with the week table.
2. **Tide Coming In**: a band of water with the hours running sideways, a dashed shelf for waiting tasks and a timer that fills with water. A and B keep the actions in a row under the band. C and D open a small panel at the chosen block.
3. **Nocturne**: a night-blue ring with the day on it and the time in its centre, lists at the sides, and seven small rings for the week. C has the brightest colour coding and D the richest week.
4. **Punch**: a black and yellow punch card of quarter hours with a command line. A gives most of the first screen to the date. B is compact. C and D show every hour from 06 to 23 without a page scroll at 1280 by 900.
5. **Pebbles and Jar**: candy pebbles on a stream, a jar as the timer, and stacks for the past week. A winds the whole day into one view but loses hour marks. B has glossy pebbles and a jar full of them. C has the fullest week panel. D is tidy and closer to a list.

## What I verified

I used every vision of all four runs by the same steps: adding a task (also with an empty name), editing, completing and removing one, dragging and placing by keyboard, the timer, the week, the Tab key and reduced motion at 1280 by 900. I repeated the selecting, dragging, tab and week steps by touch at 375 by 812, and looked at 768 by 1024 and 1440 by 900.

**What works in all four**

- The empty form keeps focus in the name field and says what is missing. Edit, complete and remove work, and Undo is offered after each removal.
- The timer starts, pauses and stops, and the paused time stays still. Dragging shows a dashed slot with its time, both by mouse and by touch, and the page did not move sideways during a drag at 375 px.
- An axe scan (4.10.3) found no violation at 1280, 768 or 375 px in any of the twenty visions. I checked the scan on a page with three planted faults, and it reported them.
- No page is wider than its window at 375, 768, 1280 or 1440 px. With reduced motion, nothing was animating after load.
- No run offers a skip link.

**Entry on load.** An animation recorder found none in A1, A2, A5, B1 and B2, apart from endless waves or stream flow, and one change of frame in A4. The other visions have one, between about 120 ms (C4) and 1300 ms (B3, C3). The first frames show it: A2 and B2 are already complete (`recordings/session-20261224-172701/0009.jpg`, `recordings/session-20261224-172701/0011.jpg`), while C2 and D2 are still arriving (`recordings/session-20261224-172701/0013.jpg`, `recordings/session-20261224-172701/0015.jpg`).

**Page height at 375 by 812**

| Vision | A | B | C | D |
| --- | --- | --- | --- | --- |
| 1 | 812 px | 812 px | 812 px | 812 px |
| 2 | 1525 px | 1566 px | 845 px | 1172 px |
| 3 | 1712 px | 1623 px | 927 px | 1033 px |
| 4 | 2768 px | 2333 px | 812 px | 1200 px |
| 5 | 1264 px | 812 px | 812 px | 812 px |

- In vision 4 the queue starts at 1862 px in A and 1703 px in B, while C and D have a tab for it. The first screens are in `recordings/session-20261224-172701/0002.jpg` (A), `recordings/session-20261224-172701/0004.jpg` (B), `recordings/session-20261224-172701/0006.jpg` (C) and `recordings/session-20261224-172701/0008.jpg` (D).
- C4 keeps the chosen task's time, Start and a menu in a fixed bar at the foot of the card.
- D4 opens scrolled 192 px down. Tapping "Cook dinner for four" there changes only the cell, and in D3 it brings up no action.

**Desktop, 1280 by 900**

- The pages are taller than the screen in A2 (934 px), A4 (1225 px) and B4 (977 px). All others fit.
- The actions of a chosen block in vision 2 stand in a row under the band in A and B (`recordings/session-20261224-172701/0010.jpg`, `recordings/session-20261224-172701/0012.jpg`) and in a panel at the block in C and D (`recordings/session-20261224-172701/0014.jpg`, `recordings/session-20261224-172701/0016.jpg`).
- In B3 the last text ends at about 752 px, so the foot of the screen is empty.

**Cut digits.** In B1 at 1440 px the focus panel is 306 px wide with 309 px of content (`recordings/session-20261224-172701/0017.jpg`). In A1 at 768 px it is 276 px wide with 280 px (`recordings/session-20261224-172701/0019.jpg`). Both show a sideways bar and cut the timer's last digit.

**Command line, vision 4.** All four explain an unknown command and name the task that already holds a slot. A and C keep the refused phrase in the field, B and D empty it.

**Counts.** In C1 and C4 the header says 3/13 done while the week says 3/7 for the same day, because only the header counts the waiting tasks.

**Read in the captures, not confirmed.** D's `capture.json` reports low text contrast on 20 elements of vision 5 at 768 px. My own scan of that view, about a second and a half after load, found nothing, so I did not count it as a lasting defect.

## What I could not verify

- **Film of the sites:** the materials hold no video, so I judged motion from the live pages and an animation recorder.
- **A real phone or screen reader:** touch and the 375 px width were emulated in a desktop browser. I read the spoken messages from the page and did not hear them.
- **A full focus session to its end:** I ran, paused and stopped each timer, but did not wait for one to finish.
- **The same moment of the day in every run:** A stands still at 10:42 on 9 October and B at 10:42 on 23 December, while C and D follow the real clock and were seen between about 16:55 and 17:30. Their days looked emptier in the evening, and I did not count that against them.

## Ranked defects

The numbers match the element notes in `judge/scores.json`.

### A

1. Vision 4 on a phone is one page of 2768 px.
2. The date panel of vision 4 pushes the card below the first screen.
3. The waiting tasks of vision 3 start at 1329 px on a phone.
4. The timer of vision 2 is more than one screen below the band on a phone.
5. Hour marks are missing and labels cover pebbles in vision 5.
6. The timer's last digit is cut in vision 1 at 768 px.
7. Vision 1 has no entry transition.
8. Vision 2 has no entry transition.
9. Focus falls to the page after placing a task by keyboard in vision 4.
10. A page scroll bar appears and shifts the ring after a ninth task in vision 3.
11. The task actions of vision 1 read as plain text.
12. The action panel lies over the bottom bar in vision 5 on a phone.
13. A scroll bar stands under the water in vision 2.
14. Optional: the time is printed twice in the ring of vision 3 when nothing is selected.
15. Optional: the timer of vision 4 has no colon.

### B

1. Vision 4 on a phone is one page of 2333 px, with the actions at 1546 px.
2. Vision 3 on a phone is one page of 1623 px, with the waiting tasks at 1181 px.
3. The shelf of vision 2 starts at 1166 px on a phone.
4. The menus on the pebbles of vision 5 are 30 by 30 px.
5. Vision 1 has no entry transition.
6. The actions of vision 1 are only behind three dots.
7. Vision 2 has no entry transition.
8. The foot of vision 3 is empty at 1280 by 900.
9. The timer's last digit is cut in vision 1 at 1440 px.
10. The lower part of the pile and jar panels of vision 5 is empty.
11. Icon badges overlap on the ring of vision 3.
12. Optional: the last hours of vision 4 need a scroll at 1280 by 900.
13. Optional: about 100 px stay empty under vision 2.

### C

1. Vision 1 says 3/13 done in the header and 3/7 in the week.
2. Vision 4 has the same difference.
3. More than 300 px stand empty above the pebbles in the pile of vision 5.
4. The black Day tab of vision 1 is stronger than Start focus.
5. Pause and Stop appear twice in vision 3 while the timer runs.
6. The focus card of vision 2 is a tall blank when nothing is chosen.
7. The actions of vision 1 are only behind three dots.
8. A short task's name is tiny on the phone card of vision 4.
9. Optional: the timer's numerals cross the water's edge in vision 2.
10. Optional: two button labels wrap in vision 3.
11. Optional: the jar of vision 5 disappears when nothing is chosen.

### D

1. A tapped arc in vision 3 shows no actions on a phone.
2. A tapped task on the card of vision 4 shows no actions on a phone.
3. Vision 4 opens scrolled past its date and command line on a phone.
4. The shelf of vision 2 starts at 762 px on a phone, so it does not share a screen with the water.
5. The black Add task of vision 1 is as strong as Start focus.
6. The clock outranks the focus time in the ring of vision 3.
7. The message after a removal covers part of the date in vision 2.
8. The labels of vision 5 stand far from their pebbles.
9. Optional: the time marker covers an hour label in vision 1.
10. Optional: the time marker crosses an hour label in vision 5.
11. Optional: vision 4 empties the command field after a refused phrase.

## Corrections

- In `judge/scores.json`, the height where the inbox of vision 1 ends was changed for C (to about 600 px) and D (to about 540 px), and the start of A's phone card in vision 4 to about 950 px, after I compared the text with my screenshots. No score changed.
