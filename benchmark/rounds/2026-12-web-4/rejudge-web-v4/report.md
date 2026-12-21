# Judge report, round 2026-12-web-4 (judge-web-v5, rubric web-v4)

Blinding: A = holyagent-web-r1 (HolyAgent), B = baseline-web-r1 (baseline); the labels in this report and the note ids keep the judge's letters.

tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0; write this line in the judge report

A1 (mean 560)
A2 (mean 713)
A3 (mean 803)
A4 (mean 487)
A5 (mean 733)

B1 (mean 723)
B2 (mean 760)
B3 (mean 760)
B4 (mean 807)
B5 (mean 723)

Build A: mean 659 of 1000
Build B: mean 755 of 1000

Verdict B

judge-report: Build B is the stronger build (755 against 659): its Shoreline and Mosaic fill the 1280 px view where A's are sparse and capped at 300 in Layout, and all five of its routes play an entry transition where only A's Departures does. Build A leads on Adapts in four visions (focus returns to the input after an empty submit and only its Shoreline has a serious axe finding) and on the Dial layout, but that does not offset its two capped layouts.

## How the visions were judged

Each route of both sites was opened at 1280x800 (main desktop view), 768, 375 and, unscrolled, 1440x900. Per vision I added a task (empty submit and a valid one), edited, completed and removed one, dragged with the pointer and moved with the keyboard, started, paused and stopped the timer, opened the weekly review, tabbed through the page, loaded it with reduced motion and reloaded it to sample the first second. Scores follow the anchors of rubric web-v4, not the other build; contrast was judged by eye, not measured, and the axe findings come from each build's capture.json.

Verified, entry transition on reload (first-second animation count and frames): A1, A3, A4, A5 none; A2 a short row slide only; B1 stones stagger in; B2 character-by-character flip turnover; B3, B4, B5 play an entry. Reduced motion: no animation ran (getAnimations() was 0) on any route of A or on B1 to B4, including their week and timer views; on B5 I checked the Today route only. A missing entry costs 100 on Feel, never a cap.

Not verified or limited: B2's pointer drag. Three attempts with raw CDP mouse events did not start the drag (pointerdown reached the grip and no pointer capture followed) while the same method worked on every other vision; touch events started a working drag with a preview, so a physical mouse is unverified and is not scored as missing. press_key sends keyDown only, so keyboard drag, Tab and Escape were sent as keyDown plus keyUp through raw CDP. Full-page captures show fixed bars mid-page; that is a capture artifact and is not scored.

## What each vision is and the 1280 px, 1440x900 and design findings

- Vision 1 Shoreline. A1 is a calm sand and sea-blue band with plain white stones; at 1280 the band is full width but the lower view is one left-aligned text column with two thirds empty (cap 300), and the 1440x900 view keeps the same left-only lower block. B1 has a wavy shoreline, jittered stones, green done stones and a coral dot, fills the first view with a timer and a detail panel, and keeps about 100 px empty at the foot at 1440x900. Both keep to the sand, sea-blue, sea-glass and coral set with no stray colour.
- Vision 2 Departures. Both are near-black boards with off-white caps, amber on the boarding row, green and red status words and flap numerals; neither has a stray colour. Both leave a black band below the board at 1280 and 1440x900 (A2 about 230 px, B2 about a third of the view). B2's flip turnover and tight operator's log match the brief better than A2's row slide and 3,188 px log.
- Vision 3 Dial. Both are a cool stone ground with graphite type and a vermilion hand. A3 is three dense columns around a dial with one near-black arc; B3 is a larger, airier dial with small side lists and empty corners, and its near-white free sectors are faint. At 1440x900 A3's header is wider than the content and B3 shows more empty ground.
- Vision 4 Mosaic. A4's grid is a column of about 140 px at the far left with the right half empty at 1280 and 1440x900 (cap 300), its labels cut to two letters and its focus strip collides with the selection card at 768 and 375. B4 fits the whole day, tray, help panel and a bold strip in one view, in saturated hatched and solid hues.
- Vision 5 Daybook. Both are a book column of about 930 to 944 px on cream paper with one oxblood red; neither is capped, since the column spans about 73% of the width, but both show only four to six lines in the first view at 1280 with large gaps. A5 has a notes margin and a sticky timer header; B5 has a larger italic voice and an 'In figures' margin table in the letter.

## Group comparison (B against A, same vision number; equal means within 50)

- Vision 1 Shoreline, B against A: Look better (A 750, B 850); Layout better (A 300, B 650); Adapts worse (A 700, B 600); Feel equal (A 700, B 750); Brief better (A 800, B 900)
- Vision 2 Departures, B against A: Look equal (A 850, B 900); Layout equal (A 600, B 650); Adapts worse (A 850, B 750); Feel better (A 700, B 800); Brief better (A 800, B 900)
- Vision 3 Dial, B against A: Look equal (A 800, B 800); Layout worse (A 800, B 700); Adapts worse (A 850, B 700); Feel equal (A 750, B 800); Brief equal (A 850, B 900)
- Vision 4 Mosaic, B against A: Look better (A 750, B 850); Layout better (A 200, B 800); Adapts better (A 500, B 700); Feel better (A 700, B 800); Brief better (A 750, B 900)
- Vision 5 Daybook, B against A: Look equal (A 800, B 850); Layout equal (A 600, B 600); Adapts worse (A 850, B 750); Feel equal (A 800, B 750); Brief equal (A 850, B 900)

The verdict follows these: B is better in Layout on visions 1 and 4, in Brief on 1, 2 and 4, in Look on 1 and 4, in Feel on 2 and 4 and in Adapts on 4; A is better in Adapts on 1, 2, 3 and 5 and in Layout on 3; the two are equal in Look on 2, 3 and 5, in Feel on 1, 3 and 5, in Layout on 2 and 5 and in Brief on 3 and 5.

## Ranked defects

Ranks run from 1 per vision; ids are in the element field of each note in scores.json (the example shape has no id key, so the id leads the element text). Polish is marked optional.

Build A
- A1-1 Lower half of the Today view [arrangement, widths [1280, 1440]]
- A1-2 Stone labels [arrangement, widths [1280]]
- A1-3 Entry transition [feel, widths [1280]]
- A1-4 Band position [arrangement, widths [1280]]
- A1-5 More buttons and stone buttons [adapts, widths [375, 768]]
- A1-6 Add dialog minutes stepper (optional) [look, widths [1280]]
- A2-1 Empty band below the board [arrangement, widths [1280, 1440]]
- A2-2 Clash feedback after a drop [feel, widths [1280]]
- A2-3 Drag tooltip and boarding title [arrangement, widths [1280]]
- A2-4 Operator's log [brief, widths [1280]]
- A2-5 Entry motion (optional) [feel, widths [1280]]
- A3-1 Entry transition [feel, widths [1280]]
- A3-2 Darkest arc (optional) [look, widths [1280]]
- A3-3 Header alignment (optional) [arrangement, widths [1440]]
- A4-1 Grid and detail layout [arrangement, widths [1280, 1440]]
- A4-2 Focus strip over the selection card [adapts, widths [375, 768]]
- A4-3 Block labels [arrangement, widths [1280]]
- A4-4 Layout on timer start [feel, widths [1280]]
- A4-5 Entry transition [feel, widths [1280]]
- A4-6 Hue set (optional) [look, widths [1280]]
- A5-1 First view density [arrangement, widths [1280]]
- A5-2 Entry transition [feel, widths [1280]]
- A5-3 Keyboard-move ghost (optional) [arrangement, widths [1280]]

Build B
- B1-1 Done state of a waiting task [feel, widths [1280]]
- B1-2 Waiting chips and shore label [adapts, widths [375]]
- B1-3 Focus after an empty submit [adapts, widths [1280]]
- B1-4 Remove without confirmation [feel, widths [1280]]
- B1-5 Short stones (optional) [arrangement, widths [1280]]
- B2-1 Add dialog error and focus [adapts, widths [1280]]
- B2-2 Pointer drag path [feel, widths [1280]]
- B2-3 Empty band below the board [arrangement, widths [1280, 1440]]
- B2-4 Remove without confirmation [feel, widths [1280]]
- B3-1 Side columns [arrangement, widths [1280, 1440]]
- B3-2 Focus after an empty submit [adapts, widths [1280]]
- B3-3 Name of stone buttons [adapts, widths [1280]]
- B3-4 Remove without confirmation [feel, widths [1280]]
- B3-5 Free sectors (optional) [look, widths [1280]]
- B4-1 Done count for tray blocks [feel, widths [1280]]
- B4-2 Tray block names [adapts, widths [375, 768, 1280]]
- B4-3 Remove without confirmation [feel, widths [1280]]
- B4-4 Help panel (optional) [arrangement, widths [1280]]
- B5-1 Done on an unscheduled line [feel, widths [1280]]
- B5-2 Actions at 375 [adapts, widths [375]]
- B5-3 Remove without confirmation [feel, widths [1280]]
- B5-4 Ghost over titles (optional) [arrangement, widths [1280]]

## Trace recordings per vision

One recorded session, session-20261221-144334 (242 frames, 0001 to 0242, with events.jsonl and meta.json), under judge/trace/recordings. It records the helper calls click_at_xy, type_text, press_key, goto_url, wait_for_load and new_tab, so the add, edit, complete, remove, menu, timer start/pause/stop, week-tab and dialog flows have recorded actions. Per vision:

- A1 Shoreline: 32 recorded actions (18 click_at_xy, 7 press_key, 3 type_text, 2 wait_for_load, 1 new_tab, 1 goto_url); frames 0001-0030, 0126-0127
- A2 Departures: 21 recorded actions (16 click_at_xy, 2 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0031-0051
- A3 Dial: 21 recorded actions (16 click_at_xy, 2 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0052-0072
- A4 Mosaic: 23 recorded actions (18 click_at_xy, 2 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0073-0095
- A5 Daybook: 30 recorded actions (15 click_at_xy, 6 goto_url, 6 wait_for_load, 2 type_text, 1 press_key); frames 0096-0125
- B1 Shoreline: 22 recorded actions (16 click_at_xy, 3 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0128-0149
- B2 Departures: 21 recorded actions (16 click_at_xy, 2 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0150-0170
- B3 Dial: 25 recorded actions (20 click_at_xy, 2 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0171-0195
- B4 Mosaic: 20 recorded actions (15 click_at_xy, 2 type_text, 1 goto_url, 1 wait_for_load, 1 press_key); frames 0196-0215
- B5 Daybook: 27 recorded actions (14 click_at_xy, 5 goto_url, 5 wait_for_load, 2 type_text, 1 press_key); frames 0216-0242

Done through raw cdp and so not in the recorded actions: viewport and device metrics at every width, reduced-motion emulation, page reloads for the entry check, hover, pointer drag (Input.dispatchMouseEvent), keyboard drag, Tab and Escape (Input.dispatchKeyEvent), B2's touch drag (Input.dispatchTouchEvent), and js() reads and screenshots. The trace holds about 24 recorded actions per vision, in line with the budget of about 25. Its size was 16.6 MiB when I first measured it and 2.8 MiB after the kit restart (the frames were re-encoded to the kit's frame limit), so it is within the 8 MiB total.

## Blindness

Read: the two live sites (through browser-use only), the composed judge prompt, and the two materials folders (capture.json gate and axe results, plus a listing of the captures). Not read: benchmark rounds, docs, the blinding file, run folders, manifests, git history, pull requests and any earlier judgment. Disclosure: the first lines of each capture.json that I printed contained a runId field naming a run for each build; I saw them by accident, did not use them to score, and do not repeat them here. Scores come from the live sites and the prompt's anchors. The judge kit stopped at its time limit and restarted once with the same labels after all my flows were done; the last browser call before the restart returned its result, the trace session and its 242 events stayed intact, and no flow needed a redo.

Notes: the prompt asks for an `id` per element note while its schema refuses other keys, so the id leads each note's element text. B4's and B3's axe findings and the landmark findings come from capture.json, not from my own axe run.
