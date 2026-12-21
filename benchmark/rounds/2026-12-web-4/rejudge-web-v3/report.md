# Judge report, round 2026-12-web-4 (judge-web-v4, rubric web-v3)

Blinding: A = holyagent-web-r1 (HolyAgent), B = baseline-web-r1 (baseline); the labels in this report and the note ids keep the judge's letters.

tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

A1 (mean 693)
A2 (mean 810)
A3 (mean 810)
A4 (mean 717)
A5 (mean 790)

Build A: mean 764 of 1000

B1 (mean 757)
B2 (mean 763)
B3 (mean 847)
B4 (mean 807)
B5 (mean 827)

Build B: mean 800 of 1000

Verdict B

judge-report: Build B scores higher mostly on Feel (every vision plays an entry transition on load, A plays one only in vision 2) and on stronger dial, daybook and departures-log executions, while A keeps the cleaner accessibility record (one vision with a serious axe finding against two in B) and fewer touch-target gaps. Both builds follow their five briefs and differ clearly from vision to vision, and the gap between them is 36 points of 1000.
## What each vision is

- A1 Shoreline and B1 Shoreline: sand ground, sea-blue water that rises over a stone, coral present-moment line, a tray above the waterline and a tide chart for the week. B1 puts names inside the stones and plays an entry transition, A1 does not.
- A2 and B2 Departures: black departures board with a next-service band, an awaiting platform and an operator's log. B2's log is the tight seven-day table with a totals line, A2's is a long list.
- A3 and B3 Dial: one 24-hour ring with a vermilion hand and seven small dials for the week. B3 fills the 1440 view better and gives the running timer a large centre readout.
- A4 and B4 Mosaic: quarter-hour tile grid with six hues and hatch, a tray, a bold focus strip and a mosaic week. A4 leaves its right column empty at 1440, B4 balances three columns.
- A5 and B5 Daybook: cream page with oxblood notes and a weekly letter. B5 has a written entry animation, A5 none.

## First view at 1440 by 900, entry transition and stray colour

- A1 about 150 px empty under the timer button, no entry transition. A2 about 250 px empty under the rows, flap turnover on load. A3 well filled, about 140 px empty, no entry transition. A4 right column about 600 px empty, no entry transition. A5 narrow page column (justified by the brief), no entry transition.
- B1 about 120 px empty, entry transition. B2 about 350 px empty (sparse), flap turnover on load. B3 fills the screen, grow on load. B4 balanced, pop on load. B5 narrow page column (justified), written animation on load.
- Stray colour: none found that breaks a vision's own set; A3's near-black done arc and B1's forest-green done stones are the nearest, noted under look.
- Entry transitions were read from an in-page sampler of running animations and opacity in the first 1.2 s after reload (raw cdp), not from a video.

## Verified and not verified

Verified by running: at 1280 add (empty submit and a title), edit, done, remove, pointer drag, keyboard move, timer start, pause and stop, the review route, a Tab sequence of six stops, reload for entry, reduced motion (emulated media: running animation count) for every vision of A and B; widths 375 and 768 by screenshot (read for A1 to A5 at 375 and for A1, A2, A3 at 768, B1, B2, B3, B4, B5 at 375) plus scrollWidth against clientWidth and counts of controls under 24 and 44 px for all ten; 1440 first view screenshot read for all ten.
Not verified: numeric contrast ratios (judged by eye plus the capture reports' axe lists), 768 screenshots of A4, A5 and the B visions (measured only), a screen reader, the interaction videos and the capture screenshots in the materials folders (not opened), the totals line at the foot of A2's operator's log, and whether B's immediate Remove offers an undo. Edit tests in B1, B3, B4 and A4 typed into the length field instead of the title in one pass (a probe error, not an app defect); rename was verified in A1, A2, A3, A5, B2, B3 and B5.
Raw cdp was used for: viewport changes, the entry sampler script, reduced-motion emulation, every pointer drag (Input.dispatchMouseEvent) and hover. A few steps used page JavaScript (focus() or click() on an element) and are not in the trace: A1 u2 focus for the keyboard drag, A2 and B2 grip focus, B3 row select and place focus, B4 and B5 focus before Enter. In B2 pointer drag only started after a held press of about 0.4 s with small first moves; an immediate drag selected text.

## Ranked defects

Build A
1. A4: the right column is empty at 1440 and 1280, the tray labels cut to three letters, a focus start shifts columns by 53 px and at 375 the sticky strip covers the selected card (A4-1 to A4-5).
2. A1: axe serious label-content-name-mismatch on the five tray stones, no entry transition, dialog stepper collides with the time field (A1-1 to A1-3).
3. A1, A3, A4, A5 play no entry transition on reload while A2 and all B visions do (A1-2, A3-2, A4-5, A5-1).
4. A3: an overlapped arc hides the running sweep (A3-1). A2: the operator's log is a long list, empty band under the board (A2-1 to A2-3). A5: foot-list drag lands at 10:00 after autoscroll (A5-2).

Build B
1. B1: serious axe finding on the pebbles and no main landmark, the present line cuts a stone label, dropped stones lose their label (B1-1 to B1-3).
2. B4: serious axe finding on tray blocks, labels cut by tile outlines (B4-1 and B4-2). B5: clipped margin caption, 24 px action links, duplicate banner and no main (B5-1 to B5-3).
3. B2: about 350 px empty at 1440, 40 px targets, pointer drag needs a held press (B2-1 to B2-3).
4. B3: the running timer 14:56 reads like a clock time (B3-1).
5. Shared in B: after an empty submit focus stays on the submit button while the message shows, and Remove has no confirm.

The full numbered element notes, with steps, expected and actual, are in scores.json (ids A1-1 and so on sit at the start of each `element`; the schema has no id key, so the id is the prefix, and optional polish is marked "(optional)" at the end of its note).

## Trace and recordings per vision

All recorded helper actions (goto_url, click_at_xy, type_text, press_key) are in judge/trace/recordings/session-20261221-135757/events.jsonl, one frame each. Events by range: A1 1-42 (6 goto_url, 17 click, 2 type, 17 key), A2 43-79, A3 80-115, A4 116-146, A5 147-176, B1 177-213, B2 214-243, B3 244-274, B4 275-305, B5 306-336; 336 actions in total, 30 to 42 per vision, covering the reloads and viewport changes (goto_url), add, edit, done, remove, timer and review clicks, typing and the keyboard moves and Tab sequences. Pointer drags, hover, viewport, reduced motion and the entry sampler are raw cdp and have no recorded action. Budget: 336 actions against about 250, and the frames total about 25 MiB against the 8 MiB budget; I went over because retries after probe mistakes were recorded (A1 edit, A2 dialog, A3 keyboard pick-up, B1 select).

## Blindness

Read only: the brief file named in the launch, the composed judge prompt, the gates and accessibility parts of A/capture.json and B/capture.json, the file names and sizes in both materials folders, the live sites A and B, and the judge/trace the tool wrote. Not read: the capture screenshots and videos in materials, benchmark/rounds, docs, blinding.json, run folders, manifests, git history and PRs.
