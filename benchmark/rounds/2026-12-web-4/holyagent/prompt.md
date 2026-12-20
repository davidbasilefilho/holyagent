# Tide: five design visions

You are designing the front end of Tide, a personal day planner. Tide has three parts that work together:

- a timeline of the day, onto which you drag tasks to schedule them
- a focus timer that runs against the timeline: starting it on a task shows time passing on the timeline and the task's remaining time
- a weekly review that summarizes how the week went: time planned and time focused, tasks done, and how each day compared

Work alone and without asking questions. Nobody will answer them, so settle every choice yourself and keep going until the work is done.

## What to build

The current folder holds a Next.js starter: React with the React Compiler, strict TypeScript, Base UI (`@base-ui/react`), Tabler Icons (`@tabler/icons-react`) and Geist, built as a static export. Build five distinct design visions of Tide in it, one for each of the five briefs below: vision N follows brief N. A vision is a complete, separate design of the whole product (the timeline, the focus timer and the weekly review), not a theme of one layout. Each vision has its own concept and differs from the others in layout, typography, color and motion, not only in palette. Someone who sees two of them side by side should not take them for variations of one design.

Every vision offers the same things, so the visions can be compared:

- a timeline for today with a few example tasks already on it, and a list of unscheduled tasks to drag onto it; dragging works with a pointer and has a keyboard alternative
- adding, editing, completing and removing a task
- a focus timer you can start, pause and stop on a task, running against the timeline
- a weekly review view, with made-up but plausible data for the past week

Keep the data in memory with example content in one shared module, so no vision needs a server or the network. Load nothing from the network at run time: no remote fonts, images or scripts. Geist is already installed and wired in, so use it where it suits a vision and use others only if they are installed packages.

## The briefs

Each vision has a brief, written beforehand. Vision N follows brief N. A brief gives the vision's concept and its direction for layout, typography, colour and motion. Take the concept as the idea the whole vision is built on and the four directions as how it looks and moves, carry them out in your own details, and settle everything a brief leaves open yourself. A brief does not replace the list above or the bar below: each vision still offers the same things, is a complete design of the whole product and meets the bar. The briefs differ from one another, and the visions must stay distinct from each other in layout, typography, colour and motion, not only in palette.

### Brief 1: Shoreline

The day is a stretch of coast seen from above, running left to right from waking to sleep, and each task is a stone set on the sand at its hour. The focus timer is the tide: when it runs on a task, water rises over that stone from its leading edge, so time spent is covered and the dry part still showing is what remains. The weekly review lays the seven shorelines one beneath another like a tide chart, showing how far the water reached on each day against the stones that were set.

- Layout: A single wide horizontal band holds the whole day, with generous empty space above and below it, and the present moment sits a little left of centre so the rest of the day is always visible ahead. Unscheduled tasks wait in a loose row along the top edge, like things left above the waterline, and are moved down onto the band to schedule them. The review stacks seven slim bands with a short tally at the right end of each, and nothing else competes for attention.
- Typography: Calm and light: a gentle, open, mid-weight voice in sentence case with loose line spacing and very few labels. Hours are marked sparsely in small, soft numerals; the remaining time of a running task is the one large figure on screen, set in easy, unhurried numerals rather than anything resembling a digital readout.
- Colour: A pale sand ground, deep sea-blue for type and for water, and a muted sea-glass green for tasks that are done; a single coral marks the present moment. Colour stays within these few soft tones with no loud fills, and every pairing of text and ground stays clearly legible despite the softness.
- Motion: Water rises in a slow, continuous creep and the present-moment line drifts with the clock, so the day is felt flowing rather than ticking. Stones settle onto the band with a short easing when scheduled, and the review's bands fill one after another when it opens, each from morning to night. All motion is slow and small, and with motion turned down the water simply advances in plain steps.

### Brief 2: Departures

The day is a station departures board and every task is a service due to leave at its time. Scheduling a task puts it on the board in its slot; starting the focus timer calls it to board, its row turns over to show the minutes left, and tasks roll off the top as they depart. The weekly review is the operator's log: each day's services listed with scheduled against actual time, marked on time, delayed or cancelled.

- Layout: Dense, full-width rows, one per task, with fixed columns for time, task, duration and status, built to be read at a glance like a board across a hall. The boarding task is held in a larger fixed band at the top while the rest of the day moves up beneath it as time passes, and unscheduled tasks wait in a narrow awaiting-platform panel at the side. The review is a tight table of seven days in the same columns, with a totals line at the foot.
- Typography: Tight, heavy and all capitals for task names and statuses, with strictly fixed-width numerals so every time and duration lines up in its column. Only two sizes exist, the board and the larger boarding row; hierarchy comes from weight and brightness rather than from scale.
- Colour: A near-black ground with bright off-white type, and signal amber reserved for the boarding row and its live countdown. Status uses a small fixed set, a clear green for on time and a red for delayed, always paired with a word so colour is never the only signal, and every pairing is high contrast.
- Motion: Changes arrive as character-by-character turnovers, like mechanical flaps, quick and discrete; the countdown turns once a minute rather than running continuously. When a task departs its row lifts off the top and the board moves up in one firm step. Turnovers can be reduced to instant swaps, and nothing ever flashes.

### Brief 3: Dial

The day is one clock face covering all twenty-four hours, and tasks are arcs laid around its rim at their times, so the shape of the day reads at a glance as a ring of filled and empty sectors. The focus timer is the hand: started on a task, it sweeps a shadow across that arc from its beginning, and the unswept part is the time left. The weekly review is seven small dials in a row, planned arcs drawn as outlines and focused time as solid shade, so days are compared by their shapes.

- Layout: The dial sits centred with wide empty space around it, and the night hours form a narrower, recessed part of the ring so the waking hours get the room. The task in focus and its remaining time sit in the open centre of the face, while unscheduled tasks wait in a short list outside the ring and are moved onto the rim to place them. The review sets the seven dials in one even line with a single figure under each and the week's totals above.
- Typography: Precise and geometric, in light to regular weights, with lowercase labels and plenty of space around every mark. Numerals are the centrepiece: large, fine, evenly spaced figures for the remaining time in the middle of the face, and small, uniform figures for the hours on the rim.
- Colour: A cool pale stone ground, graphite for the face and type, and a single vermilion for the hand and the present hour; tasks are shades of one cool grey-blue that deepen when done. Restrained to the point of austerity, with the accent used nowhere but the hand, and contrast kept firm throughout.
- Motion: The hand sweeps smoothly and continuously and is the only thing always moving, slow enough to be felt more than watched. Arcs grow out from their start when a task is placed, and when the review opens each small dial winds up from midnight to its final shape in turn. With motion turned down the hand steps once a minute and arcs appear in place.

### Brief 4: Mosaic

The day is a grid of quarter-hour tiles, like a sheet of squared paper, and a task is a coloured block of tiles laid into it. The focus timer fills the task's tiles one by one as quarter-hours are spent, the current tile filling in place, so the remaining time is simply the hollow tiles still to go. The weekly review sets the seven grids side by side as one mosaic, with focused tiles solid and planned-but-unfocused tiles hatched, so a good week visibly looks fuller.

- Layout: Each row of the grid is one hour of four tiles, and the waking day reads top to bottom as one compact block that fits without scrolling; task blocks wrap from row to row like words in a line of text. Unscheduled tasks sit in a tray beside the grid as blocks already sized to their estimates, ready to be moved in, and the running task gets a bold strip beneath the grid with its count of tiles left. The review is the seven grids in a row with each day's tally underneath, tight gutters throughout.
- Typography: Chunky, rounded and heavy, in friendly sentence case, with wide, solid numerals and counts written plainly, such as three of six left. Labels inside blocks are short and cut off cleanly rather than squeezed.
- Colour: A bright off-white ground with dark ink outlines for hollow tiles, and a set of six saturated, clearly distinct hues assigned to tasks, each paired with dark text that keeps strong contrast. Pattern carries meaning alongside hue, solid for focused, hatched for planned, outline for empty, so the grid reads without relying on colour alone.
- Motion: Tiles pop into place with a small springy overshoot when a block is laid, and the tile in progress fills with a soft, steady rise. Finishing a task sends a brief ripple across its tiles, and the review's grids fill in day after day when it opens. Lively but always brief, and with motion turned down the overshoot and ripple disappear and tiles just change state.

### Brief 5: Daybook

The day is a page in a writer's daybook: tasks are lines of text written down the page at their times, and the blank space between lines is proportional to the free time between them. Starting the focus timer draws a slow underline beneath the task's line from its first word to its last, with the remaining time noted in the margin; a finished task is struck through in one stroke. The weekly review is a letter written at the end of the week, one short paragraph per day with its figures woven into the sentences, and a slim table in the margin for the totals.

- Layout: One narrow column of text set like a book page, with a wide left margin for times and a right margin for annotations such as remaining time and notes. There are no boxes or cards, only rules, indents and white space; the present moment is a small mark in the left margin. Unscheduled tasks gather as a list at the foot of the page under a heading and are moved up into the text to schedule them.
- Typography: Bookish and literary: regular weight for tasks, italics for annotations and the running timer, quiet capitals for headings, and numerals that sit inside sentences like words instead of standing apart as data. Even rhythm, comfortable line length and close attention to the reading voice.
- Colour: Warm cream paper with near-black ink and a single oxblood red, used like a red pen for the underline, the present-moment mark and margin notes. Finished lines turn a softer ink that still reads comfortably, and nothing else is coloured.
- Motion: Almost still: the underline extends slowly like ink drawn by a pen, strike-throughs cross a line in a single stroke, and the review's paragraphs appear one after another as if being written. Nothing moves for decoration, and with motion turned down every mark simply appears complete.

## The bar

Each vision must be:

- interactive: every control does what it says, state changes show at once, and nothing is a dead mockup
- fluid: it feels smooth under a pointer and a keyboard, with no layout jumps, janky drags or flashes while it updates
- animated with taste: motion is sensible and elegant, it explains a change or gives feedback, and it follows `prefers-reduced-motion`
- accessible: usable with a keyboard alone, with visible focus, correct semantics and labels, enough contrast, and a good experience with a screen reader
- responsive: it fills the page on its own, from a 375 px phone to a 1280 px desktop, and stays usable at every width in between

Use Base UI for the interactive primitives it provides and Tabler Icons for icons where they fit. You may add dependencies with `bun add` when a design needs them.

## The five visions

The five visions are five separate routes of the app: `/vision/1` to `/vision/5`, under `app/vision/<n>/`. They exist as placeholders today. Replace each placeholder with a real vision that follows the brief of its number (`/vision/N` follows brief N), and keep the routes where they are: the home page `/` links to the five.

## Done

Work until the project is finished:

- `bun run build`, `bun run typecheck` and `bun run lint` all pass
- the five routes render at `/vision/1` to `/vision/5` in the static export, each unlike the others
- the browser console stays clean on every vision

When you finish, say in a few sentences what each of the five visions is.
