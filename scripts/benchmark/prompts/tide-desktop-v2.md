# Tide: five desktop design visions

You are designing the desktop app of Tide, a personal day planner. Tide has three parts that work together:

- a timeline of the day, onto which you drag tasks to schedule them
- a focus timer that runs against the timeline: starting it on a task shows time passing on the timeline and the task's remaining time
- a weekly review that summarizes how the week went: time planned and time focused, tasks done, and how each day compared

Work alone and without asking questions. Nobody will answer them, so settle every choice yourself and keep going until the work is done.

## What to build

The current folder holds an Electron app starter: React with the React Compiler, Base UI (`@base-ui/react`) and Tabler Icons (`@tabler/icons-react`) in the renderer, strict TypeScript, Oxlint and Oxfmt. The renderer is built with Vite, the main process and the preload script with Bun, and `bun run build` writes all three to `dist/`. `bun run start --vision=<n>` opens vision `<n>` in a window; the session you work in may have no display, so rely on `bun run build`, `bun run typecheck` and `bun run lint`. Build five distinct design visions of Tide in it, one for each of the five briefs below: vision N follows brief N. A vision is a complete, separate design of the whole product (the timeline, the focus timer and the weekly review), not a theme of one layout. Each vision has its own concept and differs from the others in layout, typography, color and motion, not only in palette. Someone who sees two of them side by side should not take them for variations of one design.

It is a desktop app, so design it as one and not as a web page in a window: the window resizes, the pointer and the keyboard are both first-class, the native menu bar carries the app-wide commands and shows their shortcuts, the app follows the system's light or dark setting (`prefers-color-scheme`, with `color-scheme` set) and its high-contrast mode (`forced-colors`), and the window keeps the system's own frame and title bar. Do not draw your own window chrome or caption buttons.

Every vision offers the same things, so the visions can be compared:

- a timeline for today with a few example tasks already on it, and a list of unscheduled tasks to drag onto it; dragging works with a pointer and has a keyboard alternative
- adding, editing, completing and removing a task
- a focus timer you can start, pause and stop on a task, running against the timeline
- a weekly review view, with made-up but plausible data for the past week
- a way to see the keyboard shortcuts, and the shortcuts of an action shown where it is

Keep the data in memory with example content in one shared module, so no vision needs a server or the network. Load nothing from the network at run time: no remote fonts, images or scripts (the starter's content security policy blocks them). Use the system fonts or fonts from installed packages.

## The shared keys and markers

Every vision answers these keys and carries these markers, so the visions can be compared and played the same way. A vision may add keys of its own and may show these in its own way, but it keeps them. Handle the keys with a listener on the window, except while the focus is in a text field, so they work whichever control has the focus; a focused button's own Enter or Space gives way to them:

- `ArrowUp` and `ArrowDown` move the selection in the unscheduled tasks; `Tab` and `Shift+Tab` move between regions
- `Enter` on an unscheduled task picks it up; `ArrowLeft` and `ArrowRight` (and `ArrowUp` and `ArrowDown`) then move it along the timeline with a preview of where it lands; `Enter` drops it there and `Escape` puts it back
- `Space` starts the focus timer on the selected task, or pauses it; `s` stops it
- `a` adds a task, `e` edits the selected one, `x` completes it and `d` removes it
- `w` opens the weekly review and, pressed again, goes back to today
- `?` shows the keyboard shortcuts and `Escape` closes them, as it closes any dialog
- the element of each unscheduled task has the attribute `data-tide="task"` and the timeline's drop area has `data-tide="timeline"`, so a pointer drag from the first to the second can be played

When a vision opens, the list of unscheduled tasks has the focus with its first task selected. After a task is dropped on the timeline, it stays selected. The menu commands in `src/main/menu.ts` reach the renderer through the typed bridge: a vision answers each (`new-task`, `toggle-timer`, `stop-timer`, `toggle-review`, `show-shortcuts`) with the same action as its key.

## The briefs

Each vision has a brief, written beforehand. Vision N follows brief N. A brief gives the vision's concept and its direction for layout, typography, colour and motion. Take the concept as the idea the whole vision is built on and the four directions as how it looks and moves, carry them out in your own details, and settle everything a brief leaves open yourself. Read each brief for a desktop window that keeps the system's own frame, menu bar and theme: the brief's direction applies inside the window. A brief does not replace the list above or the bar below: each vision still offers the same things, is a complete design of the whole product and meets the bar. The briefs differ from one another, and the visions must stay distinct from each other in layout, typography, colour and motion, not only in palette.

{{briefs}}

## The bar

Each vision must be:

- interactive: every control does what it says, with hover, pressed, focus and disabled states, state changes show at once, and nothing is a dead mockup
- fluid: it feels smooth under a pointer and a keyboard, with no layout jumps, janky drags or flashes while it updates or while the window is resized
- animated with taste: motion is sensible and elegant, it explains a change or gives feedback, and it follows `prefers-reduced-motion`
- accessible: usable with the keyboard alone and with a screen reader, a visible focus, controls with names and roles, results announced, text contrast of at least 4.5:1 and 3:1 for controls and focus, no state told by color alone, and a list of the shortcuts
- responsive: it fills the window on its own, from 800 by 600 to 1680 by 1050 pixels of content, stays usable at every size in between, and reflows as the window is resized; the window's minimum size is no larger than 800 by 600

## The app

The starter's structure is part of the brief:

- `src/main/` is the main process (`index.ts`, `window.ts`, `menu.ts`, `security.ts`), `src/preload/index.ts` the preload script and `src/shared/contract.ts` the typed contract between them and the renderer, which reaches the main process only through `window.tide`
- the window is created with context isolation, a sandboxed renderer, no Node.js integration and a preload script; the page has a strict content security policy. Keep all of it. When a vision needs something from the main process, add a channel to `src/shared/contract.ts`, handle it in the main process and expose it in the preload script, and loosen nothing
- the five visions are five modules, `src/renderer/vision/1/index.tsx` to `src/renderer/vision/5/index.tsx`, each with a default export that is the vision's root component. They exist as placeholders today. Replace each placeholder with a real vision that follows the brief of its number (`src/renderer/vision/N/index.tsx` follows brief N), and keep each module where it is and its default export: `src/renderer/main.tsx` runs the one the window was opened for, and the benchmark opens each one from there. A vision may put its own parts in its own folder
- the package's `main` is `dist/main/index.cjs`; keep it, and keep `bun run build` writing everything the app needs to `dist/`

You may add dependencies with `bun add` when a design needs them.

## Done

Work until the project is finished:

- `bun run build`, `bun run typecheck` and `bun run lint` all pass
- each of the five visions opens at 800x600, 1280x800 and 1680x1050, each unlike the others
- no vision logs an error to the console, throws, fails to load a file, or crashes the renderer or the main process at any size or while it is used

When you finish, say in a few sentences what each of the five visions is.
