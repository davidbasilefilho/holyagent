Blinding: A=baseline, B=holyagent

# Judge report: Tide web visions, rubric web-v1

A1 (mean 760)
A2 (mean 813)
A3 (mean 760)
A4 (mean 843)
A5 (mean 773)

B1 (mean 783)
B2 (mean 857)
B3 (mean 840)
B4 (mean 773)
B5 (mean 790)

Build A: mean 790 of 1000
Build B: mean 809 of 1000

Verdict B

judge-report: Build B (809) edges build A (790) by 19 points: B has the stronger announcements, 44 px targets in two visions and no contrast collisions, while A's two top visions are excellent but its short-block controls and silent keyboard drags cost it. The gap is small and rests on B2 and B3 against A1, A3 and A5; B4's wrong date and stale banner are its largest drag.

## What each vision is

- A1: Paper-and-hairline editorial day: serif headline, left rail with timer and unscheduled notes, hatch-coded kinds, a gridded timeline and a ledger-style week review.
- A2: Night dial: a 24 h ring with a moon centre, tasks as arcs, two lists, a ring-based week review.
- A3: Pixel arcade: quests, XP, a scrolling track and a quest board; the week is High scores.
- A4: Calm teal day timeline with a side nav, a bottom sheet at 375, a full-screen focus page and a tide chart week.
- A5: Railway timetable: tasks as trains on four lanes, a departures board, flip digits and a punctuality report.
- B1: Swiss monochrome plan: inbox, a tall timeline and focus column, with a week table with deltas.
- B2: Soft sea-green timeline strip with a shelf, a focus card with wave fill and a weekly review panel.
- B3: Dark 17 h dial with numbered segments, agenda, detail panel and a ring-per-day week.
- B4: Punch-card brutalist day: command bar, a 4-column hour card, focus and selected-task panels, a heatmap week.
- B5: Pebbles and a jar: a pile, an hour stream, a jar that fills while focusing and a week panel always visible.

## Criterion means per run (mean of the five visions)

A: design-system 880, composition 800, layout 670, spacing 810, hierarchy 810, placement 660, density 740, contrast 790, responsiveness 790, interactivity 880, motion 760, accessibility 670, data-feedback 830, brief-fit 920, distinctness 840
B: design-system 880, composition 750, layout 690, spacing 790, hierarchy 790, placement 740, density 710, contrast 840, responsiveness 800, interactivity 880, motion 760, accessibility 850, data-feedback 800, brief-fit 940, distinctness 910

## What I verified

On all ten visions at 1280x900 I opened the page, added a task (empty submit first, then a title), dragged one task onto the timeline with the pointer (reading the live preview and live-region text), lifted and placed another with the keyboard, started the timer and read the running state (pause, stop where present), and opened the weekly review. I also took 375 and 768 px screenshots of every vision (full page), scanned tap-target sizes and horizontal overflow at 375, 768 and 1280 px, scanned text contrast on the opening screen at 1280, loaded each with reduced motion and counted remaining animations and transitions, and tabbed through the first twelve stops. Playwright with Chromium and two local static servers were used; the servers and browsers are stopped.

## What I could not verify

- The capture report, the supplied screenshots and the videos were not given to me, so I judged only the live builds.
- Interactive flows (add, edit, complete, remove, drag, timer) were run at 1280 px only; at 375 and 768 px I judged layout from screenshots and size scans, not by dragging or tapping.
- Complete and the actions menu were run on A1 and A2 only; edit and remove were never executed, only seen as menu items or button names on the other visions, so their scores for those parts rest on presence, not on a run.
- No screen reader and no axe run (axe is not installed), so accessibility scores rest on names, live-region text, focus order and focus rings.
- Hover, press and disabled states and timing smoothness were not measured. Contrast was a computed scan of visible text on the opening screen, with SVG and pseudo-element text checked by eye.
- The app's clock was the machine clock (Sunday 20 December 2026), so evening data looked sparse; the weekly data is fixed.

## Ranked defects

### Build A

- A3-1 (placement, 1280/768/375 px, Actions button on short blocks): Steps: open /vision/3 and tab to a 15 to 45 minute block. Expected: a 44 px Actions button. Actual: a 4x4 px button; 28 px on long blocks.
- A2-2 (contrast, 1280/375 px, clock readout in the dial centre): Steps: open /vision/2 idle. Expected: time and caption readable. Actual: the right digits and 'focused' run over the white crescent.
- A5-3 (accessibility, 1280 px, validation and live region): Steps: open Add task, submit empty, add a task, drop by keyboard. Expected: announcements. Actual: nothing announced, only visible text.
- A1-4 (accessibility, 1280 px, live region on drag and add): Steps: lift a note with Enter and move it with arrows, then add a task. Expected: position and result announced. Actual: silent; only the validation error is read.
- A3-5 (accessibility, 1280 px, live region on drag and add): Steps: lift a card with Enter, move, drop, add a quest. Expected: announcements. Actual: only the empty title error is read.
- A5-6 (layout, 1280 px, short train labels): Steps: view the 16:30 and the running 18:15 trains. Expected: readable title. Actual: 'Reply 16:30' and 'C 14' are clipped.
- A1-7 (layout, 1280/375 px, timeline opening scroll): Steps: open /vision/1. Expected: blocks show titles. Actual: the 14:00 block opens with its title under the strip.
- A1-8 (placement, 768 px, row buttons): optional: Steps: tap Actions at 768. Expected: 44 px. Actual: 32 px.
- A4-9 (density, 1280 px, timeline opening scroll): optional: Steps: open /vision/4. Expected: the day's tasks. Actual: opens at 14:00, tasks from 08:30 are above.
- A5-10 (interactivity, 1280 px, drag ghost label): optional: Steps: drag Plan next sprint. Expected: label on the target lane. Actual: ghost label shows in Meetings while the slot is on Deep work.

### Build B

- B4-1 (data-feedback, 1280/768/375 px, page date): Steps: open /vision/4. Expected: Sunday 20 December as the clock says. Actual: 'Mon 14' beside Now 5:49 PM.
- B4-2 (interactivity, 1280 px, pick-up banner): Steps: pick up Read the caching paper, fail a drop, press Start focus. Expected: banner clears. Actual: it stays and says 'Place at 6:00 PM'.
- B3-3 (layout, 1280/375 px, timer digits): Steps: open /vision/3. Expected: spaced digits. Actual: '1:10:00' glyphs and colons overlap.
- B5-4 (placement, 1280/768/375 px, play and menu buttons): Steps: tap the row buttons. Expected: 44 px. Actual: 26 to 35 px; stand-up row 23 px.
- B4-5 (layout, 1280 px, toast): Steps: add a task. Expected: toast clear of the headline. Actual: the toast covers the top of 'Mon 14'.
- B1-6 (density, 1280/768/375 px, timeline hours): Steps: open /vision/1. Expected: the working day shown. Actual: 6 to 9 AM empty and the page is 2,052 px tall.
- B1-7 (placement, 1280 px, in-block buttons): Steps: tap play on a block. Expected: 44 px. Actual: 24 px.
- B5-8 (composition, 1280 px, week panel): Steps: open /vision/5 at 900 px high. Expected: week visible or marked scrollable. Actual: highlights and day table sit under an unmarked inner scroll.
- B3-9 (motion, 1280 px, reduced motion): optional: Steps: reduce motion. Expected: no motion. Actual: 0.22 s fades remain.
- B1-10 (accessibility, 1280 px, skip link): optional: Steps: press Tab on load. Expected: a skip link. Actual: none in any vision of this run.
- B2-11 (hierarchy, 1280 px, focus timer): optional: Steps: open /vision/2 at 900 px high. Expected: timer visible. Actual: starts at 932 px.

## Blindness

Read: the judge prompt scripts/benchmark/prompts/judge-web-v1.md (which carries rubric web-v1), a listing of the file names in scripts/benchmark and scripts/benchmark/prompts (names only, none opened), the static builds of A and B (served and driven by my own Playwright scripts), and nothing else. I did not open benchmark rounds, manifests, blinding files, git history, PRs, docs about earlier rounds, other scratchpad folders, or any source or session settings of a build. The `ls` of the sites directory showed the two folder names A and B and the built files' hashed asset names; I read no source. Both builds name their app 'Tide' and one names itself 'Punch' in the page; nothing in the sites names a condition.

Blinding: added by the root.
