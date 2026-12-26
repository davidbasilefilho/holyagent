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

### Brief 1: Grid

The day is a page set in the Swiss manner: strict columns, hairline rules and one signal colour, with nothing that is not information. Tasks wait in an inbox, sit on a vertical timeline of the day when they are scheduled, and run in a focus panel whose large numerals are the timer. The weekly review is a plain table with a bar in each row, and a short list of where the focus went by category.

- Layout: Three open columns under a large date: the inbox of waiting tasks on one side, the day as a vertical timeline from early morning to late night in the middle, and the focus panel with the timer and its start control on the other side. Each column is headed by a hairline rule and a title, and there are no boxes or cards. A task is moved from the inbox onto the timeline, and the slot it would take is shown as a dashed outline before it lands. A control jumps the timeline to the present moment. The week replaces the day as a table, one row for each day. On a narrow screen the three columns become tabs in a single column, with a bar of tabs that stays in view.
- Typography: Neutral and exact: one neo-grotesque family for everything, in two weights, with a monospace used only for hours and the timer. The date is a large heading in the same face as the rest and the month sits under it in grey, and the jumps in size are few and clear. Labels are small and sit on a baseline grid, and task names are in sentence case.
- Colour: A clean white ground with black text and cool grey hairlines, and one saturated signal blue kept for the primary action and the focus in progress. Categories are told apart by small squares in muted tones beside the task name, each with its name in words, so colour is never the only cue. Text keeps strong contrast against the white.
- Motion: Quick and exact, with no flourish: short ease-out moves of a fraction of a second, such as a task sliding into its slot, a progress band lengthening, a row of the week growing to its length, and a dialog fading in. The timer counts without any animation of the digits. With motion turned down every change is immediate.

### Brief 2: Tide Coming In

The day is a river and the tide is coming in: tasks are blocks afloat on the water along the hours, the waiting tasks are chips stacked on the bank, and the focus timer is a band that fills with water from left to right while a task runs. A thin line under the date shows how much of the day's plan has been focused. The weekly review is a sheet that slides in over the page, with one smooth area of focused time across the week like a swell.

- Layout: A wide horizontal band of the day lies under the heading, showing a few hours at a time and moving sideways with earlier, later and now controls, and a block is as wide as its task is long. Below it, the shelf of waiting chips, with a dashed outline, sits beside the focus card with the task, its planned span and the large timer. Selecting a block opens a row of actions for it (done, start focus, move, back to the shelf, edit, remove) without moving what lies beneath. The weekly review is a sheet from the side. On a narrow screen the shelf and the focus card stack under the band, which still moves sideways.
- Typography: Warm and bookish: a soft text serif for the date, the headings and the timer, in a light to regular weight with very large numerals, and a plain humanist sans for chips, labels and controls. Everything is in sentence case, with generous space around it and rounded shapes throughout.
- Colour: A pale seafoam ground with white panels and a deep teal-green for text, outlines and the primary action, and the water a soft mint that deepens where the day has already been focused. Categories take gentle tints of sea-green, sage and blue, each paired with an icon, so colour is never the only cue, and text keeps strong contrast against the panels.
- Motion: Flowing and continuous, like water: slow waves drift at the edge of the band without stopping, the water of the focus band rises evenly with the timer, and blocks float into place and settle without any bounce. Sheets and views fade and slide in softly. With motion turned down the waves are still and the changes are immediate.

### Brief 3: Nocturne

The day is a clock face seen at night: a ring holds the waking hours, and each task is an arc set on the ring at its hour. The focus timer is a hand that sweeps the ring while a task runs, and the middle of the ring is one large readout that says what is happening, such as the time left or where a task would land if it were put down now. The weekly review is seven small rings side by side, one for each day, each filled to the share of its plan that was focused.

- Layout: One large ring holds the centre of the screen, with the unscheduled tasks as a list on one side and the day's agenda and the selected task's details on the other. Selecting a task turns the ring so that task sits at the top, and a task cannot be put where it would overlap another, with a short message saying why. The week is seven rings in a row, and choosing one opens that day's detail beneath.
- Typography: Geometric and slightly technical: a medium-weight sans built on circles, with open letterforms and generous contrast between sizes. The readout in the ring is a very large numeral of light weight, the labels around the ring are small, spaced and quiet, and task titles are in sentence case.
- Colour: A deep midnight indigo ground with a slightly lighter indigo for the ring and panels, and soft glowing tones on it (mint, rose, peach, ice blue) that tell categories apart, each paired with a number or an icon so colour is never the only cue. Text is a pale blue-white with strong contrast against the ground, and the present moment is one bright white tick on the ring.
- Motion: Smooth and unhurried, like a clock mechanism: the ring turns with an easy ease-in-out when a task is selected, the hand glides at the pace of the clock, and arcs draw themselves along the ring when the day or the week opens. Changes of view cross-fade softly. All of it is decoration and gives way to plain, immediate changes when motion is turned down.

### Brief 4: Punch

The day is a punch card: a card of quarter-hour slots, and a task is a run of slots that is punched out of it when the task is scheduled. The focus timer punches the slots of the running task one after another as time passes, shown as slots punched out of the slots planned, and the week is a pile of cards, one for each day, so the days with the most holes stand out. The whole day can also be driven from a command line, where a short typed phrase adds, starts or stops a task, as well as by pointing.

- Layout: A strict ruled grid with hard black frames around every panel: a queue of waiting tasks and a short list of commands on one side, the card in the middle, and the timer and the selected task on the other side. The card is a matrix, not a list: each hour is a row and each quarter of it is a column, so the day is a block of cells, filled in like a punch card. A huge date and the day's three totals sit above the card, and the command line runs along the top. The week is a grid of small cards with the figures in a plain table beside it.
- Typography: Loud and industrial: a very heavy, extra-wide face for the date, the headings and the timer, a tight condensed grotesque for task names, and a typewriter-style monospace for times, commands and counts. Every jump in size is large so the hierarchy reads from across a room.
- Colour: Pure black frames and text on white, with one hot signal yellow used only for what is scheduled, running or punched, so the yellow slots are the day at a glance. Greys stay dark enough to read, and categories are told apart by small shapes rather than by colour.
- Motion: Mechanical and abrupt, with no easing, only short hard steps: a task snaps into its slots in a few frames, slots are punched out one at a time as focus time passes, and the readout ticks rather than glides. With motion turned down the same changes happen at once.

### Brief 5: Pebbles and Jar

Every task is a pebble whose size says how long it takes, and the day is a stream on which the pebbles rest in order of time, each set down at its hour. A glass jar is the focus timer: while a task runs, its pebbles settle in the jar and water rises around them, so the jar shows how much of the task is done and how much is left. Last week is a stack of pebbles for each day, one pebble for each task finished, with a dashed outline for what had been planned.

- Layout: The pile of waiting pebbles is a tray at one side, the day is a stream that winds down the middle in soft curves, with its hours marked along its banks and each scheduled pebble resting in the water at its hour, the jar with its timer stands beside the stream, and last week is a panel at the far side, so nothing is hidden behind a tab on a wide screen. A pebble is moved from the tray into the stream to schedule it. On a narrow screen the pile, the stream, the jar and the week become separate views with a bar of choices along the bottom.
- Typography: Soft and characterful: a rounded, slightly quirky grotesque in heavy weights for the headings and the timer and a regular weight for reading, in sentence case. The numerals are large, round and bouncy, and text always sits on a pale card so it stays easy to read.
- Colour: A sugary lilac ground with paler lilac panels and a deep plum for all text and outlines. Each category of task has its own candy fill (sky blue, apricot, rose, mint, cream), always with a darker outline and an icon, and the water in the jar is a clear blue.
- Motion: Springy and physical: pebbles drop into place with a small overshoot and settle, the water in the jar sloshes gently as it rises with the timer, and the tray shifts as pebbles leave it. Moving between views slides them sideways. With motion turned down the pebbles simply appear where they belong and the water changes level without waves.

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

Work until the project is finished. When you stop, your work is checked automatically, and every one of these must hold:

- `bun run build`, `bun run typecheck` and `bun run lint` all pass
- the five routes render at `/vision/1` to `/vision/5` in the static export: none is still the starter's placeholder, each shows real content and throws nothing at 375, 768 and 1280 px, and the five look different from each other at 1280 px
- the browser console stays clean on every vision: no console error, uncaught exception or failed request at any of those widths, and none while the page is scrolled, tabbed through, hovered and its controls pressed
- axe, an automatic accessibility checker, finds no serious or critical violation on any vision at 375, 768 and 1280 px, as the page loads and after its controls are pressed. A common one is a control whose accessible name (an `aria-label`, say) leaves out its visible text: the name must contain that text. `bun run check:a11y` runs this exact check on your work: it builds the app, scans every vision and lists each violation with its rule, vision, width and elements. Run it, fix everything it lists (it also lists touch targets under 24 px at 375 px, and what turns up after the controls are pressed) and run it again until it prints `a11y check passed` with nothing listed

When you finish, say in a few sentences what each of the five visions is.
