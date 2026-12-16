Blinding: A=holyagent, B=baseline (Anthropic frontend-design skill)

# Judge report: Tide web visions, round 2026-12-web-3 (rubric web-v1)

A1 (mean 770)
A2 (mean 783)
A3 (mean 793)
A4 (mean 770)
A5 (mean 760)
B1 (mean 757)
B2 (mean 783)
B3 (mean 750)
B4 (mean 800)
B5 (mean 740)

Build A: mean 775 of 1000
Build B: mean 766 of 1000

Verdict tie

judge-report: Verdict tie: the builds score 775 (A) and 766 (B) of 1000, a gap of 9 that is under the 25-point margin I use for indistinguishable, although A is ahead on accessibility (730 against 620), interactivity and data feedback. Both builds have five distinct, polished visions and B4 (mean 800) is the best single vision of either build, but B1, B3 and B5 announce nothing for drag or the timer and B1 and B3 shrink the controls on short blocks, while A's costs are 24-36 px touch targets at 375 and a few layout jumps.

Tie rule: the 25-point margin is my own threshold and is not in judge-web-v1.md. The raw gap is A 775.3 minus B 766.0 = 9.3 points on the unrounded run means (775 minus 766 = 9 on the rounded means above), so A is ahead by that amount and a reader who wants a strict ordering can read it as a narrow lead for A.

Criterion means (mean over the five visions, from scores.json):
- A: design-system 840, composition 790, layout 700, spacing 770, hierarchy 770, placement 690, density 710, contrast 850, responsiveness 690, interactivity 850, motion 720, accessibility 730, data-feedback 840, brief-fit 840, distinctness 840
- B: design-system 850, composition 810, layout 740, spacing 780, hierarchy 770, placement 690, density 740, contrast 740, responsiveness 740, interactivity 810, motion 730, accessibility 620, data-feedback 780, brief-fit 840, distinctness 850

## What each vision is

Build A:
- A1 Grid: Swiss black, white and blue three-column page (Inbox, vertical 6 AM-11 PM timeline, Focus) with a tabbed single column and sticky tab bar at 375; dashed-slot drag, keyboard pickup with PgUp/PgDn, confirm-before-remove, review as a bar table with a focus-by-category list.
- A2 Tide coming in: teal serif, rounded river layout with a horizontally scrolling timeline, a shelf of chips, a focus card and a Weekly review side sheet with a smooth area chart; selecting a block opens a toolbar (Done, Start focus, Move, Back to shelf, Edit, Remove).
- A3 Nocturne: dark navy 6 AM-11 PM dial with Unscheduled and Agenda lists and a details card; the dial rotates to the selection, a centre readout narrates drag previews and overlaps are refused with a message; week as seven donut rings with a day detail.
- A4 Punch: brutalist black and yellow punch card with a slash-command bar, a queue, a 15-minute slot grid, a slots-punched focus meter and a week punch-card heat map plus table; a persistent mini-timer at 375.
- A5 Pebbles and jar: lavender organic pebble pile, stream timeline and a jar that fills with the timer, tabs Today, Focus and Last week (all visible at 1280, bottom nav at 375) with a stacked pebble chart.

Build B:
- B1 Graph paper: pale green serif page with a left column (timer, Add task, Unscheduled), an Up next bar and a graph-paper vertical timeline with lanes and a highlighter fill on the focused block; Week review with tally marks, a versus-last-week table and an hour heat map.
- B2 Moon dial: dark navy 24-hour ring with a moon-phase centre, an On the dial list, Not on the dial yet, a floating timer bar at 375 and a Week view of moon rings, bars, heat map and table.
- B3 Quest log: pixel arcade page with level, XP and an energy-bar timer in the header, a horizontal track, a Quest board of cards, XP floats and a High scores tab with streak and bar chart.
- B4 Water column: teal and white app with a left rail (bottom nav and bottom sheet at 375), a timeline card, an unscheduled list, an immersive full-screen water-level Focus tab and a Week tide chart.
- B5 Train board: yellow rail-signage header with an analog clock, four named tracks, split-flap lengths on a Departures board, a header timer with Pause/Stop, a Focus card and a Punctuality report with a last-week comparison.

## What was and was not verified

Verified live (Playwright with Chromium against my own static servers, no external request or console error was logged in the flows where I collected them):
- All ten visions were opened at 375, 768 and 1280 px (viewport screenshots, overflow and tap-target audits at every width, and axe-core 4.14.1 run by me at every width).
- At 1280 every vision got the full set: add with an empty submit and a valid submit, edit, complete, remove, pointer drag, keyboard drag, timer start/pause/resume/stop, weekly review, tab walk with focus-indicator check, live-region checks (with mutation observers or polling on B1, B3 and B5), and a reduced-motion probe (computed transitions and animations with prefers-reduced-motion on and off).
- At 375 and 768 every vision got the same set: add with an empty and a valid submit, edit, complete, remove, pointer or touch drag and keyboard drag, timer start/pause/stop, the weekly review and a tab walk. A1 to A5 had it in the first pass. In a second pass I ran the remaining B combinations: B1, B2 and B3 at 375, B4 and B5 at 768, and then also B1 to B3 at 768, and B4 and B5 at 375 (B4 375 add, keyboard drag and week; B5 375 add, edit, done, remove, keyboard drag and timer). Small gaps remain: the weekly reviews at 375 and 768 were read from the first screen and a few scrolled viewport screenshots, not every fold, and the reduced-motion probe ran at 1280 only for all ten visions.
- Real touch drag through CDP touch events was run on A1, B4 (375) and B5 (375); the other 375 drags used the mouse with autoscroll.
- Timeline, dial and diagram positions use the real wall clock (about 19:30 UTC on 2026-12-16), so the evening was the current period in every vision.
Not verified:
- No screen reader or voice-control run: announcements were judged from live-region text, ARIA names and axe results, not from speech output.
- The interaction videos were not played; the 1280 capture screenshots were used only for comparison with the live pages.
- Reduced motion was checked by computed styles, not by a visual pass of every state; no other browser than Chromium and no physical touch device.
- fullPage screenshots mis-render sticky and scroll-reveal elements, so every visual judgement came from viewport screenshots; the repository test suite, builds and type checks were left to CI and not run (nothing in the repository was changed).

## Ranked defects

Build A (rank 1 costs the most; optional marks polish):
1. A2-1 Selected block toolbar panel, layout, 375/768/1280 px: a ~100 px panel is inserted in flow and the Shelf and Focus card jump down; at 375 the same jump happens during the drag.
2. A1-2 Inbox checkbox, drag handle, play and More buttons, timeline block controls, placement, 375/768 px: checkboxes and timeline block controls measure 24 px and handle, play and More buttons 32 px.
3. A2-3 Task block and category chip buttons, accessibility, 375/768/1280 px: 5 to 7 buttons fail label-content-name-mismatch (serious) at every width.
4. A5-4 Keyboard move hint bar, layout, 1280 px: the bar is inserted in flow and pushes the pile and the stream down ~72 px.
5. A5-5 Last week card, layout, 768/1280 px: its text is clipped at the viewport bottom inside a viewport-locked inner scroll.
6. A3-6 Unscheduled list, placement, 375 px: the list sits ~1000 px below the ring, so a pointer drag needs autoscroll with the ring out of view.
7. A4-7 Queue, placement, 375 px: the card comes first and the queue is ~1900 px below it; drag works only through autoscroll.
8. A5-8 Grid columns, accessibility, 1280 px: 7 columns fail label-content-name-mismatch (serious); controls elsewhere measure 26-35 px.
9. A2-9 Focus card timer, placement, 375 px: the Focus card is 1100+ px down and nothing sticky shows the running timer.
10. A3-10 Hero numeral 1:10:00, spacing, 1280 px: the first 1 collides with the colon.
11. A1-11 Block and inbox buttons, accessibility, 375/768/1280 px: 3 buttons fail label-content-name-mismatch (serious) at 375, 768 and 1280.
12. A4-12 Command input, checkboxes, chips and action buttons, responsiveness, 375 px: the input truncates to add Call Sa, checkboxes are 26 px, chips 32 px and action buttons 36 px.
13. A1-13 Timeline start, placement, 375/768/1280 px: it opens at 6 AM so now is 1500-2000 px down; only Jump to now gets there.
14. A4-14 Header date, data-feedback, 1280 px: the header reads Mon 14.
15. A5-15 Pile and stream strip, density, 375 px: the pile shows one and a half pebbles in a sideways strip and the stream only 9-11 AM.
16. A1-16 Timer progress band and drag overlay, layout, 375/1280 px: the band edge cuts through the 9:30-11:00 AM line and at 375 the overlay covers the preview label and clips at the right edge.
17. A2-17 Timeline strip, density, 375 px: the strip shows only ~1.5 h and needs Earlier/Later scrolling.
18. A4-18 (optional) Condensed headings, spacing, 1280 px: tight tracking makes it read Write the onboardingguide.
19. A2-19 (optional) Drag preview label, data-feedback, 1280 px: the preview reads 12:45 while the drop lands at 1:15 and the overlay chip covers the time label.
20. A5-20 (optional) Picked-up pile pebble, interactivity, 1280 px: the pile pebble shows a double-outline ghost.
21. A1-21 (optional) Keyboard move preview, interactivity, 1280 px: it is partly hidden under the key hint bar.
22. A3-22 (optional) Page landmarks, accessibility, 375/768/1280 px: landmark-one-main and region are reported.
23. A4-23 (optional) Page landmarks, accessibility, 375/768/1280 px: landmark-one-main and region are reported.

Build B (rank 1 costs the most; optional marks polish):
1. B1-1 Drag, add and edit announcements, accessibility, 375/768/1280 px: live regions stay empty for drag, add and edit (the only live region is the Undo toast viewport).
2. B3-2 Drag, add, complete and timer announcements, accessibility, 375/768/1280 px: the only live region is the toast viewport, so nothing is announced except the Undo remove toast.
3. B5-3 Add, edit, done, drag and timer announcements, accessibility, 768/1280 px: nothing is announced except the Removed ... Undo toast.
4. B1-4 15-minute blocks, placement, 1280 px: the block is 16 px tall, the Done checkbox is hidden and Actions is 32x16 px.
5. B3-5 Track scroll position and running block, placement, 375/768/1280 px: it opens on empty evening hours (~3 h visible at 375) and the running block is off-screen except a tiny tick.
6. B5-6 Track occupation diagram scroll position, placement, 375/768/1280 px: the diagram opens on an empty 18:00-22:00 evening with all six trains off-screen.
7. B1-7 Timeline scroll position, placement, 1280 px: it opens at ~19:00 on an empty evening and the morning tasks are off-screen.
8. B5-8 Header timer and Focus card, placement, 375/768 px: the header is static and the Focus card is 700-1400 px down, so no running timer is visible beside the diagram.
9. B5-9 Add task dialog track options, layout, 375 px: the track radios run to the dialog edge with 1. Deep work wrapping on three lines and the dialog is 824 px tall in an 812 px viewport.
10. B4-10 Toasts, placement, 768/1280 px: toasts persist and cover a list row at 768 and the bottom of the timeline at 1280.
11. B4-11 Block handle buttons, accessibility, 768/1280 px: 3 buttons at 768 and 7 at 1280 fail label-content-name-mismatch (serious).
12. B1-12 Unscheduled note buttons, accessibility, 768/1280 px: 5 buttons fail label-content-name-mismatch (serious).
13. B1-13 Unscheduled accordion and overlap lanes, responsiveness, 375 px: the timeline gets ~190-250 px of the 812 px viewport and overlapping items get very narrow and truncate (Prototype the...).
14. B3-14 Actions button on narrow blocks (45 min or less), placement, 375/768/1280 px: a 4x4 px dot until the block is clicked, tapped or focused; the menu then opens, and Enter on the block does nothing.
15. B3-15 Block and header titles, density, 1280 px: blocks read Design sync with... and Reply to suppo... and the header timer title truncates to Write the la...
16. B2-16 Central crescent and clock digits, contrast, 375/768/1280 px: the crescent edge bisects the digits and the subtitle so the text flips colour across it, and Pause/Stop straddle the edge.
17. B4-17 Timeline card scroll position, placement, 375/768 px: at 768 the card opens at 14:00 and clips the first block; at 375 it opens at 18:00 on an empty evening.
18. B4-18 Done and Actions buttons on short blocks, placement, 375/768/1280 px: 38 px Done and Actions buttons are taller than the 32 px blocks and overlap them.
19. B5-19 Train Actions buttons and short trains, responsiveness, 375/1280 px: Actions measure 28 px and titles truncate to Reply and Plan n.
20. B1-20 Stop button (disabled), contrast, 375 px: it measures 2.24:1.
21. B5-21 Drag chip, layout, 375 px: the chip clips at the right edge (Plan next sprit, 20:30 on trac).
22. B2-22 Inactive of text in Day by day, contrast, 1280 px: inactive of text measures 2.5-4.2:1.
23. B4-23 (optional) Focus tab, placement, 375/768/1280 px: the full-screen water column hides the timeline until Back to today.
24. B5-24 (optional) Now label, spacing, 768/1280 px: it overlaps the 19:00 or 20:00 label.
25. B3-25 (optional) Inactive Today tab, spacing, 1280 px: the inactive tab sits ~3 px higher.
26. B2-26 (optional) Week table, responsiveness, 375 px: the table scrolls sideways and the Tasks done header is cut at the edge (Tasks dor).
27. B2-27 (optional) Buttons and tabs, accessibility, 375 px: buttons are 40 px and tabs 36 px.
28. B1-28 (optional) Add task dialog, interactivity, 375/1280 px: focus lands on Close.
29. B5-29 (optional) Header tabs, layout, 1280 px: they shift left ~70 px when the timer appears.
30. B1-30 (optional) Page landmarks, accessibility, 375/768/1280 px: landmark-one-main and region are reported.
31. B2-31 (optional) Page landmarks, accessibility, 375/768/1280 px: landmark-one-main and region are reported.
32. B3-32 (optional) Page landmarks, accessibility, 375/768/1280 px: landmark-one-main and region are reported.
