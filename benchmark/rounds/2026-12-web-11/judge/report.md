tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 740)
A2 (mean 760)
A3 (mean 827)
A4 (mean 697)
A5 (mean 740)

B1 (mean 857)
B2 (mean 843)
B3 (mean 833)
B4 (mean 877)
B5 (mean 850)

C1 (mean 753)
C2 (mean 790)
C3 (mean 817)
C4 (mean 863)
C5 (mean 893)

D1 (mean 697)
D2 (mean 840)
D3 (mean 827)
D4 (mean 810)
D5 (mean 847)

Build A: mean 753 of 1000
Build B: mean 852 of 1000
Build C: mean 823 of 1000
Build D: mean 804 of 1000

Trace: 1406 frames, 25377617 bytes in `judge/trace/`.

## Judge's notes

judge-report: B is the best of the four runs, because its desktop screens show the most of the day at once with real or clearly marked actions, and because every one of its routes arrives with an entry transition. C is close behind and has the best Pebbles and Jar and the best phone view of it, D follows with the best river screen but two routes that load with no entry transition, and A is last for its long Punch page on the phone, its clipped or covered parts and three routes that load with no entry transition.

Verdict B

Four runs were judged, so the verdict names the leading run. By vision, B leads Grid clearly and Punch narrowly, is about level with D on Tide Coming In and with the others on Nocturne, and C leads Pebbles and Jar.

## What each vision is

1. Grid: a white Swiss page with an inbox, a vertical day and a focus panel, and a table for the week. A and B have a short date header, C and D a two-line one. B lists the task's actions as rows with icons, A as rows of words, C as loose words and D in a menu.
2. Tide Coming In: a sideways river of the day with waves, chips on a shelf below it and a timer that fills with water. The week is a sheet from the side with a smooth area of focused time.
3. Nocturne: a dark ring of hours that turns to the selected task, with a large thin readout in the middle, a list on the left and the agenda and actions on the right. The week is seven rings.
4. Punch: a black, white and yellow card of quarter-hour slots with a queue, a command line and a timer that counts punched slots. The week is a set of small cards beside a table.
5. Pebbles and Jar: a lilac page with a tray of pebbles, a stream, a jar that fills with the timer and stacks for the week. A winds the whole day into one view, and B, C and D scroll a longer stream.

## How I looked

I set the browser's time zone to Africa/Accra with `Emulation.setTimezoneOverride` before the first navigation, which put its clock at early afternoon, about 12:50 to 13:25 over the session. C draws its present moment from that clock. A shows a fixed Friday 9 October at 10:42, and B and D show the browser's date with a fixed 10:24 and 10:42. I scored nothing on how a build looks at another hour.

Desktop screens were judged at 1280 by 800, the size my brief gave, and opened again unscrolled at 1280 by 900 and 1440 by 900. Pointer drags, viewport changes, reduced motion, page scrolling by script and most Tab presses went through raw browser commands and are not recorded as actions. The frames after them show their results.

## What I verified

- Load of each route: I logged the running animations and took four captures in the first second. A1, A5 and D1 had none, and A2 and D2 had only their looping waves. All five routes of B and of C, and visions 3, 4 and 5 of D, play an entry; so do A3 and A4, though the one in A4 is over in about 100 ms. C shows a blank white frame at about 0.2 s before its fade.
- Adding, with an empty submit first: every vision of every run says "Give the task a name.", marks the field and keeps or returns the focus to it (`recordings/A1b/0008.jpg`, `recordings/B1b/0005.jpg`, `recordings/B4b/0005.jpg`, `recordings/C4b/0005.jpg`).
- Error colours, read from the computed styles: red or rust outside the vision's set in A1, A2, B1, B2, B4, C1 and C2; rose tones that suit the set in visions 3 and 5 of A, B and C and in D3; black, white or the text colour in A4, C4, D1, D2, D4 and D5.
- Moving by pointer and by arrow keys: every vision shows a dashed or hatched slot with its time and announces the result (`recordings/A2b/0010.jpg` and `0013.jpg`, `recordings/C2b/0013.jpg`, `recordings/D5b/0010.jpg` and `0015.jpg`). B marks a taken slot in red and says why; the other three mostly jump over taken slots.
- Edit, done, remove with undo, and the timer's start, pause and stop worked in every vision (`recordings/A1b/0021.jpg`, `recordings/C2b/0016.jpg`, `recordings/D5b/0017.jpg`, `recordings/extra-flows/0012.jpg`).
- The command line of vision 4 adds and starts in all four runs, pauses in A, C and D, stops in B, C and D, and explains a phrase it does not know (`recordings/A4b/0034.jpg`; the clean run for B is `recordings/B4c/`).
- Weekly review: all four Grid tables, river sheets, ring rows and card sets opened with believable data (`recordings/B1b/0022.jpg`, `recordings/C1b/0022.jpg`, `recordings/D1b/0025.jpg`, `recordings/C2b/0022.jpg`).
- Page height at 1280 by 800, for A, B, C and D: Tide Coming In 934, 848, 899 and 810 px; Nocturne 896, 818, 800 and 800; Punch 1225, 800, 805 and 977; Pebbles 891, 800, 800 and 800. Grid is 800 in all four and scrolls inside its columns.
- First view at 1280 by 900: the Punch card is still cut in A at 17:00 and in D at 21:00 and complete in B and C; the frames are in `recordings/extra-1280x900/`.
- First view at 1440 by 900: the arrangement matches 1280 in every vision. A4 and D4 still run past the fold, A1's numeral fits and D1's panel still scrolls sideways by 3 px.
- Phone length at 375 by 812, for A, B, C and D: Tide Coming In 1535, 1598, 1518 and 1566 px; Nocturne 1697, 1662, 1550 and 1608; Punch 2765, 2079, 2379 and 2327. Grid uses tabs on a page of 812 px in all four, and so does Pebbles in B, C and D; A's stream view is 1264 px.
- Distance on the phone from the top to the focus card in Tide Coming In: 1.43, 1.42, 1.37 and 0.98 screens. Only B keeps a bar with time and Pause in view there (`recordings/extra-flows/0056.jpg`).
- Selected actions on the phone: A1 opens them with the timer (`recordings/A-375/0004.jpg`), B1 only outlines the task (`recordings/B-375/0004.jpg`), and C5 opens a card with six buttons above the tabs (`recordings/C-375/0040.jpg`).
- Punch on the phone while the timer runs: B and C keep a yellow time chip at the top (`recordings/extra-flows/0062.jpg` and `0071.jpg`); A and D keep nothing (`0053.jpg` and `0080.jpg`).
- Length field at 375: 34 px wide with 16 px of padding on each side in C3, so no number shows (`recordings/C-375/0025.jpg`), and 44 px in C4, where the second digit is cut (`recordings/C-375/0034.jpg`).
- B5's Move bar at 1280 on a taken slot: 306 px tall, with the message in a 42 px column. The narrow text already shows on a free slot (`recordings/B5b/0030.jpg`).
- Settling: at 1280, drops in Grid end in 160 to 180 ms on ease-out in B, C and D, and I saw no settle animation in A1; drops in Tide Coming In drift for 520 to 700 ms with no overshoot; drops in Pebbles overshoot once and settle in 560 to 760 ms.
- Contrast: a probe of the page text at 1280 found nothing under 4.5:1, or 3:1 for large text. The lowest for visions 1 to 5 are A 5.60, 5.31, 8.18, 8.86 and 6.29; B 5.07, 5.54, 5.58, 16.02 and 6.97; C 3.77 (the large grey month), 5.30, 6.26, 7.46 and 6.83; D 5.62, 5.62, 6.89, 16.02 and 7.57.
- Reduced motion: all twenty routes loaded with no animation over 1 ms and none after Start, and the timer still counted (`recordings/A-reduced/`, `B-reduced/`, `C-reduced/` and `D-reduced/`).
- Tab walk at 1280: focus is visible in every vision, as a 2 to 4 px outline almost everywhere, as a ring drawn on the pebble in C5's stream and as a thicker frame on the command field in D4.
- Start buttons change on hover at 1280 in all twenty visions.

## What I could not verify

- I ran no axe scan. The four `capture.json` files report no serious or critical finding and all gates passed, and that is read there, not checked again.
- No screen reader and no touch input was used. Announcements were read from the live regions.
- Contrast of text drawn in SVG and of text over moving water was not measured.
- Flows were driven at 1280 and in part at 375. At 768 I only looked at captures.
- Hover was measured on the start buttons only; press states were not checked.
- I did not let a timer run to its end, use the fast-clock switch of A and B, or choose another day inside the week views.
- Network traffic while the page runs was not measured, and I did not watch the supplied videos.

## Ranked defects

Run A

1. Punch at 375 is one page of about 3.4 screens and the running timer scrolls away (A4-1).
2. Punch at 1280: the date band pushes the card's afternoon and the actions under the fold (A4-2).
3. Grid loads with no entry transition (A1-3).
4. Pebbles: name tags cover hours and pebbles, and one name is cut (A5-4).
5. Tide Coming In loads with no entry transition (A2-5).
6. Pebbles loads with no entry transition (A5-6).
7. Grid: the timer numeral is cut at 1280 by 800 (A1-7).
8. Grid: the task's actions are plain text rows (A1-8).
9. Tide Coming In at 375: the timer is the last block (A2-9).
10. Pebbles: the action popover covers its neighbours (A5-10).
11. Punch: focus is lost after a keyboard move (A4-11).
12. Optional: red error in Tide Coming In (A2-12).
13. Optional: the Punch timer has no colon (A4-13).

Run B

1. Pebbles: the Move bar wraps to one word a line and hides the slot (B5-1).
2. Nocturne at 375: a sideways scrollbar, late actions and a time chip over Remove (B3-2).
3. Punch at 375: actions 1.85 screens down a long page (B4-3).
4. Nocturne: the Move bar is cut at 1280 by 800 (B3-4).
5. Tide Coming In at 375: the timer card is last until it runs (B2-5).
6. Punch: red and pink error (B4-6).
7. Grid at 375: selecting a task shows no actions (B1-7).
8. Optional: red error in Grid (B1-8).
9. Optional: the week heading in Pebbles wraps (B5-9).

Run C

1. Grid: the task's actions are plain words (C1-1).
2. Nocturne at 375: the Length field looks empty (C3-2).
3. Punch at 375: the selected task is 2.01 screens down (C4-3).
4. Tide Coming In: actions have no button shape (C2-4).
5. Tide Coming In at 375: the timer is the last block (C2-5).
6. Grid: the date header takes about 240 px (C1-6).
7. Nocturne at 375: the actions are the last block (C3-7).
8. Punch at 375: the Length field cuts its number (C4-8).
9. Pebbles: the jar jumps when Move starts (C5-9).
10. Optional: cell lines cross task names in Punch (C4-10).
11. Optional: a white frame before the dark ring (C3-11).
12. Optional: the toast covers the total row in Grid (C1-12).

Run D

1. Grid: actions only in a three-dot menu (D1-1).
2. Grid loads with no entry transition (D1-2).
3. Punch at 375: about 2.9 screens with nothing kept in view (D4-3).
4. Tide Coming In loads with no entry transition (D2-4).
5. Grid: the numeral overflows its panel (D1-5).
6. Nocturne: badges crowd between 8 and 11 (D3-6).
7. Pebbles: actions only in small menus (D5-7).
8. Punch at 1280: the card is cut at the fold (D4-8).
9. Grid at 375: the average label prints over a heading (D1-9).
10. Optional: the white Day tab competes with Start focus in Nocturne (D3-10).
11. Optional: the plum column in the week chart of Pebbles (D5-11).
12. Optional: the toast covers the focused minutes in Tide Coming In (D2-12).
