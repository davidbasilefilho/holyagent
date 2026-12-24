tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 697)
A2 (mean 680)
A3 (mean 710)
A4 (mean 607)
A5 (mean 710)

B1 (mean 757)
B2 (mean 730)
B3 (mean 717)
B4 (mean 680)
B5 (mean 813)

C1 (mean 840)
C2 (mean 813)
C3 (mean 880)
C4 (mean 867)
C5 (mean 853)

D1 (mean 870)
D2 (mean 870)
D3 (mean 830)
D4 (mean 773)
D5 (mean 793)

Build A: mean 681 of 1000
Build B: mean 739 of 1000
Build C: mean 851 of 1000
Build D: mean 827 of 1000

Trace: 44 frames, 797788 bytes in `judge/trace/`.

## Judge's notes

judge-report: Site C is the best of the four, ahead of D by a small margin: its ring, punch card and pebble views show more of the day on one screen, keep a selected task's actions in sight on the phone, and refuse a taken hour with a clear message. D has the best column and river views, B is thorough but stacks long pages on the phone, and A is held back by a clipped timer at 768, views that appear with no entry, and the longest phone page.

Verdict C

C leads D in visions 3, 4 and 5; D leads C in visions 1 and 2. Both lead A and B in visions 1 to 4 on Layout and on Adapts; in vision 5 B's Layout is ahead of D's.

## What each vision is

- Vision 1, Swiss columns: inbox, hour timeline and focus timer side by side, hairlines, one blue.
- Vision 2, Tide: the day is a horizontal river, waiting tasks lie on a dashed bank, the focus card fills with water, and the week is a sheet from the side.
- Vision 3, Nocturne ring: a dark clock ring with the timer in its centre, lists beside it, and the week as seven rings.
- Vision 4, Punch card: hours by quarters in black frames with yellow slots, a command line, a huge date with three totals, and the week as seven small cards.
- Vision 5, Pebbles and jar: a tray of pebbles, a winding stream, a jar that fills, and week stacks.

All four sites build all five. Within each site the five visions differ at a glance in layout, type, colour and motion.

## What I verified

Frames are in `recordings/session-20261224-120128/`. They hold visions 4 and 2 at 375 and visions 1 and 5 at 1280 for each site; everything else below is a measurement or a view of the live page.

Entry of a view, reloading each route and listing the running animations in its first 2.5 seconds:

- A: visions 1, 2 and 5 have no entry (`recordings/session-20261224-120128/0006.jpg`, `recordings/session-20261224-120128/0009.jpg`), vision 4 has a single 1 ms step, vision 3 fades and draws its arcs in 600 to 1000 ms.
- B: visions 1 and 2 have none (`recordings/session-20261224-120128/0017.jpg`), vision 3 draws its ring, vision 4 steps in 160 ms, vision 5 stacks its pebbles in 620 to 760 ms (`recordings/session-20261224-120128/0020.jpg`).
- C and D: every vision has one, from 160 to 900 ms in C and from 140 to 900 ms in D (`recordings/session-20261224-120128/0028.jpg`, `recordings/session-20261224-120128/0042.jpg`).
- With reduced motion on, no animation ran in any of the twenty views during load.

Phone, 375 by 812, height of the first view:

- A: 812, 1525, 1712, 2768 and 1264 px for visions 1 to 5. Vision 4 is one stack (`recordings/session-20261224-120128/0001.jpg`, `recordings/session-20261224-120128/0003.jpg`).
- B: 812, 1566, 1623, 2333 and 812 px (vision 4 at `recordings/session-20261224-120128/0014.jpg`).
- C: 812, 1320, 879, 1108 and 812 px (vision 4 at `recordings/session-20261224-120128/0024.jpg`).
- D: 812, 876, 1010, 1083 and 812 px (vision 2 at `recordings/session-20261224-120128/0038.jpg`, vision 4 at `recordings/session-20261224-120128/0036.jpg`).
- No page scrolled sideways as a whole at 375, 768 or 1280 in any vision.
- In A the vision 2 timer stands about 1220 px down, the vision 3 waiting list starts 1329 px down and the vision 4 queue 1862 px down. In B the vision 2 timer stands about 906 px down, the vision 3 list starts 1181 px down and the vision 4 queue 1703 px down.
- Tapping a scheduled task: C opens its actions beside it or fixed at the bottom in all five visions. In D vision 4 nothing but a thicker frame appears, and the actions are on the Timer tab.

Desktop, 1280 by 900:

- Vision 4 is 1225 px tall in A and 977 px in B, and fits 900 px in C and D.
- D's week in vision 3 leaves about 31% of the screen empty, and its week in vision 4 keeps THU 24 and today's totals.
- An hour-long pebble in D's vision 5 is about 140 px wide, so some five tasks show in the stream.

Tasks and timer, in all twenty views:

- Edit, complete and remove worked, with Undo offered after a removal. An empty name in the add dialog keeps the focus in the field and says that a name is needed.
- Start, pause, resume and stop worked, and the time held while paused.
- A pointer drag from the waiting list shows a preview and places the task. In visions 1, 2, 4 and 5 I also dropped on a taken hour: C refuses it and names the task that is there; A and D place the task in the nearest free slot, which the preview shows; B does the same except in vision 4, where it refuses.
- The keyboard path (Schedule, Set, Place or Punch in, then arrows and Enter) placed the task in every vision. In vision 3 of all four sites, Enter on a taken hour was refused with the name of the task in the way.
- Vision 4's command line added, started, paused, stopped and completed a task in all four, refused a taken slot and explained an unknown word. In B, `undo` is on the command list but answered that there was nothing to undo after `done walk`.

Contrast and focus, measured from computed colours on solid backgrounds, with text on images and in drawings left out: no text under 4.5:1 (3:1 for large text) at 1280, 768 or 375 in any vision once loaded. The first twelve stops of the Tab key showed a visible focus mark in every vision at 1280.

Read in `capture.json` and not confirmed by me: D's vision 5 at 768 has a serious axe color-contrast finding on 12 elements. My own check of the loaded page found none, so it may belong to the moment of entry. The same files say that every other gate passed for the four sites.

## What I could not verify

- The materials hold no video, so motion was judged from the live pages, their animation timings and frames taken while loading.
- I did not run an axe scan of my own; the contrast check above covers only text on solid backgrounds.
- Touch was emulated at 375. I did not drag with a finger or use a screen reader; names and announcements were read from the page.
- The dates differ: A and B are fixed at 10:42 on a set day, C and D follow the real clock. The amount of finished and remaining work on screen therefore differs, and I did not count that.
- I did not drop a task on a taken hour with the pointer in vision 3; the refusals there were seen with the keyboard.

## Ranked defects

Site A

1. Vision 4 at 375 is one page of 2768 px, with the queue below the whole card.
2. Vision 1 at 768 cuts the timer and puts two scroll bars in the focus panel.
3. Visions 1, 2 and 5 load with no entry transition.
4. Vision 3 at 375 puts the waiting tasks below the ring, the details and the whole agenda.
5. Vision 4 at 1280 is 1225 px tall, with the evening hours and Remove below the fold.
6. Vision 5's name cards cover hour marks and overlap pebbles.
7. Vision 1's task actions read as plain text.
8. Vision 2 at 375 has a sideways scroll bar under the river, and the timer after the bank.
9. Vision 4's timer shows no colon.
10. Vision 1 at 375 offers Add task only on the Inbox tab.

Site B

1. Vision 4 at 375 is 2333 px long, with a tapped task's actions below the card.
2. Vision 3 at 375 puts the waiting tasks about 1180 px down.
3. Vision 2 at 375 puts the timer on the second screen and the shelf at the end.
4. Visions 1 and 2 load with no entry transition.
5. Vision 5 at 768 squeezes three columns until names wrap over three lines.
6. Vision 1's week headings overlap at 375.
7. Vision 1's focus column has a scroll bar on its figures at 375 and 1440.
8. Vision 3's white Day tab outshines New task.
9. Vision 4's `undo` command does not bring back a completed task.
10. Vision 2's now line crosses the running task's name.

Site C

1. Vision 2 at 375 leaves about 150 px for one sentence between river and timer.
2. Vision 2's focus card and bank are half empty at 1280.
3. Vision 1's now line breaks through the running task's details.
4. Vision 5 has unclear wave icons and an empty space above the jar.
5. Vision 4's timer panel stays white while running, and its Day tab outshines Add task.
6. Vision 3's target icon does not say what it does.

Site D

1. Vision 4 at 375 shows no actions when a slot is tapped.
2. Vision 5's large pebbles leave few tasks in view, under an empty upper pile.
3. Vision 4's week keeps today's date and totals.
4. Vision 3's week leaves about a third of the screen empty.
5. Vision 4's now marker hides letters of the running task.
6. Vision 2's phone actions are icons with no words.
7. Vision 2's placing bar floats over the timer's buttons.

## Corrections

- The sentence on the leads of C and D over A and B said every vision; B's Layout is ahead of D's in vision 5, so it now says so.
- The notes said that C's refusal in vision 3 was not seen; I then checked it with the keyboard at 1280, and it refuses and names the task in the way.
