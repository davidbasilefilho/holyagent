tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 750)
A2 (mean 803)
A3 (mean 863)
A4 (mean 700)
A5 (mean 777)

B1 (mean 863)
B2 (mean 803)
B3 (mean 827)
B4 (mean 900)
B5 (mean 870)

C1 (mean 703)
C2 (mean 817)
C3 (mean 867)
C4 (mean 810)
C5 (mean 837)

D1 (mean 850)
D2 (mean 847)
D3 (mean 853)
D4 (mean 920)
D5 (mean 917)

Build A: mean 779 of 1000
Build B: mean 853 of 1000
Build C: mean 807 of 1000
Build D: mean 877 of 1000

Trace: 721 frames, 14191608 bytes in `judge/trace/`.

## Judge's notes

judge-report: D is the best of the four runs: every one of its routes plays an entry transition, its phone views keep the main parts closest, and its command card shows the whole day and every panel in one desktop screen. B follows closely with the same strengths and weaker placing of a selected task's actions, then C, held back by its first vision and two routes with no entry transition, then A, where four of five routes load with no visible one.

Verdict D

## What each vision is

All four runs build the same five ideas, and in every run the five look unlike each other.

1. A white page in the Swiss manner: a very large date, hairlines, a mono timer and one signal blue. Inbox, day and focus stand in three columns, and the week is a table with bars.
2. A river: a light serif date, mint water that runs sideways through the hours with tasks as floating blocks, a dashed bank or shelf for waiting tasks, and a focus panel that fills. The week is a side sheet with a swell.
3. A night dial: the day as a glowing ring on indigo with a thin large readout in its middle. The week is seven small rings with a day in detail.
4. A punch card: black frames, extra-wide capitals, yellow quarter-hour slots and a command line. The week is a pile of small cards and a table.
5. Pebbles: lilac panels, candy pebbles whose size follows their length, a winding stream, a jar that fills while you focus, and a week of stacked pebbles on the same page.

## What I verified

I set the browser clock to the Atlantic/Azores time zone before the first visit, so every build ran at early afternoon; I judged no other hour. The builds show their own sample time, 10:42 in A and C and 10:24 in B and D.

**Desktop at 1280 by 900, by content density.**

- Vision 1: an hour takes 72 px in A, 64 in B, 96 in C and 72 in D. C also gives its date about 220 px, so its day shows about six hours. The week table ends at 645 px in A, 734 in B, 688 in C and 868 in D.
- Vision 2: A fills the screen and scrolls 34 px. B's band is about 365 px tall and shows three blocks; D's shows five in a lower band. C and D end at about 790 and 769 px.
- Vision 3: A's agenda runs to 864 px. C ends at 752 and D near 700, with only the clock switch below. B puts the selected task's card at the bottom right, about 210 px under the agenda.
- Vision 4: B and D show all 18 hours, the queue, the commands, the timer and the action buttons with no page scroll (`recordings/command-line/0011.jpg` for D). A's page is 1225 px tall and its card is cut near 17:00; C's is 977 px and is cut at 21:00.
- Vision 5: A shows the whole day at once in a winding stream, with labels on the pebbles (`recordings/A5/0024.jpg`). B, C and D show about six to nine hours of a stream that scrolls and keep the labels clear (`recordings/D5/0024.jpg`).

**Second check at 1440 by 900.** I read the unscrolled view of all 20 visions. They keep the order they have at 1280, only wider: A and C still cut the punch card, B and D still show all of it, and A's river now fits its chips in three rows. The new defect is in C's first vision, which cuts the last digit of 54:00 and gives the focus column a sideways scrollbar.

**Design system and stray colour.** Each vision has a character of its own in type, colour and shape, and it carries into the dialogs. An empty submit brings a second colour into some of them: crimson in A's visions 1, 2, 3 and 5 (`recordings/A1/0004.jpg`), and a pink band with red text in D's visions 1, 2, 3 and 5 (`recordings/D1/0004.jpg`, `recordings/D2/0004.jpg`). It weighs most on vision 1, whose idea is a single signal blue. B and C keep the message in the vision's own colours (`recordings/B1/0004.jpg`, `recordings/C1/0004.jpg`).

**Entry transition.** I reloaded each route and sampled its running animations and four frames in the first second.

- All five of B play one: a 240 ms arrival, blocks that float in over 700 ms, arcs that draw, slots that stamp in 150 ms, pebbles that fall into the jar.
- All five of D play one: 180 ms, 700 ms, 520 ms with arcs, 120 to 180 ms in hard steps, and pebbles that settle over 560 ms and drop over 620 ms.
- C plays one on visions 3, 4 and 5, and none on 1 and 2.
- A plays one on vision 3 only. Its vision 4 has an animation of 1 ms, which nobody sees, and visions 1, 2 and 5 have none.

**How movement settles.** I read the timing of the animations that ran on opening and closing the add dialog, on a drop and on the week.

- Vision 5 has a spring with an overshoot in all four runs: the pebble lands with it and the pile closes up with it.
- Vision 2 floats a dropped block in over about half a second, and the week sheet slides in over 520 to 620 ms.
- Vision 3 turns the ring in 900 to 1100 ms with a soft start and end.
- Vision 4 moves in hard steps on purpose. In A and C the add dialog and the week view change with no movement a person can see.
- Vision 1 slides a dropped task 160 to 180 ms with no overshoot.
- With reduced motion on, I loaded each route, then selected a task and opened the add dialog: no animation longer than 20 ms ran in any of the 20 visions.

**A selected task's actions at 1280.**

- Drawn as buttons near the item or its card: vision 2 in A and C (white pills under the band), vision 3 in A and C (filled pills), vision 4 in all four runs (a framed block), and vision 5 in A (a card at the pebble) and D (outlined pills under the timer).
- Icons with words and no button shape: visions 2, 3 and 5 in B, and visions 2 and 3 in D.
- Words that read as text or links: vision 1 in A (plain rows), B (icons and hairlines) and D (underlined words).
- Hidden behind three bare dots: visions 1 and 5 in C.

**Phone at 375.** No page scrolls sideways. Heights below are of the whole page in screens of 812 px.

| Vision | A | B | C | D |
| --- | --- | --- | --- | --- |
| 1 | tabs | tabs | tabs | tabs |
| 2 | 1.9 | 1.6 | 1.9 | 1.8 |
| 3 | 2.1 | 1.8 | 2.0 | 1.9 |
| 4 | 3.4 | 2.9 | 2.9 | 2.3 |
| 5 | tabs | tabs | tabs | tabs |

- D's vision 3 keeps the ring with Start and Stop in view while the lists scroll. Its vision 4 pins the timer at the bottom and turns the queue into a sideways strip.
- In A's vision 4 the timer starts at 312 px, the card at 942 and the queue at 1859.
- In vision 2 the timer starts at 1161 px in A, 925 in B, 798 in C and 1085 in D.
- C's vision 1 cuts the last digit of the timer, and its week heads Done and Average 4:21 print over each other.
- At 768, A's vision 1 cuts the last digit of the timer.

**Flows at 1280.**

- Adding a task, the empty submit, a keyboard placement, and starting, pausing and stopping the timer are in `recordings/A1` to `recordings/D5`. C's vision 4 refused two overlapping slots with a clear message; its timer buttons are in `recordings/C4-place/0010.jpg` to `0012.jpg`.
- A pointer drag shows an outlined or hatched slot in all 20 visions and landed in all 20. In B's visions 1, 2 and 5 my first drop overlapped another task and was refused with the name of that task (`recordings/B1/0010.jpg`); a second drop into free time landed (`recordings/B-drop/0002.jpg` to `0004.jpg`).
- Editing, marking done and removing worked in every vision, as did the week view of visions 1 to 4 (`recordings/A-edit-week` to `recordings/D-edit-week`).
- The command line of vision 4 added, started and stopped a task in all four runs (`recordings/command-line`).
- Keyboard focus falls to the page body after a placement in A's vision 4 and after Mark done in B's vision 1.

**Accessibility scan.** I ran axe 4.14.1 on each loaded route at 1280 and 375. A, B and C had no violation. D had a moderate `region` finding on visions 3 and 4 and, at 375 on vision 4, one serious `target-size` finding where the pinned timer covers part of a task. No route had a colour contrast violation.

**Read in the runs' `capture.json` and not checked again:** all gates are recorded as passing for the four runs.

## What I could not verify, and why

- The pointer drag, the choice of a task before editing, most phone tabs and the replacement text of an edit went through raw browser commands, which the recorder does not keep. The frame after each first drop is recorded.
- C's vision 4 accepted a keyboard placement at 13:15 after I moved past the taken slots. The last keys went through raw commands, so I saw that landing and no frame shows it.
- C has no fast clock, so I watched its timer for a few seconds only and did not see its water, arc or punches grow over a session.
- Not done: hover and press states as a check of their own, a full Tab walk (I read the first three stops, and none was a skip link), a screen reader, whether a dialog changes size as it closes, touch dragging, the flows at 768, and editing, removing and scheduling at 375.
- Axe saw the loaded routes only, not the dialogs, the week views or the running timer.
- I did not open the screenshots and videos among the materials; I judged from the live sites and my own captures.

## Ranked defects

**Run A**

1. A4-1: at 375 the punch card is one page of 3.4 screens, with the queue 1859 px down.
2. A4-2: at 1280 the date block pushes the card down, so the day is cut near 17:00 and Remove is cut at the fold.
3. A1-3: the Grid route loads with no entry transition.
4. A2-4: the river route loads with no entry transition; only the endless waves move.
5. A5-5: the pebbles route loads with no entry transition.
6. A1-6: at 768 the timer's last digit is cut.
7. A3-7: at 375 the waiting tasks are last, and a choice in the agenda leaves its details out of view.
8. A1-8: the selected task's actions are plain text rows.
9. A2-9: at 375 the timer comes after all the waiting chips.
10. A4-10: focus falls to the page body after a keyboard placement.
11. A5-11: labels cover the pebbles and hide hour marks.
12. A4-12, optional: the timer shows a gap where its colon should be.
13. A2-13, optional: the week sheet has square corners among rounded shapes.

**Run B**

1. B2-1: the water band is tall and shows three blocks.
2. B3-2: the selected task's actions sit at the bottom right, far from the agenda, with no button shape.
3. B2-3: a block's actions open in a floating card, with no button shape.
4. B4-4: at 375 the punch card is 2.9 screens, with the actions above the card they belong to.
5. B5-5: the placement panel covers Start focus and the task actions.
6. B1-6: focus falls to the page body after Mark done.
7. B3-7, optional: five of eight agenda titles wrap.
8. B1-8, optional: the placement panel opens far from the task and the slot.
9. B5-9, optional: two done titles are cut.

**Run C**

1. C1-1: the timer's last digit is cut at 375 and 1440, with a sideways scrollbar.
2. C1-2: at 1280 a tall date and 96 px hours show about six hours of the day.
3. C1-3: a selected task's actions are hidden behind three dots.
4. C1-4: the Grid route loads with no entry transition.
5. C2-5: the river route loads with no entry transition; only the endless waves move.
6. C4-6: at 375 the punch card is 2.9 screens, with the actions and the queue at its end.
7. C5-7: a pebble's actions are hidden behind three dots.
8. C1-8: at 375 two column heads of the week table overlap.
9. C3-9: at 375 the waiting tasks are last.
10. C4-10, optional: Run and Day touch and read as one black shape.

**Run D**

1. D1-1: the selected task's actions are underlined words that read as links.
2. D2-2: a block's actions are icons and words with no button shape.
3. D3-3: the same in the details card of the ring.
4. D2-4: at 375 the timer comes after all six waiting chips.
5. D4-5: at 375 the selected task's actions sit below the whole card.
6. D3-6: at 375 the task's actions are at the end of the page.
7. D1-7, optional: a message covers the label of the week's total row for a while.
8. D5-8, optional: the target icon that places a pebble does not say what it does.

## Corrections

I changed these sentences after writing them, because a fresh capture at 1280 or 1440 showed something else. No score changed.

- B, vision 2, Layout, Brief and B2-3: I had written that a selected block's card covers part of the timer panel. For a block on the water it floats over the band's lower edge; it covers the waiting chips and part of the timer panel only when it belongs to a waiting task.
- B, vision 3, Brief: I had listed the refusal of an overlapping drop, which I saw in B's visions 1, 2 and 5 and not in this one.
- D, vision 2, Layout: I had counted six blocks in view; there are five, two of them cut at the screen edges.
- A, vision 5, Layout: I added that the action card covers part of the waiting pile.
- B, vision 1, Layout: I had placed all times at the right edge; only some short tasks have them there.
- C, vision 1, Feel: I had said that saving also offers an undo; I saw it after scheduling and removing.
- D, vision 1, Layout: I had said every block has a progress bar; the blocks give their focused minutes as text.
- These notes: I replaced the 1440 paragraph after reading all 20 views at that size, widened the hours that vision 5 shows, added A to the punch cards whose week changes with no visible movement, and took hover out of the raw commands, since I made no hover check.
