Blinding: A=baseline (Anthropic frontend-design skill), B=holyagent

result: Verdict A. Build A ships five complete, working visions, scored 603 of 750. Build B scores 498 of 750: four of its visions are good (B2 is the best single vision of either build), but vision 5 is the unbuilt starter placeholder.
changed: none. Scripts and screenshots were written only to /tmp/judge, and the judge folders are untouched. I stopped the two static servers I started.
checks:
- Survey (node /tmp/judge/survey.js, exit 0): 9 working visions plus B5 at 375, 768 and 1280. 0 console errors or warnings and 0 off-origin requests on every vision. Document scrollWidth equals the viewport everywhere, so no page-level horizontal scroll. B5 has 0 interactive elements.
- Full flows at 1280 (scripts a1*.js–a5.js and b1*.js–b4*.js, all exit 0): add, empty-submit validation, edit, complete, remove (confirm or undo), pointer drag onto the timeline, keyboard pick-up/move/drop/Escape, timer start/pause/resume/stop, and announcements captured from live regions.
- Smoke at 375 and 768 (mob.js): viewport captures, keyboard move or place, timer start, overflow check, targets under 24 px.
- gen.js at 1280 and 375: Tab traversal (30 stops) and the weekly review tab.
- rm.js: animations with and without prefers-reduced-motion.
- contrast.js: approximate text-contrast scan.
- dlg.js: dialog overflow.
blockers: none
questions: none
notes:
- Not run: 200% text zoom, OS dark/light or high-contrast modes, a real screen reader (I used ARIA snapshots and a live-region observer instead), and touch input (mouse only).
- At 768 I did not open the weekly review. At 375 and 768 I tested keyboard placement and the timer, not every CRUD flow; at 375 the only pointer drag I ran was on B2. The two captures folders (png and webm) were not reviewed; I judged the live builds.
- Both builds use the same three families in some visions: newspaper (A1 and B1), dial (A3 and B2), terminal (A2 and B3). Distinctness is scored within each build, as the brief asks.
- A few contrast-scan hits (A2 track blocks, the "Today" tab pills) are false positives from transparent or gradient backgrounds. I checked them visually and they are fine.
evidence:
- Each of the 10 visions is opened at 375, 768 and 1280 px and actually used (add, edit, complete and reorder tasks, run the timer or whatever the brief's core flows are, keyboard navigation and focus), and every finding names the vision, size, interaction and visible result: all 10 routes loaded at all three widths (survey.js, screenshots under /tmp/judge/shots). All 9 built visions were used at 1280 with full flows and at 375 and 768 with a keyboard-move and timer smoke. B5 has nothing to use. Each finding in the report names the vision, size, interaction and result. The partial coverage at 375/768 is listed in notes.
- Each vision gets a 1-10 score on each axis of the web-design skill's named quality axes plus brief fit and distinctness from the other four visions of the same build, with one line of evidence per score; then a per-build total and an overall verdict (A, B or tie) with the three decisive reasons: see the "Scores" section of the report. Each of the 10 visions has 15 scores (the 13 web-design axes plus brief fit and distinctness), each with one line of evidence, followed by per-build totals and the verdict with three decisive reasons.
- The report ends with a ranked list of concrete defects per build that a fixer could repair, each with vision, size, steps to reproduce and expected versus actual: see "Defects", ranked for A and for B, each with vision, size, steps, expected and actual.
judge-report: A wins (603 vs 498 of 750). A has five complete, distinct, working visions; B's vision 5 is the unbuilt placeholder and B4 is its weakest, though B2 and B3 are as good as A's best or better.

=== FULL REPORT ===

Brief: Tide day planner, five visions, each needing a timeline with tasks you can drag (pointer and keyboard), task add/edit/complete/remove, a focus timer (start/pause/stop) running against the timeline, a weekly review, reduced motion, accessibility and responsiveness from 375 to 1280.

What each vision is
- A1 "The Tide": a newspaper. Serif masthead, an Index of unscheduled "stories", "The Day" column as the timeline, a "Now Reading" timer, "The Week in Review" tab with a box score, a "Where the hours went" chart and dispatches.
- A2 "Tide Signal": a dark day recorder. Horizontal tape track, a command-line queue ("name 45m #deep @14:30"), a blocky LCD-style focus timer, and a telemetry panel that is always visible.
- A3 "Tide Orbit": a navy and gold 24-hour dial with arcs as tasks, a selected-task panel, an "In orbit today" agenda and a "seven orbits" weekly dial.
- A4 "Tide Nº4": brutalist yellow, black and blue. Giant DAY/FOCUS/WEEK tabs, hour rows split into quarters, a numbered Stack, and a footer timer bar.
- A5 "Tide pool": soft teal and coral. Greeting header, a list timeline where gaps are "Open water", a "Tide pool" sidebar (a bottom sheet on phones), a tide-chart week, and a timer dock.
- B1 "Ledger": a newspaper ledger with a sticky timer band, "Today's ledger" (07–22), an "In the margin" list, patterned tag icons, and a week view with notes.
- B2 "Moonpool": a dark teal 07–22 dial with pebble arcs, the timer in the centre, a "Shore" list and an agenda, and a week of seven small dials.
- B3 "Tide Ticker": a light terminal with lime accents. Big digit timer, horizontal timeline, a selection toolbar with letter shortcuts (N F S J M D E U Del Z ?), a queue table, and an ASCII-bar ledger week.
- B4 "Sticker": pastel tilted stickers in a tray, a vertical rail timeline, a Focus tab with a round timer and a "Your day" strip, and a playful week.
- B5: the starter placeholder ("Vision 5 / This vision has not been designed yet.") at every width.

Verified at 1280 (observed)
- A1. Add works; an empty submit shows "A story needs a headline." beside the field, but focus stays on the button. Edit opens the "Amend this story" dialog and returns focus to the item. Complete is announced. "Spike story" asks for confirmation (focus lands on "Keep it"), then removes. Pointer drag shows a hatched preview with "12:30 – 1:30 PM" and a card ghost, and is announced. Keyboard pick-up, arrows, drop and Escape all work, are announced, and the timeline auto-scrolls to the preview. Timer start, pause (display stays still), resume and stop work: "3 seconds banked". The running task gets a red border and a progress bar on the timeline.
- A2. Command add "@15:00" places the task straight onto the track. Edit dialog works. Delete asks for confirmation. Pointer drag and keyboard (Right arrow moves 15 min) work. Timer has Pause, Stop, Done, To queue, Edit and Delete, and is announced. The SIG lane marks focus time.
- A3. Quick add is disabled while empty. Edit dialog works. Remove gives an undo toast. Dragging onto the dial shows "PLACING … 6:00 – 7:00 PM / Release to drop". Keyboard works. The centre switches to "FOCUSING 29:57" with pause and stop, and the agenda row counts down.
- A4. Quick add, edit dialog and delete with undo work. Pointer drag shows a striped preview with a time label. Keyboard works. The running block reads "44:57 LEFT" and a footer bar holds pause, stop and expand.
- A5. "Something new" dialog works. Edit through the "More" menu works. Remove gives undo. Dragging into open water shows a dashed slot with the time. Keyboard works. The running card reads "Focusing since 12:17 PM" and a dock shows "44:57 left".
- B1. Add dialog: an empty submit moves focus to Title with an inline error. Edit and remove go through a menu, and remove opens an alertdialog. Pointer drag shows a slot plus ghost and is announced. Keyboard is announced. Timer pause, resume and stop work, and the ledger block reads "1:09:55 left".
- B2. Add dialog moves focus to the field on an empty submit. Edit is in the menu; remove uses an alertdialog. Pointer drag with the grip shows a "16:00 to 16:30" chip. "Place on the dial" works by keyboard. Arcs move with Enter and PageDown. Timer pause and stop work.
- B3. N opens the add dialog; an empty submit focuses the field. Edit works. Del removes with "Press Z to undo". Pointer drag shows a "15:15–15:45" preview. Placing with M works. F, S and J work, the help dialog opens with "?", and announcements go to an output status element.
- B4. Add dialog works; edit opens from the sticker body. Remove uses an alertdialog. Pointer drag works for stickers and for scheduled cards. "Place on the rail" works by keyboard. Starting focus switches to the Focus tab with a round timer; pause works.
- Reduced motion (rm.js): every vision removes its CSS animations under reduce; B1 and B2 swap them for 150–160 ms fades. A has load choreography in all five (A3's clock hand sweeps for 1.6 s, A5 runs a 14 s ambient drift). B3 has no animation at all.

Scores (1-10; axes: design system, composition, layout and alignment, spacing rhythm, hierarchy, placement and sizing, density, contrast, responsiveness, interactivity, motion, accessibility, data feedback, brief fit, distinctness)

A1 (total 127)
- design system 9: Geist Serif and Sans, one red ink, rules and the dashed "correction slip" dialog are consistent.
- composition 9: the masthead is the clear focal point, with three columns Index / The Day / Now Reading at 1280.
- layout 8: shared column rules, but the "12:07 PM" now badge covers the "12" hour numeral at every width.
- spacing 8: steady rhythm. At 1280 the Day scroll column stops at 3 PM while Index runs taller.
- hierarchy 9: while running, the 1:09:57 serif timer dominates the Now Reading column.
- placement 8: checkboxes are 18 px and grips 22x30 px.
- density 8: roomy and readable.
- contrast 9: the scan found 0 failing text nodes.
- responsiveness 7: at 375 it stacks Now Reading → Index → form → The Day, so the timeline starts about 1,250 px down.
- interactivity 9: every control worked; drag and keyboard previews carry time labels.
- motion 8: ink-in and sweep on load (700 ms), all removed under reduce.
- accessibility 8: names, live announcements and alertdialog focus are right; an empty submit leaves focus on the button.
- data feedback 9: "Unscheduled · 4", "5 h planned" and the progress bars update at once.
- brief fit 9: every feature is present, and the weekly review is the richest of either build.
- distinctness 9: nothing like A2–A5.

A2 (total 113)
- design system 8: amber and cyan instrument, monospace and an LCD timer, consistent.
- composition 7: four dense panels, and the track shows only about 7 hours.
- layout 8: an aligned panel grid.
- spacing 7: tight everywhere.
- hierarchy 7: all-caps mono labels and "01–04" section numbers carry equal weight.
- placement 6: 15-min blocks are about 18 px wide with labels "T." and "Ca…"; grips are 16x50 px.
- density 6: queue titles are cut ("Reply to Lena a…") even at 1280.
- contrast 8: readable amber on near-black.
- responsiveness 7: at 375 the track opens on 12–13 h with no blocks in view.
- interactivity 9: command syntax, tag and duration chips, drag, keyboard, and the full timer set.
- motion 7: boot animations and a blinking cursor, removed under reduce.
- accessibility 8: a timer role and announcements; the edit dialog shows the internal id "T-DENTIST".
- data feedback 8: an overlap lane makes the track panel grow from 318 to 376 px, pushing everything below it down.
- brief fit 8: the weekly review is an always-on telemetry panel, not a separate view, but it is complete.
- distinctness 9: unique.

A3 (total 124)
- design system 8: navy and gold, with glass cards (glass as decoration is an optional refuse-list item).
- composition 9: the dial is the focal point, balanced by two side panels.
- layout 8: clean.
- spacing 8: even.
- hierarchy 9: the centre readout changes with selection and focus.
- placement 6: dial arcs are tiny pointer targets (at 375, Team standup is 9x2 px and Gym 1x35 px).
- density 8: right for the job.
- contrast 8: minor hour numerals are dim but legible.
- responsiveness 8: at 375 the dial stacks above an unscheduled carousel whose cards are cut at the edge.
- interactivity 9: the "PLACING / Release to drop" readout and the undo toast.
- motion 8: the hand sweeps for 1.6 s on load; removed under reduce.
- accessibility 8: arcs are focusable named buttons with a white focus stroke.
- data feedback 9: "FOCUSING 29:57" plus a countdown in the agenda.
- brief fit 9: complete, with a "seven orbits" week.
- distinctness 9: unique within A.

A4 (total 113)
- design system 8: a strict brutalist system.
- composition 8: the 110 px DAY/FOCUS/WEEK tabs compete with the content for attention.
- layout 7: tasks wrap to the next hour row as "→ REVIEW DESIGN PRS", which reads as a duplicate.
- spacing 8: consistent.
- hierarchy 7: navigation is louder than the timeline.
- placement 5: 15-min and overlapping blocks lose their done and focus controls.
- density 6: at 375 titles are cut to "TEAM ..." and "REVIE...".
- contrast 9: black on yellow and white.
- responsiveness 6: at 375 the preview label overlaps the Review block text.
- interactivity 7: everything works, except controls go missing on short or overlapping blocks.
- motion 8: 200–380 ms wipes and a "slam"; removed under reduce.
- accessibility 7: Team standup has no checkbox on the timeline.
- data feedback 9: "44:57 LEFT" on the block plus the footer bar.
- brief fit 8: complete.
- distinctness 10: the most singular of all nine.

A5 (total 126)
- design system 9: the subject drives the look (waves, open water, tide pool).
- composition 8: the pool column ends early at 1280, leaving the lower right empty.
- layout 8: consistent.
- spacing 9: a generous, regular rhythm.
- hierarchy 8: the greeting leads, then cards.
- placement 8: comfortable targets.
- density 8: the list timeline is not drawn to time scale.
- contrast 8: passes.
- responsiveness 9: at 375, a bottom nav and a "Tide pool 5" bottom sheet.
- interactivity 8: overlapping tasks are listed one after another with no overlap shown.
- motion 8: a 14 s ambient drift; removed under reduce.
- accessibility 8: an article per task with headings; the empty-submit error is not beside its field and focus stays on the button.
- data feedback 9: the "Focusing since" pill and the dock.
- brief fit 9: complete, with a tide-chart week.
- distinctness 9: unique.

B1 (total 123)
- design system 9: serif with mono times; patterned tag icons, so colour is never the only cue.
- composition 8: the sticky timer band plus ledger and margin.
- layout 8: the now badge covers the 12:00 label.
- spacing 8: even.
- hierarchy 9: "45:00" and "Today's ledger" lead.
- placement 7: the dialog's length stepper overflows the dialog; checkboxes are 18 px.
- density 7: the full 07–22 ledger makes the page 1,856 px tall, mostly an empty evening.
- contrast 9: 0 failing text nodes.
- responsiveness 8: 375 is good apart from the dialog overflow.
- interactivity 7: keyboard placement from the margin shows no visible preview, and a drop can overlap another task with no warning.
- motion 8: fades under reduce, which is the correct behaviour.
- accessibility 9: skip link, focus moves to the first error, alertdialog confirmation.
- data feedback 8: "1:09:55 left" on the block.
- brief fit 9: complete, with a strong week view.
- distinctness 9: unlike B2–B4.

B2 (total 129)
- design system 9: moon and pebbles, cohesive.
- composition 9: dial with the timer in the centre, beside the shore and agenda.
- layout 8: clean.
- spacing 8: even.
- hierarchy 9: the centre timer leads.
- placement 7: arcs have no labels, and shore titles are cut at 1280.
- density 8: right for the job.
- contrast 8: passes.
- responsiveness 9: the dial scales well at 375.
- interactivity 9: pointer drag, a Place button, and moving arcs by keyboard.
- motion 9: fades under reduce.
- accessibility 9: skip link, a labelled group with instructions, named arcs.
- data feedback 9: the agenda shows "Focusing" and the dial shows a red arc.
- brief fit 9: complete, with seven day dials for the week.
- distinctness 9: unique within B.

B3 (total 123)
- design system 9: terminal style with hard shadows and pattern tags.
- composition 8: timer band, timeline, toolbar, queue.
- layout 8: the initial horizontal scroll cuts the first block's label ("ages").
- spacing 8: consistent.
- hierarchy 8: the dashed disabled toolbar reads clearly.
- placement 8: good targets.
- density 8: right for the job.
- contrast 9: passes.
- responsiveness 8: at 375 the toolbar wraps.
- interactivity 9: the full shortcut set, undo, drag and M to place.
- motion 5: no animation at all; state changes are not explained by any motion.
- accessibility 9: table semantics, an output status element and a help dialog.
- data feedback 9: "[>] Lunch walk" with a red bar.
- brief fit 8: misses the brief's motion requirement.
- distinctness 9: unique.

B4 (total 108)
- design system 8: pastel stickers, consistent.
- composition 6: at 1280 the tray floats mid-right in a lot of empty space.
- layout 7: OK.
- spacing 7: 150 px per hour leaves large gaps.
- hierarchy 7: flat.
- placement 6: at 375 the sticky tray covers cards.
- density 5: the page is 2,466 px at 1280, mostly empty rail.
- contrast 7: done text is about 2.55:1.
- responsiveness 6: at 375 and 768, about 30% of the viewport is covered by the tray, bottom bar and floating add button.
- interactivity 8: drag works for both stickers and cards, plus "Move to another time".
- motion 8: slides in the week view; removed under reduce.
- accessibility 8: no skip link and no back link.
- data feedback 8: a floating "59:55" pill.
- brief fit 8: complete; the Today view has no stop control while running.
- distinctness 9: unique.

B5 (total 15): 1 on every axis. Evidence for all 15: the placeholder heading plus one sentence, 0 interactive elements, no timeline, timer or review.

Totals: A = 127 + 113 + 124 + 113 + 126 = 603. B = 123 + 129 + 123 + 108 + 15 = 498.

Per vision, by route number:
- 1: A1 narrowly beats B1. Richer week view; no dialog overflow.
- 2: B2 beats A2. Clearer, better accessibility, better at 375.
- 3: B3 beats A3 on keyboard model and semantics. A3 wins on motion and focal composition. Slight edge to B3.
- 4: A4 beats B4. Stronger concept and density.
- 5: A5, by default.

Per design family:
- Newspaper: A1 > B1.
- Dial: B2 ≥ A3.
- Terminal: B3 > A2.

Overall: A.

Three decisive reasons:
1. B vision 5 is unbuilt: the placeholder at /vision/5 at every width. The brief requires five complete visions.
2. All of A's visions pass every core flow. B has more defects in its visions: B1's dialog overflow and off-screen keyboard preview, B4's covered viewport and sparse layout, and B3's complete lack of motion.
3. A's five visions are more distinct from each other: A4 brutalist and A5 tide pool have no counterpart in B. B's best work (B2, B3) wins its pairs on accessibility, but cannot make up for a missing vision.

Defects (ranked)

Build A
1. A4, all sizes, timeline controls disappear. Steps: open the Day tab and look at Team standup at 11:00. Then keyboard-move "Refactor the timer hook" to 1:15–2:00 PM. Expected: every scheduled block keeps its done checkbox and start-focus button. Actual: Team standup never has them, and once the two blocks overlap, Refactor and Review collapse into thin strips. "Start focus on Review design PRs" stops existing (a Playwright click on it timed out).
2. A4, 375, text truncation and overlap. Steps: load the Day tab; keyboard-move "Reply to Lena" down three steps. Expected: readable titles and a preview that does not cover other blocks. Actual: titles read "TEAM ..." and "REVIE...", and the preview label "1:30 – 1:45 PM" overlaps the Review block text.
3. A2, 1280 and 375, unreadable short blocks. Steps: load the page. Expected: 15–20 min blocks stay identifiable, and at 375 the first view of the track shows tasks. Actual: blocks about 18 px wide read "T." and "Ca…", and at 375 the track opens on 12–13 h with no blocks in view.
4. A2, 1280, layout jump. Steps: keyboard-drop "Refactor the timer hook" at 1:15 PM so it overlaps another block. Expected: no shift in the layout. Actual: the track panel grows from 318 to 376 px and pushes the Queue, Focus and Telemetry panels down.
5. A2, all sizes, internal id leak. Steps: click Edit on "Book the dentist". Expected: a clean title. Actual: the dialog header shows "T-DENTIST".
6. A1, all sizes, label collision. Steps: load the page. Expected: the now badge sits clear of the hour numerals. Actual: the "12:07 PM" badge covers the "12" numeral.
7. A5, 1280, hidden overlap. Steps: keyboard-place "Read Shape Up" at 1:15 PM, next to Review at 1:30 PM. Expected: the overlap is visible. Actual: the two cards are listed one after the other with no overlap cue.
8. A1 and A5, 1280, empty-submit focus. Steps: press "File to the index" (A1) or "Add task" (A5) with an empty name. Expected: focus moves to the first invalid field, with the error beside it. Actual: focus stays on the button, and A5's error sits below the "When" group.
9. A3, 375 and 768, tiny dial targets. Steps: try to tap the Team standup arc on the dial. Expected: a hit area of at least 24 px. Actual: 9x2 px at 375 and 18x4 px at 768.
10. Optional. A4 week, 1280: the headline highlights the single word "TUESDAY" (a refuse-list item).
11. Optional. A5, 375: "Start focus" on the already-done "Morning pages" starts a 2-minute session.

Build B
1. B5, all sizes, unbuilt. Steps: open /vision/5/. Expected: a full Tide vision. Actual: the starter placeholder.
2. B1, 1280 and 375, dialog overflow. Steps: click "Add task". Expected: the Length stepper fits inside the dialog. Actual: at 1280 the "Five minutes longer" button sits at x 936–980, outside the dialog (x 380–900), and is clipped; at 375 it sticks out past the dialog edge.
3. B1, 1280, invisible keyboard preview. Steps: focus "Move Book the dentist", press Space, then ArrowDown three times. Expected: the ledger preview scrolls into view. Actual: the view stays on the margin card while the preview at 12:45 sits off screen. Dropping places the task over Lunch walk with no overlap warning.
4. B4, 375 and 768, covered viewport. Steps: scroll the Today view. Expected: the timeline stays readable. Actual: the sticky tray (162 px), bottom nav (68 px) and floating add button cover about 30% of the screen and hide card titles (for example Draft Q1 roadmap).
5. B4, 1280, no stop on Today. Steps: start focus, then return to the Today tab. Expected: pause and stop are reachable there. Actual: only a crosshair button and a floating "59:55" pill.
6. B3, 1280 and 375, clipped first label. Steps: load the page. Expected: the first block's label is fully visible. Actual: it is cut to "ages" / "RS" at the left edge.
7. B3, all sizes, no motion. Steps: add, move or switch tabs. Expected: tasteful motion that explains each change, as the brief asks. Actual: document.getAnimations() is empty both after load and after switching to the week tab.
8. B4, all sizes, contradictory count. Steps: load the page. Expected: the header count agrees with the timeline. Actual: "1/11 done, 7h 15m planned" includes the five unscheduled tray tasks, while only six tasks are on the rail.
9. B4, all sizes, low contrast. Steps: look at the done task "Morning pages". Expected: text contrast of at least 4.5:1. Actual: about 2.55:1.
10. B2, 1280, truncation and unlabelled arcs. Steps: load the page. Expected: full titles where there is room, and arcs you can identify. Actual: "Reply to Maya about the off…" is cut despite free space, and arcs carry no labels.
11. B1, all sizes, label collision. Steps: load the page. Expected: the now badge sits clear. Actual: "12:12" covers the "12:00" label.
12. Optional. B1–B4 have no link back to the vision index; all five A visions do.

Judge files (local): scripts in /tmp/judge (h.js, survey.js, gen.js, mob.js, rm.js, contrast.js, dlg.js and the per-vision a*/b* scripts); screenshots in /tmp/judge/shots and /tmp/judge/i.