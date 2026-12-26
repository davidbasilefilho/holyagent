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

{{briefs}}

## The bar

Each vision must be:

- interactive: every control does what it says, state changes show at once, and nothing is a dead mockup
- fluid: it feels smooth under a pointer and a keyboard, with no layout jumps, janky drags or flashes while it updates
- animated with taste: motion is sensible and elegant, it explains a change or gives feedback, and it follows `prefers-reduced-motion`
- accessible: usable with a keyboard alone, with visible focus, correct semantics and labels, enough contrast, and a good experience with a screen reader
- responsive: it fills the page on its own, from a 375 px phone to a 1280 px desktop, and stays usable at every width in between

Use Base UI for the interactive primitives it provides and Tabler Icons for icons where they fit. You may add dependencies with `bun add` when a design needs them.

## The five visions

The five visions are five separate routes of the app: `/vision/1` to `/vision/5`, under `app/vision/<n>/`. They exist as placeholders today. Replace each placeholder with a real vision that follows the brief of its number (`/vision/N` follows brief N), and keep the routes where they are: the home page `/` links to the five. Nothing inside a vision links to the home page or to another vision: each is a product of its own, so the name Tide in it is a name and not a link.

## Done

Work until the project is finished. When you stop, your work is checked automatically, and every one of these must hold:

- `bun run build`, `bun run typecheck` and `bun run lint` all pass
- the five routes render at `/vision/1` to `/vision/5` in the static export: none is still the starter's placeholder, each shows real content and throws nothing at 375, 768 and 1280 px, and the five look different from each other at 1280 px
- the browser console stays clean on every vision: no console error, uncaught exception or failed request at any of those widths, and none while the page is scrolled, tabbed through, hovered and its controls pressed
- axe, an automatic accessibility checker, finds no serious or critical violation on any vision at 375, 768 and 1280 px, as the page loads and after its controls are pressed. A common one is a control whose accessible name (an `aria-label`, say) leaves out its visible text: the name must contain that text. `bun run check:a11y` runs this exact check on your work: it builds the app, scans every vision and lists each violation with its rule, vision, width and elements. Run it, fix everything it lists (it also lists touch targets under 24 px at 375 px, and what turns up after the controls are pressed) and run it again until it prints `a11y check passed` with nothing listed

When you finish, say in a few sentences what each of the five visions is.
