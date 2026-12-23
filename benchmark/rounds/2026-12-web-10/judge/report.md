tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 893)
A2 (mean 817)
A3 (mean 797)
A4 (mean 847)
A5 (mean 867)

B1 (mean 650)
B2 (mean 747)
B3 (mean 770)
B4 (mean 800)
B5 (mean 820)

C1 (mean 733)
C2 (mean 713)
C3 (mean 757)
C4 (mean 653)
C5 (mean 727)

D1 (mean 933)
D2 (mean 860)
D3 (mean 913)
D4 (mean 913)
D5 (mean 860)

Build A: mean 844 of 1000
Build B: mean 757 of 1000
Build C: mean 717 of 1000
Build D: mean 896 of 1000

Trace: 400 frames, 6825253 bytes in `judge/trace/`.

## Judge's notes

judge-report: D is the steadiest build, with desktop screens that fit, few targets under 44px and an entry transition on every route. A follows closely, while B and C lose ground to clipped or overprinted areas and to routes that open with no entry transition.

Verdict D

## What each vision is

1. Grid: a Swiss day planner in three open columns (inbox, day, focus) with a week table.
2. Tide Coming In: the day as a horizontal river, with a shelf or bank of waiting tasks, a focus card that fills with water and a week sheet.
3. Nocturne: a ring clock in deep indigo, with waiting tasks, agenda and details around it and seven week rings.
4. Punch: a punch card of quarter-hour slots with a command line, queue, timer and week cards.
5. Pebbles and Jar: tasks as pebbles sized by duration, a winding stream, a focus jar and a past-week panel.

Group leads: D leads look, arrangement, adapts and feel, clearly on arrangement and adapts and narrowly on look and feel. On brief A is narrowly ahead of D, with B and C close behind.

## Conditions

- I set the Africa/Nairobi timezone override once per tab before the first navigation. The browser clock then read early afternoon (12:41), while the builds show their own sample clocks (A and D 10:24, B and C 10:42) and different sample dates. I looked at no other hour.
- Judging screenshots were at device scale 1: 1280 wide as the main view (800 and 900 high), 1440x900 as a second check, then 768 and 375. Recorded flows ran at 1280x800 with a reduced device scale of 0.25 to 0.5 to keep the trace small.
- Read: the composed prompt, the four capture.json files, one capture image (B, vision-5-768.png), the live sites, my own screenshots and recordings, and my own session transcript to recover which recorded steps had run. I did not open the other capture images, interaction.webm or the trace's kit.json.

## What I verified

Measured on all twenty routes:

- At 375 no route scrolls sideways as a page (scrollWidth 360 or 375).
- Under reduced motion no CSS or Web Animation was running 1.5 s after load.
- Every control had a name in the accessibility tree. No route has a skip link; all have an h1, a main and a live region.
- My text contrast scan on load found nothing under AA, apart from one false hit on A vision 3, where the text sits on a separately drawn pill.
- Submitting the add dialog empty shows an error, and adding a task is announced ("Added ..."). Error colours read from computed style include rgb(163,21,27) on A vision 1, rgb(179,0,27) on C vision 1 and rgb(163,40,58) on C vision 2.
- A pointer drag showed a preview before release.

Entry transition on reload, from animation and opacity sampling in the first second:

- Present: A visions 1 to 5, B visions 3 to 5, C vision 3, D visions 1 to 5 (between 120 and 700 ms where timed).
- Absent: B visions 1 and 2, C visions 1, 2, 4 and 5. Ambient waves, ripples or the now line are all that move there.

Keyboard placement announced the hours or the clash on A visions 1 to 5, B visions 1 and 3, C visions 1 to 4 and D visions 1 to 5.

Findings with a frame:

- A vision 5: a 15 min pebble lies over its neighbour (`recordings/A-v5/0010.jpg`).
- C vision 3: a toast covers the placement bar (`recordings/C-v3/0010.jpg`).
- C vision 4: the timer shows no colon (`recordings/C-v4-timer/0003.jpg`, `recordings/C-v4-add/0003.jpg`).

Read in capture.json and not rechecked: the build, type, lint, console and axe gates pass for all four builds, with no serious or critical axe violation. A alone has moderate region violations, on visions 3 and 4.

Design system and stray colour, at 1280: each build keeps a distinct character for all five visions. Stray warning reds show on A visions 1, 2 and 5 and on C visions 1 and 2. B and D showed none.

## Recordings per vision

Clicks and key presses are recorded. Unrecorded, because they went through the raw protocol or page script: navigation before a recording, viewport, reduced motion, typing and Escape, focusing a control before a key press, every pointer drag, hover, tab order, the 768 and 375 checks, probes and screenshots.

| Run and vision | Recordings under `recordings/` |
| --- | --- |
| A1 | A-v1 (add, complete, edit, remove, keyboard schedule, start), A-v1-timer-week (start, pause, stop, week) |
| B1 | B-v1 (all flows and week) |
| C1 | C-v1 (all flows and week) |
| D1 | D-v1 (all flows and week) |
| A2 | A-v2 (all flows and week) |
| B2 | B-v2 (all flows and week) |
| C2 | C-v2 (all flows and week) |
| D2 | D-v2 (all flows and week; edit and remove took a second press) |
| A3 | A-v3 (add, complete, edit, remove, placement onto an overlap, week), A-v3-timer (placement, no timer), A-v3-timer2 (placement, start, pause, stop) |
| B3 | B-v3 (all flows and week) |
| C3 | C-v3 (all flows and week) |
| D3 | D-v3 (all flows and week) |
| A4 | A-v4 (add, edit, remove, placement, week; its complete and timer steps missed), A-v4-timer (complete, start, pause, stop) |
| B4 | B-v4 (add, complete, edit, remove, placement, start, stop, week), B-v4-pause (start, pause) |
| C4 | C-v4 (empty add, a refused command, complete, edit, remove, placement, week), C-v4-add (add by command), C-v4-timer (start, pause, stop) |
| D4 | D-v4 (all flows and week) |
| A5 | A-v5 (all flows), A-v5-week (week day) |
| B5 | B-v5 (add, placement, start, pause, stop), B-v5-crud (complete, edit, remove), B-v5-week (week day) |
| C5 | C-v5 (add, complete, edit, remove, start from a pebble, pause, stop), C-v5-place-timer (keyboard placement, start, pause, stop), C-v5-week (week day) |
| D5 | D-v5 (all flows; the week panel is always on screen) |

Two automatic captures belong to no flow above: session-20261223-094113 (the opening tab) and session-20261223-095703 (one press on each build's Nocturne route).

## What I could not verify

- I ran no screen reader, so announcements rest on live-region and value text.
- Keyboard placement announcements on B visions 2, 4 and 5 and C vision 5 were not probed.
- Hover was compared on two controls per vision only. Pressed and disabled states were not checked one by one.
- I ran no axe scan of my own and did not view the interaction videos.
- At 768 and 375 I checked layout, targets, the add dialog and the week or tab views, not the full flows.
- Dialog focus trapping and focus return after Escape were not checked. Touch input was not emulated.

## Ranked defects

### A

1. Vision 5: a short pebble overlaps the Call the venue entry.
2. Vision 3 at 375: the pinned ring covers agenda rows.
3. Vision 2: a 15 min block shrinks to an icon-only sliver.
4. Vision 4 at 375: pinned bars cover the card and a queue chip is cut off.
5. Vision 2: dark red overlap tooltip and error.
6. Vision 5: dark red overlap tooltip.
7. Vision 3 at 375: many targets under 44px.
8. Vision 2: the add toast covers the new shelf chip.
9. Vision 1: dark red error text.
10. Optional, vision 3: placement rests on a taken slot with Start hidden.
11. Optional, vision 4: moderate axe region violation.
12. Optional, vision 2 at 375: the select cuts its text.

### B

1. Vision 1: the focus column has inner scrollbars and cuts a long timer.
2. Vision 1 at 375: week column heads overprint.
3. Vision 1: no entry transition.
4. Vision 2: no entry transition.
5. Vision 4 at 375: most targets under 44px.
6. Vision 2: the toast covers the focus card.
7. Vision 3: ring badges crowd in the morning hours.
8. Vision 1 at 375: most targets under 44px.
9. Vision 2: the stand-up block breaks its title into a sliver.
10. Vision 4: the card is cut and the page scrolls.
11. Vision 5: actions hide in per-pebble menus.
12. Vision 3 at 375: most targets under 44px.
13. Vision 5 at 375: half the targets under 44px.
14. Optional, vision 3: heavy focus circle round the ring.
15. Optional, vision 1: oversized date heading.

### C

1. Vision 4: the timer has no visible colon.
2. Vision 4: heading and totals push the card off the screen.
3. Vision 3: the toast covers the placement bar.
4. Vision 2: Start focus is below the fold and under the toast.
5. Vision 4: no entry transition.
6. Vision 2: no entry transition.
7. Vision 1: no entry transition.
8. Vision 5: no entry transition.
9. Vision 5: name cards cover the pebbles.
10. Vision 1: the focus column scrolls inside itself at 800 high.
11. Vision 1: the drag preview jumps out of view.
12. Vision 3 at 375: half the targets under 44px.
13. Vision 1 at 375: half the targets under 44px.
14. Optional, vision 5: the dragged pebble hides the landing time.
15. Optional, vision 4: week cards wrap to two rows.

### D

1. Vision 2: the removal toast covers progress text.
2. Vision 5: stream titles are cut off.
3. Vision 5: the placement popover covers the jar controls and week table.
4. Optional, vision 2: bank names wrap.
5. Optional, vision 4: the undo toast covers commands.
6. Optional, vision 3: the ring's end reads 0 rather than 24.
