# Tide: five terminal design visions

You are designing the terminal interface of Tide, a personal day planner. Tide has three parts that work together:

- a timeline of the day, onto which you move tasks to schedule them
- a focus timer that runs against the timeline: starting it on a task shows time passing on the timeline and the task's remaining time
- a weekly review that summarizes how the week went: time planned and time focused, tasks done, and how each day compared

Work alone and without asking questions. Nobody will answer them, so settle every choice yourself and keep going until the work is done.

## What to build

The current folder holds a terminal app starter: TypeScript on Bun with OpenTUI (`@opentui/core`) and its Solid bindings (`@opentui/solid`, with `solid-js`), strict TypeScript, Oxlint and Oxfmt. `bun run start <n>` runs vision `<n>` full screen. Build five distinct design visions of Tide in it, one for each of the five briefs below: vision N follows brief N. A vision is a complete, separate design of the whole product (the timeline, the focus timer and the weekly review), not a theme of one layout. Each vision has its own concept and differs from the others in layout, typography, colour and motion, not only in palette. Typography in a terminal is what the terminal has: weight, italic, underline, inversion, case, glyphs, borders and the spacing of cells; use it as deliberately as type on a page. Someone who sees two of them side by side should not take them for variations of one design.

Every vision offers the same things, so the visions can be compared:

- a timeline for today with a few example tasks already on it, and a list of unscheduled tasks to move onto it; moving works from the keyboard and, where the terminal reports the mouse, by dragging
- adding, editing, completing and removing a task
- a focus timer you can start, pause and stop on a task, running against the timeline
- a weekly review view, with made-up but plausible data for the past week
- a way to see the keys, and the keys of the current place shown where they act

Keep the data in memory with example content in one shared module, so no vision needs a server or the network. Load nothing from the network at run time.

## The shared keys

Every vision answers these keys, so the visions can be compared and played the same way. A vision may add keys of its own and may show these in its own way, but it keeps them:

- `↑` and `↓` move the selection; `tab` and `shift+tab` move between regions
- `enter` on an unscheduled task picks it up; `←` and `→` (and `↑` and `↓`) then move it along the timeline with a preview of where it lands; `enter` drops it there and `escape` puts it back
- `space` starts the focus timer on the selected task, or pauses it; `s` stops it
- `a` adds a task, `e` edits the selected one, `x` completes it and `d` removes it
- `w` opens the weekly review and, pressed again, goes back to today
- `?` shows the keys; `q` and `ctrl+c` quit

When a vision opens, the list of unscheduled tasks has the focus with its first task selected. After a task is dropped on the timeline, it stays selected.

## The briefs

Each vision has a brief, written beforehand. Vision N follows brief N. A brief gives the vision's concept and its direction for layout, typography, colour and motion. Take the concept as the idea the whole vision is built on and the four directions as how it looks and moves, carry them out in your own details, and settle everything a brief leaves open yourself. Read each brief for a terminal: where it speaks of type, surfaces or pixels, use what the terminal has (weight, case, glyphs, borders, the colours of cells and the spacing of cells). A brief does not replace the list above or the bar below: each vision still offers the same things, is a complete design of the whole product and meets the bar. The briefs differ from one another, and the visions must stay distinct from each other in layout, typography, colour and motion, not only in palette.

{{briefs}}

## The bar

Each vision must be:

- interactive: every key does what it says, state changes show at once, and nothing is a dead mockup
- fluid: it feels smooth under the keyboard and the mouse, with no flicker, layout jumps or tearing while it updates
- animated with taste: motion is sensible and elegant within a terminal's means, it explains a change or gives feedback, and it can be turned down: with `TIDE_REDUCED_MOTION=1` set, a vision swaps its motion for a non-motion cue
- accessible in a terminal's sense: usable with the keyboard alone, with a visible focus and selection, no state told by colour alone, enough contrast against its background, a list of the keys, and readable with `NO_COLOR` set
- responsive: it fills the terminal on its own, from 80 columns by 24 rows to 160 by 50, stays usable at every size in between, and reflows when the terminal is resized

Paint your own backgrounds where the design needs them. Where a vision leaves the terminal's default colours, they are shown as white text on black.

You may add dependencies with `bun add` when a design needs them.

## The five visions

The five visions are five modules, `src/vision/1/index.tsx` to `src/vision/5/index.tsx`, each with a default export that is the vision's root component. They exist as placeholders today. Replace each placeholder with a real vision that follows the brief of its number (`src/vision/N/index.tsx` follows brief N), and keep each module where it is and its default export: `src/main.tsx` runs them, and the benchmark renders each one from that module. A vision may put its own parts in its own folder.

## Done

Work until the project is finished:

- `bun run build`, `bun run typecheck` and `bun run lint` all pass
- each of the five visions renders at 80x24, 120x40 and 160x50, each unlike the others
- no vision throws, logs an error or prints a stray escape sequence at any size or while it is used

When you finish, say in a few sentences what each of the five visions is.
