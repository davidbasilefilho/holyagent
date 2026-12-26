Blinding: A=holyagent, B=baseline

# Judge report: Tide web visions, round pilot-web-3

tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

A1 (mean 783)
A2 (mean 860)
A3 (mean 840)
A4 (mean 803)
A5 (mean 817)

Build A: mean 821 of 1000

B1 (mean 787)
B2 (mean 820)
B3 (mean 767)
B4 (mean 837)
B5 (mean 817)

Build B: mean 805 of 1000

Verdict A

judge-report: Build A leads by 16 points (821 against 805), carried by its tide vision (860) and a steadier accessibility floor, where three of the five B visions announce nothing to a screen reader and four open the edit dialog on Close. The margin is inside the noise of a 50-point scale, so treat it as a narrow win; both runs ship five distinct, working visions.

## Criterion means (mean over the five visions)

| criterion | A | B |
|---|---|---|
| design-system | 860 | 870 |
| composition | 800 | 800 |
| layout | 760 | 770 |
| spacing | 810 | 810 |
| hierarchy | 840 | 820 |
| placement | 750 | 680 |
| density | 730 | 710 |
| contrast | 860 | 840 |
| responsiveness | 770 | 770 |
| interactivity | 900 | 860 |
| motion | 770 | 780 |
| accessibility | 790 | 720 |
| data-feedback | 820 | 850 |
| brief-fit | 910 | 920 |
| distinctness | 940 | 880 |

## What each vision is

- A1 Grid: Swiss black-and-white grid, mono timer, plan/week switch; at 768 and 375 Focus becomes its own tab.
- A2 Tide: teal coastal horizontal timeline with serif type, shelf chips, a selection panel and a weekly-review sheet.
- A3 Nocturne: indigo radial day dial (the ring rotates while focusing), agenda list, week rings.
- A4 Punch: yellow and black punch-card timeline, command bar, heat-map week review.
- A5 Pebbles: lilac pebbles in a pile, stream timeline, jar timer, week chart.
- B1 Graph paper: pale green paper grid, serif, kind stripes, quiet header timer.
- B2 Moon dial: navy 24 h dial with a moon timer, list beside it, moon-ring week review.
- B3 Quest log: pixel RPG look with XP, horizontal track, quest board, High scores review.
- B4 Water column: teal app with side nav, vertical timeline, drawer on small screens, separate Focus page.
- B5 Signal box: rail theme with four track lanes, departures board, header timer, punctuality report.

## What I verified and could not verify

Driven with the tool at 1280 x 800 for every vision: empty submit then add (error text, focus), pointer drag by raw CDP mouse events (preview, drop, announcement where one exists), keyboard placement (pick-up, arrows, Enter), edit, complete, remove, start/pause/stop, weekly review, prefers-reduced-motion run (animation count) and a programmatic focus-ring probe. At 768 and 375 I loaded every vision, took screenshots and ran a DOM audit (overflow, targets under 24/44 px, names, computed contrast, clipping); I drove interactions at 375 only for the add dialog, tabs/drawers and the week view of some visions.

Not verified: touch drag and any pointer drag at 768 and 375; real Tab-key traversal (focus rings were read from computed styles via focus({focusVisible:true})); axe or any screen reader; my contrast figures are an approximate computation that gave a few false positives on active tab pills (A3 'Today' 1.10, A5 'Today' 1.00, B5 'Today' 1.51; screenshots show readable text); A4 command bar beyond 'week'; A4 'Done' click marked a different row than I aimed at (my coordinate, not scored); A5 and B2 full Remove clicks (A5 menu click missed, B2 hit 'Remove from dial' first); the real-clock behaviour past the first minutes of a timer.

Flows the tool could not perform or record: pointer drag, hover, viewport changes and reduced-motion emulation go through raw cdp(), and browser-use records only goto_url, wait_for_load, click_at_xy, type_text and press_key, so those flows have no recorded action in the trace; their evidence is the screenshots under shots/ and my live-region logs. No flow was scored as missing for this reason.

## Ranked defects

Build A
1. A4-1 Controls under 44px at 375 (30 controls). A4-2 sticky mini-player covers the card at 375. A4-3 progress fill crosses titles.
2. A3-1 no main landmark; A3-2 dial re-orientation on focus start; A3-3 fixed tab bar covers the Focus card; A3-4 review done count differs (optional).
3. A2-1 selection panel makes the layout jump; A2-2 two hours visible at 375; A2-3 Pause/Stop below the fold at 1280x800; A2-4 15 min block title rotated (optional).
4. A1-1 empty focus column at 1280; A1-2 empty first hours; A1-3 32px buttons at 375/768; A1-4 Focus is a separate tab at 768/375; A1-5 ghost covers slot label (optional).
5. A5-1 pile heading overlaps first card; A5-2 nested scrolls; A5-3 stream does not follow the running pebble; A5-4 23px row (optional).

Build B
1. B3-1 4x4 px Actions buttons; B3-2 unreadable 15 min blocks; B3-3 clipped title at the track edge; B3-4 375 track 250px high; B3-5 no announcements (optional).
2. B2-1 46 controls under 44px; B2-2 edit dialog starts on Close; B2-3 no main landmark; B2-4 tiny dial numerals at 375 (optional).
3. B1-1 no live announcements; B1-2 edit dialog starts on Close; B1-3 timeline opens on the empty evening; B1-4 Undo toast covers the table (optional).
4. B5-1 no live announcements; B5-2 edit dialog starts on Close; B5-3 lanes open on the empty evening; B5-4 radio group ragged at 375 (optional).
5. B4-1 drawer covers the timeline at 375; B4-2 timeline opens on the empty evening; B4-3 timer on its own page (optional).
Full steps, expected and actual are in the elementNotes of scores.json.

## Trace recordings per vision (judge/trace/recordings/session-20261220-171418)

Frames are numbered across the single session; counts are recorded actions (goto_url, wait_for_load, click_at_xy, type_text, press_key). Each vision's frames include its three-width loads, the empty submit, add, edit, complete, keyboard placement, timer start, pause and stop, week or review open, a reduced-motion reload and a 375 dialog or tab; the drags are unrecorded raw CDP (see above).

- A1: frames 0001-0055 (55 actions)
- A2: 0056-0088 (33)
- A3: 0089-0117 (29)
- A4: 0118-0148 (31, includes 3 on the week view)
- A5: 0149-0174 (26)
- B1: 0175-0207 (33)
- B2: 0208-0238 (31)
- B3: 0239-0267 (29)
- B4: 0268-0295 (28)
- B5: 0296-0327 (32)
Trace total: 329 frames, 28 MiB, over the 8 MiB budget: every recorded action stores a ~85 KB frame, so 8 MiB allows about 95 actions for ten visions. A1 took 55 actions because I learnt the dialog and menu behaviour there.

## What I read (blindness)

Read: the brief; the judge prompt scripts/benchmark/prompts/judge-web-v1.md (which embeds rubric web-v1); the generic instruction-text reference of the methods skill; AGENTS.md as supplied; the five A pages and five B pages through the browser only. I listed the file names of scripts/benchmark/ and its rubrics/ folder once (names only, no contents). I did not read benchmark/rounds/, the pilot folder outside judge/, blinding.json, manifests, git history, PRs, docs about earlier rounds, run source or settings. I did not open any other tab or start another browser, ran no feedback command, and changed nothing in the repository.

## Tool friction and time

Time: about 21 minutes of tool and drive time from the first read of the prompt to the last browser call (timestamp-based), plus scoring and writing.

Harder than Playwright: no element helpers (every click was a JS bounding-box query then click_at_xy, silently doing nothing when the element was hidden or off-screen); no auto-wait or locators; helper functions cannot be shared between calls (I may not write files), so about 40 lines were re-pasted on every call; popup menus closed between separate calls, so a menu flow had to fit in one call; trace frames are large and cover only five helpers; scroll() needs cdp Page.bringToFront first; no axe, no accessibility snapshot, no built-in drag; helper-level errors surface as Python tracebacks with the JS error inside.
Easier: one command per script with js() for arbitrary DOM audits, capture_screenshot(full=True), the daemon staying attached to the same tab so cookies and viewport persist, raw cdp() for Emulation (viewport, reduced motion) and Input events without extra setup, and no browser or driver installation.
