# Judge report, Tide web visions, round 2026-12-web-5

Judge prompt judge-web-v6, rubric web-v5, evaluator blinded-judge-2026-12-22. Every mean below comes from `scores.json`, weighted by criteria (Look 2, Layout 6, Adapts 2, Feel 3, Brief 2, out of 15) and rounded.

Blinding: A = holyagent-sonnet-web-r1, B = baseline-web-r2, C = holyagent-web-r1, D = baseline-web-r1, E = holyagent-web-r2, F = holyagent-sonnet-web-r2

Tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

A1 (mean 760)
A2 (mean 823)
A3 (mean 880)
A4 (mean 800)
A5 (mean 840)

B1 (mean 680)
B2 (mean 673)
B3 (mean 777)
B4 (mean 753)
B5 (mean 860)

C1 (mean 757)
C2 (mean 707)
C3 (mean 837)
C4 (mean 797)
C5 (mean 783)

D1 (mean 747)
D2 (mean 667)
D3 (mean 843)
D4 (mean 793)
D5 (mean 847)

E1 (mean 757)
E2 (mean 837)
E3 (mean 867)
E4 (mean 873)
E5 (mean 857)

F1 (mean 787)
F2 (mean 860)
F3 (mean 880)
F4 (mean 843)
F5 (mean 850)

Build A: mean 821 of 1000
Build B: mean 749 of 1000
Build C: mean 776 of 1000
Build D: mean 779 of 1000
Build E: mean 838 of 1000
Build F: mean 844 of 1000

Verdict F

judge-report: Build F is first at 844, but only 6 points above E (838) with no group between them more than 50 apart, so read F and E as level, with A (821) close behind. D (779), C (776) and B (749) trail mostly through cut-off or half-empty desktop screens, and B and D each load two visions with no entry transition.

## Group means and leads

| Run | Look | Layout | Adapts | Feel | Brief |
| --- | ---- | ------ | ------ | ---- | ----- |
| A   | 900  | 730    | 790    | 890  | 940   |
| B   | 880  | 660    | 720    | 750  | 910   |
| C   | 890  | 690    | 730    | 800  | 930   |
| D   | 900  | 670    | 830    | 790  | 920   |
| E   | 890  | 790    | 790    | 870  | 930   |
| F   | 900  | 800    | 840    | 840  | 930   |

Leads above 100 points, which I treat as clearly better:

- Layout: F over B (140), C (110) and D (130); E over B (130) and D (120).
- Adapts: F over B (120) and C (110); D over B (110).
- Feel: A over B (140); E over B (120).
- Look and Brief: no run leads another by more than 100, so all six look alike there.

## What each vision is

1. Grid, a Swiss day page with inbox, timeline, focus timer and week table. All six are close relatives: large date, hairlines, one blue. B1, D1 and F1 show the most timeline.
2. Tide Coming In, a river band with a shelf, a focus card and a weekly side sheet. A2 has the strongest waves; E2 and F2 fit 1280 by 800 best.
3. Nocturne, a day ring with a sweeping hand, two lists and seven week rings. The ring turns to the selected task in all six (checked).
4. Punch, a quarter-hour card with a command line, queue, timer and week cards. E4 fits the whole day on one screen.
5. Pebbles and Jar, a tray, a winding stream, a jar timer and last week's stacks. E5 shows the whole day as an S-shaped stream.

## Desktop at 1280, then 1440 by 900

I judged density on the unscrolled 1280 by 800 first view and measured page heights there. One sentence of the judge prompt says 1280 by 900; I used 800, as my Assignment says. The large cuts below (B2, C2, D2, B4, D4) are all taller than 900 too, so they hold at either height.

- Grid in every run gives roughly 135 to 200 px to the date header and leaves the inbox partly empty. All six score 700 or less on Layout.
- River page height: B2 929, C2 992, D2 1067. Each cuts the shelf or the Start focus button.
- Punch page height: B4 953, D4 991, and A4 812 (slight).
- At 1440 by 900 the second check agrees: D2 1067, D4 999, B4 953, C2 932 and E3 942 still scroll.
- Ring and pebble visions fit or nearly fit in all runs.

## Design system and stray colour

- Each vision reads as its brief's concept with its own palette and type; I found none with a default or lifeless system.
- Stray colour: red error text in the Grid add dialog of A1, C1, D1, E1 and F1, and red error text plus a blue focus ring in E4. The Grid and Punch briefs name one signal colour, so I charged these in Look and in Brief.
- B1 keeps its Grid error black, as do A4, B4, C4, D4 and F4 in Punch.
- I did not count red or pink validation text in the River, Nocturne and Pebbles visions as stray. I read those palettes as leaving room for a warning tone, which is a judgement call.
- Category colours in the Grid visions are muted squares beside a named category, as the brief asks.

## Entry transitions

Each route was loaded fresh while I logged running animations and took frames in the first 1.3 seconds.

- No entry transition: B1, B2 (only the endless wave drift), D1 (the timeline jumps to now) and D2 (only the water drift). Their Feel is 600. The rubric's cap of 500 applies to Motion, one of the three criteria in Feel, and their interaction and data feedback are mostly sound.
- The other 26 routes play one, from 120 ms stamps to about 900 ms arc draws and river arrivals.
- Reduced motion: no running animation in A, B, D, E and F; C sets durations to 0.

## Verified

- All 30 visions viewed at 1280, 1440 by 900, 768 and 375.
- In all 30: add with an empty submit (inline error shown), add, edit, complete, remove, placing on the timeline by pointer drag and by keyboard, timer start, pause and stop, and the weekly review.
- Tab through the first 20 stops of every vision. No vision has a skip link. A computed outline or shadow was on every stop in 28 of 30. F5 stream pebbles and the E4 command input showed none by that check but show focus by an inner ring and a border.
- Focus after Stop: it falls to the body in A, B and E (all five) and in C1, C2, C3 and C5; C4 moves it to the command line; D and F keep it on the Stop button.
- Hover, by computed style, on the add button and one task element: the add button changes in 29 of 30 (not E1). The task element changed in 24, showed no change in D1, D5 and F5, and my selector missed it in A4, B1 and E4. I did not score those six on hover.
- Capture reports: build, type check, lint, console and axe (no serious or critical finding) pass for all six. C reports a moderate `region` finding on C1 and C5 at 375.

## Not verified

- No screen reader run; announcements were read from live regions.
- The six videos were not watched, and the 375 and 768 captures in the materials were not opened; the live pages were used at those widths.
- Pressed and disabled states and full hover coverage were not checked systematically.
- No touch gestures, frame-rate measurement or network-off test.
- C keeps its data between loads, so later C frames include my own test tasks. Page heights and first views were taken before the flows.
- Contrast was computed for text; only disabled controls and one sliding-pill false reading in E3 fell short.

## Ranked defects

Ids match the element notes in `scores.json`, which hold the steps, expected and actual results. "(o)" is optional polish.

### A

1. A1-1 tall Grid header, half-empty columns
2. A4-2 timer "66:00" breaks onto two lines
3. A4-3 long 375 layout with a fixed action panel
4. A5-4 adjacent pebble labels overlap
5. A2-5 15 minute river block has no readable title
6. A3-6 focus lost after Stop and Remove
7. A2-7 toast covers shelf and focus card
8. A2-8 finished task shows a live-looking Done button
9. A3-9 empty band under the unscheduled list (o)
10. A1-10 red dialog error (o)
11. A1-11 no skip link (o)

### B

1. B2-1 river page cuts shelf and Start focus
2. B1-2 no entry transition
3. B2-3 no entry transition
4. B1-4 three stacked bars at 375
5. B3-5 selected task actions off screen at 375
6. B4-6 queue selection actions off screen at 375
7. B4-7 card cut after 19:00
8. B3-8 truncated list and agenda titles
9. B1-9 18 px checkboxes
10. B2-10 truncated short river blocks
11. B1-11 focus lost after Stop
12. B1-12 empty field not marked invalid (o)
13. B1-13 no skip link (o)

### C

1. C2-1 river page cuts Start focus
2. C5-2 stacked toasts cover the jar controls and take clicks
3. C4-3 long 375 layout, actions far from the queue
4. C4-4 per-minute boxes under a slot count
5. C1-5 week table overflows at 375
6. C2-6 15 minute block shows no title
7. C1-7 tall header and empty columns
8. C3-8 toasts cover the ring
9. C2-9 two Pause buttons
10. C1-10 focus lost after Stop
11. C5-11 axe region finding (o)
12. C1-12 red dialog error (o)
13. C1-13 no skip link (o)

### D

1. D2-1 river page cuts shelf and timer
2. D4-2 card page scrolls
3. D1-3 no entry transition
4. D2-4 no entry transition
5. D4-5 long 375 card
6. D1-6 empty inbox under a tall header
7. D3-7 truncated agenda titles
8. D2-8 drag chip hides the refusal text
9. D5-9 clock switch spills out of the pile, day list clipped
10. D2-10 Remove wraps at 768 (o)
11. D1-11 red dialog error (o)
12. D1-12 no skip link (o)

### E

1. E2-1 week table columns collide at 375
2. E1-2 two-line date header, half-empty inbox
3. E4-3 date runs into the right edge at 375
4. E4-4 long 375 card
5. E5-5 truncated pebble labels, empty pile top
6. E2-6 toast covers the date heading
7. E3-7 focus lost after Stop (all five visions)
8. E5-8 toast covers the fast clock switch
9. E4-9 red and blue outside the one-yellow palette
10. E1-10 no hover change on Add task (o)
11. E3-11 empty lower panel, scroll at 1440 (o)
12. E1-12 red dialog error (o)
13. E1-13 no skip link (o)

### F

1. F4-1 placement mode stays on, empties the timer panel and ignores drag
2. F3-2 the same on the ring
3. F4-3 command reply cut at two lines and left stale
4. F1-4 empty lower inbox, 16 px checkboxes
5. F5-5 Undo toast covers the placement instructions
6. F1-6 long title runs into its time at 375
7. F2-7 action row scrolls and clips at 375
8. F5-8 sideways scrollbar after a 15 minute drop
9. F5-9 popover covers the tab bar (o)
10. F2-10 vertical title on a 15 minute block (o)
11. F1-11 red dialog error (o)
12. F1-12 no skip link (o)

## Recordings and tool use

Recordings are in `trace/recordings/`.

| Vision         | Recordings                                        |
| -------------- | ------------------------------------------------- |
| A1, A2, A3     | A1; A2; A3                                        |
| A4             | A4, A4-stop                                       |
| A5             | A5, A5-remove                                     |
| B1             | B1                                                |
| B2             | B2, B2-kb                                         |
| B3, B4, B5     | B3; B4; B5                                        |
| C1, C2, C3     | C1; C2; C3                                        |
| C4             | C4, C4-stop                                       |
| C5             | C5, C5-timer                                      |
| D1             | D1, D1b, D1c, D1-timer                            |
| D2             | D2, D2-timer                                      |
| D3, D4         | D3; D4                                            |
| D5             | D5, D5-place                                      |
| E1             | E1                                                |
| E2, E3, E4     | E2, E2-place; E3, E3-place; E4, E4-place          |
| E5             | E5                                                |
| F1             | F1, F1-place                                      |
| F2             | F2, F2-chip, F2-done, F2-drag                     |
| F3             | F3, F3-place, F3-timer                            |
| F4             | F4, F4-drag, F4-drag2, F4-place                   |
| F5             | F5                                                |

- D-375, E-375 and F-375 cover the narrow clicks on all five visions of D, E and F. ring-select covers ring selection on C3, D3, E3 and F3, and ring-select2 on A3 and B3.
- Nine `session-*` recordings hold automatic captures from the A to D surveys and early flows: A1 to A5 (121500, 121719, 121835, 122053), B1 to B5 (122134, 122323, 122657), C1 to C5 (122657, 123147, 123302) and D1 to D5 (123302).
- Recorded helpers carried the navigation, clicks, typing and key presses of the flows.
- Raw CDP or page script, not recorded as actions: viewport and reduced-motion emulation, the load captures for entry transitions, every pointer drag, hover, page measurements and reads, the Tab pass for E and F, a final Tab and focus-after-Stop pass on all six (it pressed Start and Stop by script), and page loads at 375, 768 and 1440. A drag recording such as F2-drag or F4-drag shows only the surrounding steps.
- Trace budget exceeded: 66 recordings, 1376 frames, 148,873,261 bytes (142 MiB) against 8 MiB. Frames were saved at about 80 KB, above the kit's 24,000 byte frame setting, and the long Tab passes added many. I deleted and altered no recording.

## Blindness

Read for this judgment: my Assignment brief, the composed judge prompt, the six materials folders (`capture.json` and the 1280 captures), the six live sites, and my own screenshots, helper scripts and trace. To work the tool I also read my method references, parts of the installed browser-harness source and `judge/trace/kit.json`. My harness loaded the repository's `AGENTS.md` on its own; it describes the repository and names no run of this round. I opened no run folder, manifest, `blinding.json`, earlier judgment, `docs/`, `benchmark/rounds/` or git history.
