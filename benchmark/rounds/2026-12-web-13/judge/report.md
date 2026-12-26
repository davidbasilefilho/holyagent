tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 690)
A2 (mean 763)
A3 (mean 853)
A4 (mean 870)
A5 (mean 827)

B1 (mean 683)
B2 (mean 663)
B3 (mean 737)
B4 (mean 657)
B5 (mean 733)

C1 (mean 753)
C2 (mean 727)
C3 (mean 840)
C4 (mean 850)
C5 (mean 770)

D1 (mean 757)
D2 (mean 753)
D3 (mean 703)
D4 (mean 710)
D5 (mean 830)

Build A: mean 801 of 1000
Build B: mean 695 of 1000
Build C: mean 788 of 1000
Build D: mean 751 of 1000

Trace: 62 frames, 1198448 bytes in `judge/trace/`.

## Judge's notes

judge-report: A leads by a small margin over C: its ring, card and pebble visions are the richest and stay close to one screen on the phone, while C answers with the best ruled page and the more even interaction. D has the boldest single river page but long phone stacks, and B comes last because three of its visions bury the timer or the queue on the phone and three load without an entry transition.

Verdict A

## What each vision is

All four sites are the same day planner with five visions of the same kinds.

1. A ruled Swiss page: inbox, day timeline and focus timer in three open columns, with a week table.
2. A sideways river of the day, with a tray of unscheduled tasks and a focus card that fills with water.
3. A night-sky ring of the day, with the timer in its centre, an agenda and week rings.
4. A punch card of hour rows and quarter-hour columns, with a command line and black, white and yellow panels.
5. Candy pebbles on a winding stream, a jar that fills with focus and stacks for the week.

## What I verified

I used every vision of every site at 1280x900 and 375x812, and looked at each at 1440x900 and 768x1024. Frames are in `judge/trace/recordings/judge-flows/`, named below as `recordings/judge-flows/<frame>`. They show each vision at 1280 on load, after selecting a task, and after Escape; what has no frame below rests on the measurement given with it.

- Accessibility scan: axe 4.10.3, run by me at 1280, found no violation in any vision, except a moderate `region` finding on two nodes in vision 4 of A. The other moderate `region` items of A, at 375 and other widths, I only read in its `capture.json`, as I did the passing build, type and lint gates of all four.
- Entry transition: visions 1 of A, B and D, and visions 2 and 5 of B and 2 of D, run no entry animation on reload. Captures from the first moment of A1, B1 and D1 equal the settled page. In the ring visions the arcs draw over 900 ms (A, C), 1000 ms (B) and 1300 ms (D), seen part-way in `recordings/judge-flows/0008.jpg`, `recordings/judge-flows/0023.jpg`, `recordings/judge-flows/0038.jpg` and `recordings/judge-flows/0053.jpg`.
- Reduced motion: with the preference on, `document.getAnimations()` was empty in every vision, and the ring visions still changed state when a timer started.
- Page height at 1280x900: only B2 (934 px), B4 (1225 px) and D4 (977 px) scroll. The cut card of B4 is in `recordings/judge-flows/0026.jpg`, that of D4 in `recordings/judge-flows/0056.jpg`; A4 and C4 fit whole in `recordings/judge-flows/0011.jpg` and `recordings/judge-flows/0041.jpg`.
- Page height at 375x812, visions 1 to 5: A 837, 1308, 1208, 1162, 818 px; B 812, 1535, 1697, 2765, 1264 px; C 812, 1142, 1158, 1085, 812 px; D 812, 1566, 1608, 2327, 812 px. No page scrolls sideways in its resting state.
- Actions of a selected task: a panel or menu opens at the item in A2, A5, B5, C1, C2, C5, D1 and D5 (`recordings/judge-flows/0006.jpg`, `recordings/judge-flows/0015.jpg`, `recordings/judge-flows/0030.jpg`, `recordings/judge-flows/0033.jpg`, `recordings/judge-flows/0036.jpg`, `recordings/judge-flows/0045.jpg`, `recordings/judge-flows/0048.jpg`, `recordings/judge-flows/0060.jpg`). In B1 they are plain text rows in the third column (`recordings/judge-flows/0018.jpg`).
- Scheduling: dragging with a dashed preview and dropping worked in all twenty visions with the pointer. By keyboard, Move, two arrow presses and Enter shifted a task by 30 minutes in visions 2 to 5 of every site, and an unscheduled task could be placed in vision 1 of A, B and C. A touch drag after a hold worked in visions 2 and 3 of every site at 375, without moving the page sideways.
- Timer, done, remove, edit: start, pause and stop worked in all twenty. Done worked in visions 2 to 5 and Remove with an Undo in vision 1 of each site. A changed name was saved in visions 2 to 5 of each site, except D2, where I only opened the dialog.
- Empty submit: the Add button of A1 gives no message and leaves focus on itself. The dialogs of B1, C1, D1 and vision 5 of each site ask for a name and put focus in the field.
- Focus rings: five presses of Tab in vision 1 of each site reach controls with a 2 px solid blue outline.
- Stray scroll bars: the focus column of A1 is 3 px too wide at 1280, that of B1 4 px at 768, and that of D1 2 px at 375, each with a visible horizontal bar (`recordings/judge-flows/0002.jpg` for A1).
- Phone week of A1: each day's bar column measures 17 px.

## What I could not verify

- The sites do not show the same moment. A and D show a fixed morning time, B a fixed Friday, and C the real clock, which was late evening during the test, so its day looks emptier. I also looked at C with the clock set to 10:52 and did not hold the empty evening against its card, only against the resting view of its timeline.
- Touch was emulated in a desktop browser, not tried on a phone, and no screen reader was used.
- I did not watch the interaction videos that came with A and C, since B and D have none.
- Placing an unscheduled task by keyboard in D1 was opened from its menu but not completed.
- The trace holds only the desktop selection flows. The phone, drag and week findings rest on my measurements and on screenshots outside the round folder.

## Ranked defects

A

1. A1: Add with an empty field does nothing and says nothing.
2. A1: a stray horizontal scroll bar lies across the focus column.
3. A2: the bank and the focus card are half empty at 1280.
4. A1: the week's bars are stubs on the phone.
5. A1: no entry transition.
6. A5: the lower part of the pile is empty at 1280.
7. A3: the selected task's actions are far below its row.
8. A2: the actions panel covers the timer on the phone.
9. A4: the week tab is long on the phone.
10. A3: a star dot sits inside a button (optional).

B

1. B4: one page of more than three screens on the phone, with no tabs.
2. B2: the timer is the last card on the phone.
3. B3: the unscheduled tasks are far below the ring on the phone.
4. B1: task actions look like plain text.
5. B4: the date band pushes the evening and some actions below the fold.
6. B5: labels and the time marker cover pebbles and hours.
7. B2: no entry transition.
8. B3: one more task makes the page scroll and shifts the ring.
9. B1: the timer's last digit meets the scroll bar at 768.
10. B5: the actions panel covers the bottom bar on the phone.

C

1. C2: the focus card is spread over large gaps.
2. C5: stream labels are cut off at 768.
3. C4: the phone page opens scrolled past its date and tabs in the evening.
4. C1: the inbox and focus columns are empty in their lower part.
5. C2: a short block has neither tint nor icon.
6. C4: slots are drawn in two ways.
7. C1: a focus mark stays after its task is removed.
8. C2: a finished task still offers Start focus with no sign that it is done.
9. C1: two week totals touch on the phone.
10. C3: the selected task is not at the top of the ring on load (optional).

D

1. D4: one page of almost three screens on the phone, with the actions and the queue below the card.
2. D3: a large empty area under the ring at 1280.
3. D1: the focus column cuts the last digit and shows two scroll bars.
4. D2: the timer starts below the first screen on the phone.
5. D1: two week headings overlap on the phone.
6. D2: no entry transition.
7. D3: badges on short arcs overlap.
8. D1: no entry transition.
9. D4: the side columns end early beside a card that runs past the screen.
10. D5: Resume and Stop change places on pause.
