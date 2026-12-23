tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 860)
A2 (mean 883)
A3 (mean 913)
A4 (mean 880)
A5 (mean 917)

B1 (mean 900)
B2 (mean 853)
B3 (mean 880)
B4 (mean 927)
B5 (mean 887)

C1 (mean 750)
C2 (mean 763)
C3 (mean 823)
C4 (mean 807)
C5 (mean 813)

D1 (mean 717)
D2 (mean 787)
D3 (mean 810)
D4 (mean 813)
D5 (mean 793)

Build A: mean 891 of 1000
Build B: mean 889 of 1000
Build C: mean 791 of 1000
Build D: mean 784 of 1000

Trace: 206 frames, 3714777 bytes in `judge/trace/`.

## Judge's notes

judge-report: Runs A and B are level at the top: both are complete, dense and consistent, B is ahead only in Layout on visions 1 and 4, and everything else between them looks alike. Runs C and D sit behind them, mostly in Feel and Layout, C for missing load transitions, a cut tray at 768 and longer pages, D for missing load transitions and drag, edit and done actions that give no feedback.

Verdict tie

## What each vision is

- Vision 1, Grid: a Swiss three-column day (inbox, vertical timeline, focus panel with a large timer) in black, grey and one blue, with the week as a table.
- Vision 2, Tide Coming In: a sideways river of hours with task blocks, a shelf of chips, a focus card that fills with water and a week sheet from the side.
- Vision 3, Nocturne: a ring of waking hours on indigo with a centre readout, side lists and a week of seven rings.
- Vision 4, Punch: a card of quarter-hour slots with a queue, a command line, a slot timer and a week of small cards, in black, white and yellow.
- Vision 5, Pebbles and Jar: task pebbles on a winding stream, a jar as the timer and last week as stacks, on lilac.

All four runs built all five visions.

Where the leads lie: A and B are alike in Look, Adapts, Feel and Brief on every vision, and in Layout B is ahead on visions 1 and 4. A and B are both ahead of C and D in Feel, except against C's vision 3. C is ahead of D in Adapts on visions 1 to 3 and in Feel on visions 1, 3, 4 and 5; D is ahead of C in Layout on vision 4.

## What I verified

Setup: I emulated the timezone Pacific/Guadalcanal on the tab before its first navigation, so the browser clock read early afternoon (Wed 23 December 2026, about 13:00, GMT+11). The builds show their own demo time inside the page. I scored no other hour.

Widths and layout:

- Each vision was opened at 1280, 768 and 375 and its first view at 1440 by 900.
- Page height at 1280 by 900: A vision 4 is 1016px, C vision 1 936px, C vision 2 932px, C vision 4 1083px; the other sixteen are 900px.
- At 375 the document width was 375px on all twenty visions.
- C vision 5 at 768 cuts the tray's lower pebbles and labels. On vision 3, C's side panels start near 165 and 270px and D's differ by about 160px.

Entry transitions, from the animations sampled after each reload and from screenshot bursts (no trace frames):

- A: 240ms fade (vision 1), 700ms rise (2), 700ms fade with arcs drawing (3), slots punching in within about a quarter second (4), 620ms sections (5).
- B: 240ms (1), 700ms (2), 900ms fade with arcs (3), 240ms reveal (4), 460ms (5).
- C: none on vision 1; only the action strip and waves on 2; 600ms fade on 3; one 180ms slot mark on 4; pebbles and stacks dropping in on 5.
- D: none on vision 1; blocks floating in on 2; 600ms fade on 3; none on 4 and 5.

Reduced motion: with it emulated, no animation was running two seconds after load on any vision. On vision 2 the waves that run without it were stopped.

Flows, on all twenty visions unless said otherwise:

- Add with an empty name keeps the dialog and shows a message; the named task is then added (recordings/C1/0003.jpg shows C's red message, recordings/D2/0003.jpg D's).
- Rename, mark done and remove work, and remove offers Undo.
- Pointer drag shows a dashed slot with its time, and the drop schedules the task. Keyboard placement previews the slot too.
- Announcements, read from the accessibility tree: A, B and C speak the drop and the keyboard result. D speaks the keyboard preview but neither the pointer drop nor the finished placement, and speaks neither rename nor done.
- Start, pause and stop work, and the readout did not change for 1.5 seconds while paused. A and B announce stop; C and D do not.
- Focus after Stop falls to the body in A, B and C. After Remove it falls to the body in C visions 2 to 5 and in D.
- Dropping onto an occupied slot on vision 1: A and B refuse with a message, C moves to 13:30 and says so, D moves to 13:30 without a word.
- The weekly review opens. On vision 3 choosing a ring opens that day. The vision 2 sheets slide in from the side (520 to 560ms).
- Vision 3 turns the ring on selection (900 to 1100ms, eased). Vision 4 command lines answer add, done, start, pause and an unknown word. Vision 5 views slide at 375. Vision 1's now control scrolls the day back.
- In C vision 5 a toast covers the end of the date (recordings/C5/0005.jpg).

Accessibility and colour:

- Every vision has one main, one h1 and a language; none has a skip link. Focus rings showed in the spot-check screenshots after tabbing.
- My own contrast measurement (text colour against the nearest background, first view at 1280, 768 and 375) found below-threshold text only in D's disabled Stop buttons (2.86 to 4.4), D vision 2's 10:00 label under the now pill, and B vision 3's Today toggle, which is a fault of the measurement: on screen it is dark text on a light pill.
- Read in capture.json, axe not run again: a serious colour-contrast finding on A vision 5 and B vision 5 at 768, and minor or moderate findings on B visions 3 and 4. I measured the full 768 page of A and B vision 5 after three seconds and found no text below threshold. My inference is that the capture caught the entry fade.
- Empty-name error colours: C rgb(179,20,28) on vision 1 and rgb(156,43,28) on 2; D rgb(179,0,27) and rgb(150,39,58).
- Target sizes: A vision 1's 15-minute blocks are 16px tall at 1280. B vision 1 checkboxes measure 18px with a 26px hit area, C vision 1's 16px with 32px.

## How the flows are recorded

Each vision has one recording named after its label and number, recordings/A1 to recordings/D5. In order the frames are: start, add dialog, empty submit, typed name, task added, Start pressed, weekly review (a day pick on vision 5), end. So for run A they are recordings/A1, A2, A3, A4 and A5, and the same for B, C and D. Two exceptions: C5 has seven frames because its week panel is always open, and in D2 the Start click fell below the 800px viewport, so D vision 2's timer was tested only outside the recording.

The typing of the new name in the edit dialog is in recordings/session-20261223-022035, frames 0001 to 0020 in the order A1, B1, C1, D1, A2, B2, C2, D2, A3, B3, C3, D3, A4, B4, C4, D4, A5, B5, C5, D5. The vision 4 command lines are in recordings/session-20261223-023504: A4 frames 0001 to 0006, B4 0007 to 0012, C4 0013 to 0018, D4 0019 to 0024. recordings/setup is the tab setup.

Everything else ran through raw cdp or js and is not recorded: viewport and media emulation, reloads and entry sampling, screenshots, pointer drag, keyboard placement, tabbing, saving an edit, done, remove, pause and stop, the now control, week day choices, announcements and all measurements. Recorded frames were taken at a device scale factor of 0.45 to keep the trace small; the layout was still 1280 by 800, and screenshots and measurements used scale 1.

I also fetched some vision pages with curl, outside browser-use, to read the date written in the served HTML.

What I read: the brief, the composed judge prompt, the start of each capture.json, the sites, and the browser tool's own helper code. I read no run folder, blinding file, earlier judgment or history.

## What I could not verify, or did not do

- I watched no video and ran no axe scan.
- No screen reader was run; announcements were read from the accessibility tree.
- Add, edit, drag and timer flows were not repeated at 768 or 375, and touch drag was not tried.
- Undo was offered but never pressed, and no timer was run to completion or on the fast clock.
- Hover and press states were not checked one by one.
- Reduced motion was checked at load and at rest, not during drags, dialogs or view changes.
- The contrast measurement did not cover dialogs or text below the first view, apart from the two 768 pages named above.
- Offline behaviour was not checked.
- C visions 2 to 5 first showed Tuesday 22 December before the current date. A's served HTML also holds a written date, which matched today, so it may do the same on another day; I did not observe that and scored neither.

## Ranked defects

Run A:

1. A1-1: the tall date header and short columns leave vision 1 sparse in places.
2. A4-2: at 375 the fixed action bar covers content.
3. A4-3: vision 4 is taller than the screen and its command list is cut.
4. A2-4: the bottom toast covers Start focus.
5. A1-5: 15-minute blocks are 16px tall.
6. A1-6: focus falls to the body after Stop.
7. A5-7: the keyboard bar truncates the task name (optional).
8. A4-8: at 768 the queue heading crowds Add task (optional).
9. A1-9: a title truncates at 768 (optional).
10. A3-10: keyboard placement opens on a taken slot (optional).

Run B:

1. B2-1: short river blocks break their titles and one is cut at the edge.
2. B3-2: keyboard controls collide with the ring's inner circle.
3. B4-3: at 375 most of the queue is out of sight.
4. B1-4: focus falls to the body after Stop.
5. B2-5: an empty band under the shelf and focus card (optional).
6. B1-6: the Inbox count wraps in the tab bar (optional).
7. B3-7: keyboard placement opens on a taken slot (optional).

Run C:

1. C1-1: vision 1 loads with no entry transition.
2. C2-2: vision 2 has no page entry.
3. C4-3: vision 4 has no page entry.
4. C5-4: at 768 the pebble tray is cut.
5. C4-5: vision 4 is much taller than the screen.
6. C3-6: empty bands around vision 3's side panels.
7. C1-7: header, bare block rules and demo footer on vision 1.
8. C1-8: a red outside the colour set.
9. C2-9: the toast covers Start focus.
10. C2-10: a 15-minute block loses its title.
11. C1-11: Stop is silent; focus is lost after Stop and, from vision 2 on, after Remove.
12. C5-12: the toast covers the date (optional).
13. C1-13: a stale date shows on the first frame (optional).
14. C4-14: the date touches the rule at 375 (optional).

Run D:

1. D1-1: a pointer drop gives no message or announcement.
2. D1-2: vision 1 loads with no entry transition.
3. D4-3: vision 4 loads with no entry transition.
4. D5-4: vision 5 loads with no entry transition.
5. D1-5: rename, done and finished placement are not announced.
6. D1-6: a drop onto a taken slot moves the task silently.
7. D1-7: a tall header, reordered at 768.
8. D3-8: vision 3's panel tops do not line up.
9. D1-9: a red outside the colour set.
10. D1-10: focus is lost after Remove.
11. D2-11: a short block truncates its title.
12. D5-12: Pile and Week share an icon (optional).
13. D4-13: the command placeholder is clipped at 375 (optional).
14. D2-14: the now pill hides an hour label (optional).

## Corrections

- scores.json first said that C loses focus to the body after Remove in vision 1, in that vision's Adapts line and in note C1-11. A recheck showed vision 1 keeps focus on the next Remove button, while visions 2 and 3 lose it, as my earlier run also showed for 4 and 5. Both sentences now say so.
