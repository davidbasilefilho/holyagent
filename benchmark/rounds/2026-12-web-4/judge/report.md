Blinding: A=holyagent, B=baseline (Anthropic frontend-design skill)

# Judge report: round 2026-12-web-4 (blind)

tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

Prompt judge-web-v3, rubric web-v2. Every number below is computed from `judge/scores.json` as step 8 counts it: per vision the mean over its 15 criteria (look 2, arrangement 6, adapts 2, feel 3, brief 2), per build the mean of its five visions, rounded to an integer.

A1 (mean 720)
A2 (mean 810)
A3 (mean 817)
A4 (mean 630)
A5 (mean 837)

B1 (mean 770)
B2 (mean 773)
B3 (mean 823)
B4 (mean 810)
B5 (mean 830)

Build A: mean 763 of 1000
Build B: mean 801 of 1000

Verdict B

judge-report: Build B scores 801 against 763 for Build A, mostly because A's Mosaic vision loses half its page to an empty column and overlapping cards (A4, 630) and A's Shoreline has a hidden stepper and a crowded band end (A1, 720), while B's weakest group is adapts (B1 550, four of five visions at 600 or less) because an empty submit leaves focus on the submit button in B1, B2, B3 and B5 and three B visions carry serious axe findings. The daybook and dial pairs are within 10 points (837 against 830, 817 against 823) and the departures pair favours A by 37 (810 against 773), so the 38-point gap comes mostly from A4 against B4 (630 against 810).

## Scores by group

| Vision | look | arrangement | adapts | feel | brief | mean |
|---|---|---|---|---|---|---|
| A1 | 800 | 650 | 600 | 800 | 850 | 720 |
| A2 | 850 | 750 | 800 | 850 | 900 | 810 |
| A3 | 850 | 800 | 700 | 850 | 900 | 817 |
| A4 | 800 | 450 | 600 | 750 | 850 | 630 |
| A5 | 900 | 850 | 650 | 850 | 900 | 837 |
| B1 | 850 | 750 | 550 | 850 | 850 | 770 |
| B2 | 850 | 750 | 650 | 800 | 850 | 773 |
| B3 | 850 | 850 | 600 | 850 | 900 | 823 |
| B4 | 900 | 800 | 600 | 850 | 900 | 810 |
| B5 | 900 | 850 | 600 | 850 | 900 | 830 |

## What each vision is, and the evidence behind each score

### Build A

**A1 Shoreline (mean 720)**

- look 800: 1280 today, add dialog and last week at 1280/375: one sand, sea-blue, sea-glass and coral token set drives stones, tabs, dialogs and review bands, review text 5.99 to 8.87:1; the duration stepper in the add dialog is broken (see A1-1).
- arrangement 650: 1280 today with a drag in progress: wide band with tray above matches the brief, but the red present line cuts through '21:30 to 22:15', the end stone 'Renew the...' wraps to four lines with its menu dots over the time, the band grows about 135 px when a dropped stone needs a second lane, and the add dialog's + button is covered by the time input.
- adapts 600: 375/768/1280: no page overflow and the band scrolls sideways, an empty submit returns focus to the name field and results are announced, but axe reports label-content-name-mismatch (serious) on the five tray stones at every width, the menu dots are 28 px at 375 and there is no skip link.
- feel 800: 1280 pointer drag showed a 16:30 chip, a drop marker and 'lands 16:30 to 17:00, over Prototype' text; keyboard Enter, Down, Right set 22:30 with live text; timer pause, stop, edit, done and remove all announced; the water edge is invisible at 1 of 45 minutes so the progress bar carries the state.
- brief 850: 1280 today and last week: tray 'above the waterline', stones on a sand band, tide timer with pause and stop, a review of seven slim bands with a 85% tally, all flows present and distinct from visions 2 to 5; the present line sits right of centre at 21:40, not left.

**A2 Departures (mean 810)**

- look 850: 1280/375 board and log: near-black ground, off-white type, amber only on the boarding band and countdown, green and red status always with a word, fixed-width flap numerals, two type sizes; lowest text pair 6.78:1.
- arrangement 750: 1280 board during a drag and at rest: boarding band, fixed columns and a side platform read like a departures board, but the drop tag '22:00 CLASHES WITH READ TWO CHAPTERS' paints over the NOW chip and the lower 40% of the page is empty once the past rows fold into Departed.
- adapts 800: 375/768/1280: no overflow, controls 44 px, no axe violations, an empty submit returns focus to the name field and every action is announced; no skip link, and at 375 the platform becomes a sideways-scrolling strip.
- feel 850: 1280 pointer drag gave a drop line, a 22:00 tag and 'Dragging Water the plants' text; keyboard Enter, Down moved with a key legend bar and announcements; call to board, hold, stop, depart, edit, remove all gave live text; the flap turnovers cannot be judged in stills.
- brief 900: 1280 board, boarding and operator's log: every Tide flow is present with a seven-day log, on-time and delayed words, a week total line (31 of 36 done) and a clearly different layout, type and colour from visions 1, 3, 4 and 5.

**A3 Dial (mean 817)**

- look 850: 1280 today and week: cool stone ground, graphite type, a single vermilion hand and present hour, grey-blue arcs that deepen when done, light lowercase labels; smallest text 6.22:1, nothing off-system.
- arrangement 800: 1280 today: dial centred with a recessed night band, the focused task and time in the open centre and a short list each side; the right list outgrows the dial (page 808 px, Read two chapters below the fold after adding a task) and arcs carry no labels.
- adapts 700: 375/768/1280: no overflow, the dial leads at 375, no axe violations, focus ring 2 px and an empty submit focuses the name field; 27 of 39 buttons are under 44 px at 375 (handles 32 x 44, actions 36 x 36) and there is no skip link.
- feel 850: 1280 pointer drag showed 'place at 18:30' in the centre and a dashed rim preview, Space and Right moved a task to 22:45 with live text, the hand moved to the task and counted 28:58 after a minute, pause, stop, done, edit and remove were announced.
- brief 900: 1280 today and week: all flows work and the week shows seven dials with planned outlines, focused shade, totals above and a day table; the concept, layout and type are distinct from the other four visions.

**A4 Mosaic (mean 630)**

- look 800: 1280/768/375 and week: chunky rounded type, six saturated hues with dark ink outlines and hatched, solid and outline patterns, text 6.62 to 16.45:1; a finished block keeps its hatched planned pattern, which blurs the meaning of solid and hatched.
- arrangement 450: 1280 today: grid and tray fill the left 40% and the right half is a detail card with most of its column empty; block names are cut to 'Re...', 'De...', 'Lu...'; starting focus shifts the layout 54 px; at 768 and 375 the 'Nothing in focus' strip lies over the detail card.
- adapts 600: 375/768/1280: no overflow and no axe violations, an empty submit focuses the name field and results are announced; at 375 and 768 the strip overlaps the detail card, at 375 Add task shrinks to a '+' and 9 of 16 buttons are under 44 px; no skip link.
- feel 750: 1280 pointer drag showed a '19:00 to 19:30' tag over the ghost and 'Laid ... 19:00 to 19:30' text; keyboard Enter, Down, Right laid a block at 22:30 with a tag and live text; start, pause, stop and done worked with a count down to 'Two of two left 29:58'; the preview tag overlaps the ghost.
- brief 850: 1280 today and week: tray blocks sized to their tiles, a bold strip with tiles left, and a week of seven grids with focused, hatched and outline tiles and day tallies; every Tide flow works and the vision is distinct from 1, 2, 3 and 5.

**A5 Daybook (mean 837)**

- look 900: 1280/375 and the letter: warm cream paper, near-black ink and one oxblood used like a red pen, book serif with italic annotations and quiet capitals; lowest text pair 6.15:1, nothing else coloured.
- arrangement 850: 1280 and 375 day page: one narrow column with times in the left margin, annotations at the right and gaps proportional to free time; the keyboard preview 'overlaps Read two chapters' prints over that line's title and the drag ghost runs off the right edge.
- adapts 650: 375/768/1280: no overflow, no axe violations, focus rings 2 px and an empty submit returns to the title field; at 375 52 of 55 buttons are under 44 px (play and menu 32 px, done circle 28 px) and there is no skip link.
- feel 850: 1280 pointer drag showed a ghost, a red rule with 22:15 and 'written in at 22:15' text; keyboard Enter, Up moved a line to 21:30 'overlapping Read two chapters' with live text; start gave a dotted underline and '28:56 left' in the margin and header; pause, stop, strike through, edit and remove worked.
- brief 900: 1280 day page and week's letter: all Tide flows work and the letter has a paragraph per day with figures in sentences and a margin table of totals; the concept and type are distinct from the other visions.

### Build B

**B1 Shoreline (mean 770)**

- look 850: 1280/768/375 and past week: sand, sea-blue and sea-glass tokens, tilted pills, a waved shoreline and labels that flip dark to light at the water edge; text 5.15 to 7.62:1; new stones lose their in-stone label (see B1-3).
- arrangement 750: 1280 today: tray, band, controls and a detail column are ordered and the past week stacks seven bands, but dropped stones are empty pills with a 13 px caption in the water, and at 375 the tray is one clipped row and only three stones show.
- adapts 550: 375/768/1280: no overflow, but an empty submit leaves focus on 'Add the stone' with typing going nowhere, axe reports label-content-name-mismatch (serious) on 5 to 7 stones at every width plus landmark findings, no skip link and 6 of 18 buttons are under 44 px at 375.
- feel 850: 1280 pointer drag showed a ghost, a dashed 21:00 slot and 'set on the shore, 21:00 to 21:30'; keyboard Enter, M, Down, Right moved a stone to 22:45 with 'can go no further' text; pause, stop, edit, done and remove were announced; a thin water edge appeared on Design critique.
- brief 850: 1280 today and past week: tray, timer with a large '44 min left' and pause and stop, and seven shoreline bands with tallies; all flows work and it is distinct from visions 2 to 5; done stones use navy in the review rather than the brief's sea-glass.

**B2 Departures (mean 773)**

- look 850: 1280/375 and the log: near-black ground, amber for the boarding band, green and red status with words, flap numerals and one condensed capital face; lowest text pair 6.38:1.
- arrangement 750: 1280 board: a large boarding band, fixed columns and a platform panel are clear, but about 40% of the page under the rows is empty and the log's SCHED and ACTUAL headers sit over a weekday and a date.
- adapts 650: 375/768/1280: no overflow, no serious axe findings (landmark moderate), but an empty submit leaves focus on 'ADD SERVICE', all 20 buttons are under 44 px at 375 (handles and menus are 40 px), and there is no skip link.
- feel 800: 1280 a fast pointer drag was ignored with no feedback and a paced one showed a drop line, '22:45' tag and 'on the board at 22:45' text; keyboard Enter and Down moved to 22:30 with 'no free slot' text; hold, stop, arrived, edit and remove worked.
- brief 850: 1280 departures and log: every Tide flow is present, with the log as seven day rows, best-day mark and a week total (22 on time, 9 delayed, 5 cancelled); the per-day services sit behind each row, and the look follows brief 2 and is distinct from visions 1, 3, 4 and 5.

**B3 Dial (mean 823)**

- look 850: 1280/768/375 and week: pale stone ground, graphite, one vermilion hand, light lowercase numerals and a recessed night band; text 5.46 to 12.11:1.
- arrangement 850: 1280 today: a large dial fills the page height without scrolling, the focused task and time sit in the centre, a waiting list left and totals right; at 375 rim numerals and arcs shrink to a small ring.
- adapts 600: 375/768/1280: no overflow and the dial leads, but an empty submit leaves focus on 'add task', axe reports label-content-name-mismatch (serious, 7) after interaction at 1280, all 11 buttons are under 44 px at 375 and there is no skip link.
- feel 850: 1280 pointer drop on the rim showed 'place 10:30 until 11:00' with a dashed slot; keyboard arrows moved a task to 22:45 with live text; focus, pause, stop and done counted 29:29; edit saved; remove only inside the edit dialog.
- brief 900: 1280 today and week: every flow works and the week shows seven dials, totals above and a day table with planned against focused; the dial is distinct from B1, B2, B4 and B5.

**B4 Mosaic (mean 810)**

- look 900: 1280/768/375 and week: chunky rounded type, six distinct hues with dark text, hatched, solid and outline tiles with a printed key, offset shadows; text 7.14 to 15:1.
- arrangement 800: 1280 today: tray, grid and detail card in three columns with the grid fitting without scrolling and a focus strip below, but block names are cut to 'Morn...', 'Desig...' and at 375 the sticky strip clips the 23:00 row and the tray sits far below the grid.
- adapts 600: 375/768/1280: no overflow, but axe reports label-content-name-mismatch (serious) on 5 to 7 tray blocks at every width, focus after an empty submit lands on the dialog not the field, no skip link and at 375 the tray is about 1,300 px down.
- feel 850: 1280 pointer drag showed a 09:00 30 min chip over a dashed ghost and 'laid at 09:00 to 09:30' text; keyboard Enter, Down, Right laid a block at 22:45 with live text; start gave a strip with 'Three of three left 44:29', pause, stop, done, edit and remove were announced.
- brief 900: 1280 today and week: tray blocks sized to estimates, a bold strip with tiles left, a week of seven grids with tallies and a day card; every flow works and the style is distinct from the other visions.

**B5 Daybook (mean 830)**

- look 900: 1280/375 and the letter: cream paper with a soft grain, near-black ink, one oxblood for the present mark, links and best day, serif with italic annotations; lowest text pair 6.51:1.
- arrangement 850: 1280 day page: a narrow column with times at left, annotations and begin, done, move at right and an inline 22:45 rule when dragging; the keyboard preview 'Call the bank about the card' lies over 'Design critique'.
- adapts 600: 375/768/1280: no overflow and no serious axe finding (landmark moderate x4), but an empty submit leaves focus on 'Write it down', the begin, done and move links are 24 px high at 375 and there is no skip link.
- feel 850: 1280 pointer drag showed 'Water the plants' with a 22:45 rule and 'let go to write it here'; keyboard Enter, Down gave 'no free time' text and set 22:30; begin gave a dotted underline and '43:57' with pause and stop; done crossed the line; edit opens by its title; remove inside the dialog.
- brief 900: 1280 day page and the week's letter: every flow works and the letter has a paragraph per day with a margin table of totals (32:45 planned, 24:25 focused); the page is distinct from B1 to B4.

## Ranked defects

### Build A

**A1 Shoreline**

- A1-1 [arrangement, widths 1280] Add a stone dialog, minutes stepper: Steps: at 1280 click 'Add a stone' and look at 'How long, in minutes'. Expected: minus, value and plus all visible and clickable, clear of 'Starts at'. Actual: the 'Five minutes more' button (x 640-684) sits under the 'Starts at' input (starts x 642), so the plus control is hidden and unreachable.
- A1-2 [arrangement, widths 1280] Stones at the end of the band: Steps: at 1280 scroll the band to 21:00-23:00. Expected: stone labels and times readable, the present line clear of text. Actual: the red line runs through '21:30 to 22:15', and 'Renew the passport' (22:30) wraps to four lines with its menu dots over the time.
- A1-3 [adapts, widths 375, 768, 1280] Menu dots and tray stones: Steps: at 375 tap 'More for ...' and run axe. Expected: 44 px touch targets and names that contain the visible text. Actual: menu dots are 28 x 28 px, and axe reports label-content-name-mismatch (serious) on the five tray stones at 375, 768 and 1280.
- A1-4 (optional) [arrangement, widths 1280] Band lane on overlap: Steps: at 1280 drag 'Water the plants' to 16:30 over 'Prototype the onboarding flow'. Expected: no layout jump. Actual: a second lane opens and the band and everything below it move down about 135 px.

**A2 Departures**

- A2-1 [arrangement, widths 1280] Drop tag while dragging: Steps: at 1280 drag 'Water the plants' by its handle to just under the NOW line. Expected: the drop tag and NOW chip stay readable. Actual: the '22:00 CLASHES WITH ...' tag overlaps the NOW 21:44 chip.
- A2-2 (optional) [arrangement, widths 1280] Board area below the rows: Steps: load at 1280 x 800 late in the day. Expected: board fills the page. Actual: one row and 'End of service' leave about 40% of the page empty because the seven earlier rows are folded into Departed.
- A2-3 (optional) [adapts, widths 375, 768] Awaiting platform at 375: Steps: load at 375. Expected: the waiting tasks reachable without hunting. Actual: the five waiting tasks sit in a horizontal scroller above the board and 'Expense report' is cut at the edge; no skip link.

**A3 Dial**

- A3-1 [adapts, widths 375] Row controls on touch: Steps: at 375 tap the grip, the checkbox and the menu dots of a task row. Expected: 44 px targets. Actual: grips are 32 x 44, menu dots 36 x 36 and 27 of 39 buttons are under 44 px.
- A3-2 (optional) [arrangement, widths 1280] Day list beside the dial: Steps: at 1280 x 800 add a task and drop it on the rim. Expected: the day list stays in view with the dial. Actual: the list grows past the viewport and the last rows move under the fold.
- A3-3 (optional) [adapts, widths 1280] Skip link: Steps: Tab from the top at any width. Expected: a skip link to the dial or list. Actual: the first stops are today, add task, then the whole dial; no skip link.

**A4 Mosaic**

- A4-1 [arrangement, widths 1280] Detail panel and empty right column: Steps: load at 1280 x 800, select a block. Expected: weight spread across the page. Actual: the grid and tray occupy x 40-550, the detail card is about 280 px tall and the rest of the right side (x 575-1240, y 370-700) is empty.
- A4-2 [arrangement, widths 375, 768] Focus strip and detail card: Steps: load at 768 or 375 with nothing selected. Expected: the strip sits below the card. Actual: the 'Nothing in focus' card overlaps the 'Nothing selected' card and cuts its text.
- A4-3 [arrangement, widths 375, 1280] Block names: Steps: look at the tray and grid at 1280. Expected: names cut cleanly with enough room to identify a task. Actual: tray blocks read 'Re...', 'Pla...', 'Str...' and grid blocks 'De...', 'Lu...', 'An...'.
- A4-4 (optional) [arrangement, widths 1280] Start focus layout jump: Steps: at 1280 press Start focus. Expected: no layout move. Actual: the strip widens and the tray and detail card jump 54 px right.
- A4-5 (optional) [brief, widths 1280] Done block pattern: Steps: mark a block done. Expected: finished tiles solid per the brief's key. Actual: the block keeps the hatched planned pattern with a tick.

**A5 Daybook**

- A5-1 [adapts, widths 375] Controls on touch: Steps: at 375 tap start, menu dots and the done circle on a line. Expected: 44 px targets. Actual: play and menu are 32 px and the done circle 28 px; 52 of 55 buttons are under 44 px.
- A5-2 [arrangement, widths 1280] Overlap preview label: Steps: at 1280 pick up 'Renew the passport' by keyboard and press Up twice. Expected: the preview sits beside the covered line. Actual: 'overlaps Read two chapters' paints over that line and only the 's' of its title shows.
- A5-3 (optional) [arrangement, widths 1280] Drag ghost: Steps: at 1280 drag a line by its grip into the day. Expected: the ghost stays inside the page. Actual: the ghost card runs past the viewport's right edge and is clipped.

### Build B

**B1 Shoreline**

- B1-1 [adapts, widths 1280] Add dialog empty submit: Steps: at any width open 'Add a task' and press 'Add the stone' with the name empty. Expected: focus moves to the name field with the error announced. Actual: focus stays on 'Add the stone' (aria-invalid true, no alert), so typing goes nowhere.
- B1-2 [adapts, widths 375, 768, 1280] Stone buttons: Steps: run axe on the loaded page. Expected: names contain the visible text. Actual: label-content-name-mismatch (serious) on 5 to 7 stone buttons at 375, 768 and 1280, plus no main landmark.
- B1-3 [arrangement, widths 375, 1280] Dropped stones: Steps: at 1280 add 'Water the plants' and drag it to 21:00. Expected: the name on the stone like 'Coffee with Priya'. Actual: an empty pill with the name as a 13 px caption in the water; at 375 three stones show only captions.
- B1-4 (optional) [adapts, widths 375] Waiting tray at 375: Steps: load at 375. Expected: all waiting stones reachable. Actual: one row scrolls sideways and 'Call the bank about the card' is cut at the edge.

**B2 Departures**

- B2-1 [adapts, widths 1280] Add dialog empty submit: Steps: open 'Add service' and press 'ADD SERVICE' with the name empty. Expected: focus moves to the name field. Actual: focus stays on 'ADD SERVICE'.
- B2-2 [brief, widths 1280] Operator's log columns: Steps: open the log at 1280. Expected: each day's services with scheduled against actual. Actual: day rows show the weekday under SCHED and the date under ACTUAL and the services appear only after opening each day.
- B2-3 (optional) [feel, widths 1280] Pointer drag start: Steps: at 1280 press the platform handle and move 12 steps quickly to the board. Expected: a drop preview. Actual: nothing happened and no message; a 30-step paced drag worked (the tool may be the cause).
- B2-4 (optional) [adapts, widths 375] Touch targets: Steps: at 375 measure buttons. Expected: 44 px. Actual: all 20 buttons are under 44 px; handles and menus are 40 px.

**B3 Dial**

- B3-1 [adapts, widths 1280] Add dialog empty submit: Steps: open 'new task' and press 'add task' with the name empty. Expected: focus to the name field. Actual: focus stays on 'add task'.
- B3-2 [adapts, widths 375] Small touch targets and rim numerals: Steps: at 375 measure buttons and read the rim. Expected: 44 px targets and legible hours. Actual: all 11 buttons are under 44 px (today and week are 39 px high, focus, done and edit about 35 px) and the rim numerals are tiny in the capture.
- B3-3 (optional) [feel, widths 1280] Remove control: Steps: select a task and look for remove. Expected: a visible remove. Actual: only focus, done and edit; remove is hidden inside the edit dialog.

**B4 Mosaic**

- B4-1 [adapts, widths 375, 768, 1280] Tray blocks: Steps: run axe on the loaded page. Expected: names contain the visible text. Actual: label-content-name-mismatch (serious) on 5 to 7 tray blocks at 375, 768 and 1280.
- B4-2 [adapts, widths 375] Grid and tray order at 375: Steps: load at 375. Expected: the tray reachable near the grid. Actual: the grid is about 1,100 px tall with 62 px rows; the tray and Start button are below it and the sticky strip cuts the 23:00 row.
- B4-3 (optional) [arrangement, widths 1280] Block names: Steps: look at the grid at 1280. Expected: enough label to identify a task. Actual: 'Morn...', 'Desig...', 'Wate...' are cut to a few letters.
- B4-4 (optional) [adapts, widths 1280] Add dialog empty submit: Steps: open 'New block' and press 'Add block' with the name empty. Expected: focus to the name field. Actual: focus moves to the dialog container.

**B5 Daybook**

- B5-1 [adapts, widths 1280] Add dialog empty submit: Steps: open 'Write a new line' and press 'Write it down' with the text empty. Expected: focus to the 'What' field. Actual: focus stays on 'Write it down'.
- B5-2 [adapts, widths 375] Line actions on touch: Steps: at 375 tap begin, done and move. Expected: 44 px targets. Actual: the text links are about 30 x 24 px.
- B5-3 (optional) [arrangement, widths 1280] Move preview label: Steps: at 1280 press Enter on 'Find a time for Call the bank' and move it onto 'Design critique'. Expected: the preview beside the line. Actual: the red preview prints over the title of the line it covers.
- B5-4 (optional) [adapts, widths 375, 768, 1280] Landmarks: Steps: run axe at any width. Expected: one main and one banner. Actual: landmark-one-main, region, landmark-no-duplicate-banner and landmark-unique (moderate).

## What I verified and could not verify

Verified live, through browser-use, on every vision of both builds at 1280 px: load, add a task (an empty submit first, then a name), a pointer drag onto the timeline or rim with the preview read mid-drag, a keyboard move with its live text, start, pause and stop of the timer, edit, mark done, remove with its confirmation, and the weekly review. Every vision was also loaded at 768 and 375 px (page overflow, touch-target sizes, reflow), loaded with `prefers-reduced-motion: reduce` emulated with a few Tab presses to read focus rings and a skip-link check, and scanned for text contrast with a script that walks the text nodes (the lowest pair per vision is quoted in the evidence lines). Screenshots were read with my own vision under `web4/shots/` in the scratchpad.

Could not verify or only partly: animation quality (water creep, flap turnovers, hand sweep, ink underline, ripples) cannot be judged from stills and I did not play interaction.webm, so motion is scored on what each change explained and on reduced motion being honoured at the media-query level, not on the non-motion cue itself; hover and press states were not exercised beyond the pointer moving during drags; touch drags and screen-reader output were not tried (live-region text was read from the DOM); the full drag at 768 and 375 was not run, so pointer-drag results are from 1280 only and keyboard moves from 1280 only; state is not kept across a reload in any vision of either build (I treated that as outside the brief); the capture.json axe findings were used as given for serious rules at the widths I did not scan myself.

## Blindness

I read only: the composed prompt (`judge-prompt.md`, with the vision briefs and rubric), the two `capture.json` files, the file listings of the two materials folders (I did not open the screenshots or the video there; I judged the live sites), the two live sites, and my own recording folder under `judge/trace` (event names, URLs and sizes only, not `kit.json`). I read nothing that names a run or condition, no earlier judgment, no `benchmark/rounds/`, no `docs/`, no `blinding.json`, no run folder or manifest under the benchmark output folder, no git history or pull request. The harness also loaded the repository's AGENTS.md into my context; it names no run or condition and I used nothing from it to judge. The run labels A and B were never decoded.

## Trace: recordings per vision

browser-use records only the helpers `new_tab`, `goto_url`, `click_at_xy`, `press_key` and `type_text` (one frame each); `js`, `cdp` and `capture_screenshot` are not recorded. Frames are in `judge/trace/recordings/session-20261220-214036/` with `events.jsonl` (112 events, 7.9 MiB in total). Because one frame is about 70 KB, the stated 25 actions per vision (250) would have exceeded the 8 MiB cap, so I recorded each flow at least once and did the repeats through raw `cdp` or `js`. Flows done only through raw cdp are named as such.

Raw cdp in every vision: viewport changes (`Emulation.setDeviceMetricsOverride` at 1280, 768, 375), reduced motion (`Emulation.setEmulatedMedia`), `Page.bringToFront`, pointer drags (`Input.dispatchMouseEvent` press, move, release), hover moves during drags, and `js` reads of live regions, sizes and contrast.

- A1, frames 0001-0045: new_tab; click (open Add a stone, empty submit); type and Enter (add); Enter, ArrowRight/Down (keyboard drag from the tray, twice); clicks on the ••• menu, Edit, Mark done, Remove, Start the tide, Pause, Stop and Last week; Tab x8 under reduced motion; goto_url x3 (reduced motion, 768, 375 reloads). Raw: pointer drag, viewport, reduced motion.
- A2, frames 0046-0055: goto_url; click (Add task); type, Enter (add); Enter x2 (keyboard pick up and drop, arrows raw); click Call to board, click Pause; Tab x2. Raw: empty submit, pointer drag, stop, edit, mark departed, remove, log tab, reduced motion, widths.
- A3, frames 0056-0063: goto_url; click (add task); type, Enter (add); Enter (keyboard place; Space and arrows raw); click play (start focus), click pause; Tab. Raw: empty submit, pointer drag, stop, edit, mark done, remove, week tab.
- A4, frames 0064-0072: goto_url; click (Add task); type, Enter (add); Enter (keyboard pick up; arrows and drop raw); click at (0,0) that hit nothing (my script took a hidden duplicate Start focus button), click Start focus, click Week; Tab. Raw: empty submit, pointer drag, pause, stop, edit, done, remove.
- A5, frames 0073-0080: goto_url; click (Add a task); type, Enter (add); Enter (keyboard pick up on the grip; arrows and drop raw); click Start focus, click The week's letter; Tab. Raw: empty submit, pointer drag, pause, stop, edit, remove, done.
- B1, frames 0081-0090: goto_url; click (Add a task); type and Enter into the focused submit button (no text entered, error again), type and Enter (add); Enter (choose a stone), key m (pick up; arrows and drop raw); click Let the tide rise, click The past week. Raw: pointer drag, pause, stop, edit, done, remove.
- B2, frames 0091-0097: goto_url; click (Add service); type, Enter (add); Enter (keyboard pick up; arrows and drop raw); click Board, click Operator's log. Raw: empty submit, pointer drags (one ignored, one paced), hold, stop, arrived, edit, remove.
- B3, frames 0098-0102: goto_url; type, Enter (add; the dialog was opened and the empty submit made through raw cdp mouse events); click focus, click week. Raw: pointer drag, keyboard move, pause, stop, edit, done, remove.
- B4, frames 0103-0107: goto_url; type, Enter (add; the dialog was opened by raw cdp); click Start Design critique, click Last week. Raw: pointer drag, keyboard move, pause, stop, edit, done, remove.
- B5, frames 0108-0112: goto_url; type, Enter (add; the dialog was opened by raw cdp); click Begin focus on Design critique, click The week. Raw: pointer drag, keyboard move, pause, stop, done, edit, remove.

Per vision, the flows I name above as recorded have frames; every other flow I describe (second keyboard moves, hover during a drag, viewport and reduced motion) went through raw cdp or js and is not claimed as recorded.

## Time and tool friction

Time: about 35 minutes of wall-clock from the first browser action to the written files, report included (browser-use calls and screenshots, one 62-second wait for the timer on most visions).

Friction, each worked around and none scored as a missing feature:
- Trace budget: a recorded action costs about 70 KB, so the 25 actions per vision in the brief cannot fit in 8 MiB; I held the total to 7.9 MiB.
- One rapid CDP drag (12 moves, no delay) on B2's platform handle did nothing and gave no feedback; the same drag with 30 paced moves worked. I could not tell whether the tool or the app caused it and scored B2's feel on the paced result, with an optional note (B2-3).
- Pointer drags are mouse events only; touch drags and long-press were not tried. The drags and hover states are raw cdp, as the brief allows.
- My own script clicked a hidden duplicate 'Start focus' button in A4 (frame 0069, at 0,0) and later re-clicked the visible one; no effect on the app.
- State is lost on every reload, so each width was checked on a fresh seed and add, drag, timer and review flows were checked at 1280 only.
- Flows the tool could not perform: none of the ten visions was blocked. Not exercised per vision: touch drag and screen-reader output (all ten), the interaction.webm review (all ten), and the drag and keyboard move at 768 and 375 (all ten).
