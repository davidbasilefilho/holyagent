tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 743)
A2 (mean 747)
A3 (mean 777)
A4 (mean 743)
A5 (mean 790)

B1 (mean 887)
B2 (mean 887)
B3 (mean 867)
B4 (mean 847)
B5 (mean 833)

C1 (mean 670)
C2 (mean 647)
C3 (mean 717)
C4 (mean 633)
C5 (mean 717)

D1 (mean 873)
D2 (mean 753)
D3 (mean 800)
D4 (mean 887)
D5 (mean 823)

Build A: mean 760 of 1000
Build B: mean 864 of 1000
Build C: mean 677 of 1000
Build D: mean 827 of 1000

Trace: 146 frames, 2635879 bytes in `judge/trace/`.

## Judge's notes

judge-report: B leads: every one of its five visions opens with a short entry transition, and its phone views of the Grid, the Tide and the Nocturne keep each part close at hand. D is a near second with the best punch card on the phone, A is solid but loads two visions with no transition and stacks long phone pages, and C trails with plain-text actions, long phone pages and a punch card that does not fit the screen.

Verdict B

## What each vision is

1. Grid: a Swiss planner with inbox, day and focus in three open columns, hairlines and one signal blue, and tabs on the phone.
2. Tide Coming In: the day as a river that runs sideways, waiting tasks on a shelf, a focus card that fills with water and the week as a side sheet with a swell.
3. Nocturne: a clock ring on deep indigo with the timer in its centre, a waiting list, an agenda and a week of seven rings.
4. Punch: a quarter-hour punch card in black, white and yellow with a command line, and the week as a pile of small cards beside a table.
5. Pebbles and Jar: tasks as pebbles whose size is their length, a stream for the day, a jar for the timer and stacks of pebbles for the week.

## What I verified

Every vision of the four sites was used at 1280 by 900, 768 and 375 px, and its first view was opened at 1440 by 900.

Same in all four runs:

- No page scrolls sideways at 1280, 768 or 375 px: the page width equals the window width on all 20 routes.
- Adding a task with an empty name is refused with a message and focus stays in the field. Adding, editing, completing and removing a task work in all 20 visions, though I did not see Undo offered after a removal in the Punch of A and D.
- Start, Pause and Stop work, and the readout counts.
- A pointer drag shows a preview at the target. A drop is confirmed, or refused by naming the task that is in the way.
- A task can be placed by keyboard. The Grid, the Tide, the Nocturne and the Pebbles were driven with arrow keys and Enter in every run, and so was the Punch of C and D. In the Punch of A and B the keyboard run moved a task through a listed command.
- Focus is visible: outlines of 2 to 4 px on the waiting task that I reached by Tab in visions 2 to 5.
- No route has a skip link: the first Tab lands on a control of the page.
- My contrast script found no visible text under 4.5:1 on the first view of any vision at 1280 px. It reads background colours only, so text over drawn water or arcs was judged by eye.
- With reduced motion set, no animation ran on any of the 20 routes.

Entry transitions, logged for the first 1.8 s of a load at 1280 px:

- A: none in the Grid and only endless waves in the Tide. The Nocturne, the Punch and the Pebbles have one.
- B: all five. The Grid fades in 240 ms with short slides, and the Tide settles in 700 to 900 ms.
- C: none in the Grid, and only endless waves or flow in the Tide and the Pebbles. The Nocturne draws in, and the Punch appears in hard steps.
- D: only endless waves in the Tide. The other four have one.

Page height at 375 by 812 px, which decides how far apart the parts are:

- Grid: 812 px in all four runs (`recordings/vision-1/0007.jpg`, `0014.jpg`, `0021.jpg`, `0028.jpg`).
- Tide: A 1566, B 858, C 1525, D 961 px (`recordings/vision-2/0007.jpg`, `0014.jpg`, `0021.jpg`, `0028.jpg`).
- Nocturne: A 1623, B 812, C 1712, D 905 px (`recordings/vision-3/0007.jpg`, `0014.jpg`, `0021.jpg`, `0028.jpg`).
- Punch: A 2333, B 1741, C 2768, D 1044 px (`recordings/vision-4/0007.jpg`, `0014.jpg`, `0021.jpg`, `0028.jpg`).
- Pebbles: 812 px in A, B and D, 1264 px in C (`recordings/vision-5/0006.jpg`, `0012.jpg`, `0018.jpg`, `0024.jpg`).

By vision, at 1280 by 900 px:

- Grid: B opens a menu with icons at the item (`recordings/vision-1/0011.jpg`). C lists its actions as plain text rows in the far column (`recordings/vision-1/0018.jpg`). The two-line date of A takes about 200 px (`recordings/vision-1/0002.jpg`). The week fills the screen in B and D (`recordings/vision-1/0013.jpg`, `0027.jpg`) and leaves about a quarter empty in A and C (`0006.jpg`, `0020.jpg`).
- Tide: the floating actions of D cover the title of the focus card, which keeps the earlier task (`recordings/vision-2/0025.jpg`). The river of C sits in a box with a scroll bar and a clipped first block (`recordings/vision-2/0016.jpg`), and its page is 934 px high in a 900 px window. The week is a side sheet with a swell in all four (`recordings/vision-2/0006.jpg`, `0013.jpg`, `0020.jpg`, `0027.jpg`).
- Nocturne: the ring turns to the selected task in all four (`recordings/vision-3/0004.jpg`, `0011.jpg`, `0018.jpg`, `0025.jpg`). In D the centre still reads Now 10:24 after the selection. In C the page grew from 900 to 949 px after a drop.
- Punch: the whole day from 06 to 23 fits in B and D (`recordings/vision-4/0011.jpg`, `0025.jpg`). It is cut at 21:00 in A, whose page is 977 px high (`0004.jpg`), and at 17:00 in C, whose page is 1225 px high (`0018.jpg`). The timer of C reads 48 00 with no visible colon at rest (`0016.jpg`).
- Pebbles: tray, stream, jar and week are visible together in all four (`recordings/vision-5/0004.jpg`, `0010.jpg`, `0016.jpg`, `0022.jpg`). C shows the whole day without scrolling, with labels over pebbles and hour marks.

On the phone with a timer running, B and D keep the time in view while another tab is open, in both the Grid and the Pebbles. A shows it on the Focus tab of the Grid but not outside the jar in the Pebbles. C shows it in neither.

Read in each run's `capture.json` and not checked again: build, type check, lint and console pass, and axe reports no violation at 375, 768 and 1280 px.

## What I could not verify

- Motion as a video: the materials hold none, so I judged movement from the logged animations and from still frames.
- Axe: I ran no scan of my own.
- A screen reader: I read the live messages and the names of controls, not the spoken result.
- Touch: the phone views were driven by emulated taps in a desktop browser, not on a phone, and I did not test a drag or a scroll by touch.
- Wheel scrolling was measured in the panels under the pointer and on the pages at 1280 px, not in every panel.

## Ranked defects

### A

1. Punch, 375 px: one stacked page of 2333 px, with the queue near its end.
2. Nocturne, 375 px: a tap in the agenda turns a ring that is out of view.
3. Grid and Tide: no entry transition.
4. Tide, 375 px: a 1566 px page keeps the shelf about two screens from the river.
5. Pebbles, 1280 px: the lower halves of the pile and the jar are empty.
6. Tide, 375 px: six actions in two rows push the timer below the first screen.
7. Grid, 375 px: Done runs into Average 4:21 in the week.
8. Punch: a wrong command clears the typed text.

### B

1. Punch, 375 px: the actions of the selected task are far down a 1741 px page.
2. Grid: the now line runs through the title of the current task.
3. Pebbles, 1280 px: the week panel is empty below about 610 px, and so is the lower pile.
4. Pebbles, 1280 px: the last label is cut at the foot of the stream.
5. Nocturne, 1280 px: the week leaves about a fifth of the screen empty.
6. Tide, 1280 px: the actions sit at the right edge, away from a block on the left.
7. Punch: the error text is red, a colour used nowhere else.

### C

1. Punch, 1280 px: the date row pushes the card down, and the day is cut at 17:00.
2. Tide, 375 px: a started timer counts at the end of a 1525 px page.
3. Grid: the actions of a task are plain text rows far from it.
4. Punch: the timer shows no colon.
5. Nocturne, 1280 px: the page grows and gains a scroll bar after a drop.
6. Grid, Tide and Pebbles: no entry transition.
7. Nocturne, 375 px: a tap in the agenda turns a ring that is out of view.
8. Tide, 1280 px: a browser scroll bar sits under the river.
9. Pebbles: labels cover pebbles and hour marks, and one title is truncated.

### D

1. Tide, 1280 px: the floating actions cover the title of the focus card, and the card does not follow the selection.
2. Tide: no entry transition.
3. Nocturne, 1280 px: the central readout stays on the clock when another task is selected.
4. Pebbles, 1280 px: five pebbles are spread over the full height of the tray.
5. Pebbles: the menu covers the pebbles before the selected one.
6. Grid, 375 px: the first message covers the date and Add task.
7. Punch, 1280 px: an empty area at the lower right beside the dense card.
