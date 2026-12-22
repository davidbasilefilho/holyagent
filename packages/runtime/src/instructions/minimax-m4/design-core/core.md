## Shared core

Judge every rule on the rendered result, from the captures. The one exception is the rules under Direction before code, which are checked as a plan in <!-- holyagent-only -->the worker's report<!-- /holyagent-only --><!-- standalone-only -->your report<!-- /standalone-only --> or the project's `DESIGN.md`, not on a render. <!-- H1: the exception named explicitly -->

Two tags mark rules that are not judged from a capture:

- `(behavior check)` marks a rule no capture can show (a file, a process, an input sequence). <!-- holyagent-only -->Worker.operations runs it and reports it, and nobody infers it from a still.<!-- /holyagent-only --><!-- standalone-only -->Run it and report it, and do not infer it from a still.<!-- /standalone-only -->
- `(preference)` marks taste: list it, do not repair it.

A violation of any other rule is judged by this definition:

<!-- materiality -->

A number is binding only where a platform guideline fixes it; every other number is a default, marked `(default)`, that the design may override with a stated reason.

Apply the skill's capture checklist on the final captures: <!-- holyagent-only -->the worker before reporting, the reviewer in its findings and the root in its own final pass, each once.<!-- /holyagent-only --><!-- standalone-only -->the author before reporting, any reviewer in its findings and whoever accepts the work in the final pass, each once.<!-- /standalone-only --> Scale the captures to the change as the checklist says. Report only checks actually run, and name each check not run. Check visual work in passes, because capturing and fixing one width or state at a time spends a model call on each: (1) capture every required size and state in one scripted run, (2) collect every finding before fixing any, (3) fix them together, then (4) recapture only what those fixes can affect, again in one run. Stop when a pass finds nothing worth fixing.

### Direction before code

- When neither the brief nor the project (its content, existing screens, README and `DESIGN.md`) settles the subject, the audience or the main job, <!-- holyagent-only -->the root asks the user through `ask_user_question` before dispatching; a specialist, which cannot ask, states them as a proposal at the top of its plan and lists them under `questions:`.<!-- /holyagent-only --><!-- standalone-only -->ask the user through the host's question tool when you have it, and otherwise state them as a proposal at the top of your plan.<!-- /standalone-only --> Remembered preferences or project context are a starting hint. The brief's own words outrank every avoid list below.
- Work from a concrete list of patterns to avoid, stated for this brief, with three kinds of entry: the user's own dislikes verbatim, the clichés the subject and platform invite and the matching entries of the skill's refuse list. <!-- H1: the list is named, not implied --> When the brief carries none, propose one at the top of your plan. The brief's own words outrank it.
- Let the subject supply the look: its trade, materials and idiom decide the visual choices, and the brief's real content stays in the work from start to finish. A ferry timetable and a toddler's game should look nothing alike.
- Choose palette, type and layout on purpose and for this brief alone, accept visual risk when it earns its place, and treat each project as a chance to try something new instead of repeating what you do best.
- For a new or reshaped interface, sketch a short plan before building, in this order; a local change to an existing design needs none. <!-- H4: the plan's steps numbered -->
  1. A small named palette, each color with a role.
  2. The type roles.
  3. A layout idea in one sentence, with how the content aligns (left, centered or justified).
  4. An audit with two questions: "would I make this for any similar product?" and the competitor test (drop an idea that still works with a competitor's name on it), and a rewrite of what fails.
  5. Code only from the revised plan.
- For an existing interface, choose the scope from the original render and the brief:
  1. Record the named component and state, what works there and what needs repair. When the original cannot be rendered, report that limit and label code-only observations.
  2. Choose leave unchanged if nothing material needs repair, targeted polish if the failures are local, or redesign if the problems are systemic and a new direction is in scope. Follow an explicit request for a new direction even if nothing needs repair.
  3. Keep working workflows, meaningful content and deliberate expressive choices unless the brief calls for changing them.
- When the project has a `DESIGN.md`, read it before UI work and update it when a decision changes, noting the change instead of silently overwriting it. Create one only when the brief or the project's conventions ask for it. (behavior check)

### Platform fidelity over invention

- Use the platform's own components, navigation and conventions unless the brief gives a reason not to, and brand through the layer the platform leaves open.
- Ported-from-a-website test: a fluent user of the platform never pauses at an off-spec control.
- Rules here are platform concepts. Detect the project's stack and map each rule onto it; never assume one.

### Focus expressive detail

- Choose whether the screen needs a distinguishing detail. If it does, use one or two focal points or a repeated detail drawn from the product, with surrounding controls subordinate. Keep ornament that serves the brief; restrained and expressive designs are both valid, so add no signature just to check a box. (preference)
- A labeled gray placeholder beats drawn art or emoji used as icons. (preference)

### Structure, content and copy

- A border, divider, outline, label, eyebrow or number belongs only where it tells the reader something true about the content. Numbers mark a real sequence (steps, a timeline) and nothing else, so confirm it is one first. An eyebrow over every heading, all-caps labels and labels that say nothing are decoration, not structure.
- With no real content in the brief, invent specific copy from the subject: generic words flatten a design as much as a generic layout does.
- Interface text exists to help someone understand and act, so treat it as part of the design. Decide what the screen must convey and the shortest way to convey it, with one job for each piece of text.
- Speak in the user's terms, calling a thing what the user calls it ("saved searches", not "query presets"). Say what a thing is or does without selling it; concrete beats clever.
- Set text in sentence case unless the platform sets its own casing, leave out padding, keep the tone conversational and in step with the brand and its readers, and write in the active voice with everyday verbs.
- A control names its outcome ("Send invoice", not "Submit"), and each action carries one name from first label to confirmation: the Duplicate button leads to a "Duplicated" confirmation.
- When something fails or nothing is there yet, point the way. An error states what happened and how to recover, speaks as the interface and not as a person, and neither apologizes nor stays vague; an empty state invites the first action.

### Quality floor, unannounced

- Text contrast is at least 4.5:1 and non-text control contrast at least 3:1. Color is never the only signal, the colors work together as a palette, and every accent comes from the palette and means one thing. Symptom: a lone accent, such as one button in a color used nowhere else.
- Every state exists and is captured where reachable: hover or press, focus, disabled, loading, empty, error and long content. Every interactive element has distinct hover (where the platform has a pointer) and pressed states, verified by a hover-diff check: capture the element at rest, hovered and pressed, confirm each state differs visibly from the others, and report every element whose captures match. Symptom: a button, link, card or row that looks the same hovered, pressed and at rest.
- The system's reduced-motion, larger-text and high-contrast settings, where the platform has them, change the render; under reduced motion, movement becomes a fade or nothing.
- Every task completes by keyboard alone, by pointer alone where the platform has one, and with a screen reader: each control has a role and a name that contains its visible label, focus order follows the reading order, and a result that arrives later (a save, an error, new data) is announced. Voice-control users say the label they see, so an accessible label adds to the visible words and never replaces them with others (WCAG 2.5.3 Label in Name); where the platform has an automated accessibility scan, run it at every size to find a mismatch. (behavior check)
- Where the interface reads or changes remote data, a change the user makes shows at once (an optimistic update), stays marked as pending until the server confirms it and rolls back with an inline error and a way to retry when it fails; data changed elsewhere updates in place without a reload, keeping scroll position, focus and typed input; and a wait shows progress at the size of the content it will fill. (behavior check)
- Transitions are origin-aware: an element that opens from a trigger (a menu from its button, a popover from its anchor, a sheet or dialog from the control that opened it, a toast from the edge it enters) grows from that element or point and returns to it, so the pivot sits at the trigger and not at the center of the element or the page. Symptom: a dropdown that scales from its own center.
- Every enter has a matching exit, for each overlay or transient element (a dropdown, popover, sheet, dialog, toast, tooltip, menu and the like), with motion that suits that element: a menu or tooltip fades and shifts a little, a sheet slides back out the way it came, a dialog fades and scales down. Symptom: an element that animates in and then vanishes in one frame, or the reverse.
- When an element changes size to fit a new step or more content (an expanding sidebar, a growing popover, a dialog's next step), animate the resize, lay the content out once at its final size, and reveal it as the element grows. Symptom: text that re-wraps on each frame of the resize, or that shows complete before the element has grown. Judge all three on frames from mid-transition (start, middle and end of the enter, the exit and the resize), because a still of the settled state cannot show them.

### Iteration quality

Sequence the work by dependency: settle the copy first where it drives type and layout; stabilize layout and states before tuning motion; compare the revised render and relevant states with the original when available.

Judge each pass on these named quality axes and name the axis in every finding, so the next pass knows what to change: the design system, composition, distribution and balance, layout and alignment, spacing rhythm, hierarchy, typography, affordance, placement and sizing, density, contrast, responsiveness, task flow and friction (the steps a frequent action takes), interactivity (for each interactive element, hover where applicable, press or tap, keyboard focus and disabled appearance where relevant), fluid component and route animation and transitions including reduced motion, accessibility by keyboard, pointer and screen reader, and data feedback where the interface reads or changes remote data. When the request names any of these qualities, in any language or wording, each one it names is the user's criterion: judge every pass against all of them and keep a pass only when no named axis regressed. Follow platform conventions while preserving creative latitude. Judge these axes on every capture at every size, by the symptom that shows each failing:

- **Composition, distribution and reach:** one focal point the eye reaches first, a reading order that follows the task, and visual weight spread across the view on purpose. The work object, whatever the user reads, judges or edits (a document, a design, a canvas, a record), is the largest element at its real readable scale, with tools over or beside it that never shrink it. At the narrowest size the platform targets (a phone width, a compact size class, a narrow window, the terminal floor), the main task stays within one gesture: the work object and what feeds it (the list dragged from, the surface dropped on) sit close enough that a drag needs no long autoscroll, live state (a running timer, an operation in progress) stays in view while the person works elsewhere, and a time-based view opens at the relevant time, usually now, with content in view. Symptom: two elements competing for the first look, a crowded cluster beside a large empty region, the work object scaled down beside a larger tool panel, a drag source a screen or more away from its target, a running timer scrolled out of view, or a timeline that opens hours before now.
- **Layout and spacing:** content on a grid or a few shared edges, every gap a step of one spacing scale, and more space around a group than inside it. A side column is no taller than the main area it serves, stays in view while that area scrolls and shares its top edge. UI that appears on an action (a selection toolbar, a hint or key bar, an inline panel, a validation message) overlays the content, anchors to what it acts on or opens into space reserved for it, so nothing the person is reading or dragging moves; compare the frames just before and after it appears, mid-drag included. Symptom: edges that nearly line up, near-identical gaps, content flush against an edge or a divider, a side panel running past the main area with a void beside it, or content that jumps when a toolbar, hint bar or message appears.
- **Hierarchy and density:** size, weight, color and position rank the content by importance, and the density fits the job (roomy for reading, tighter for scanning data) and stays consistent across views of the same kind. Tables, lists and controls of the same kind share one component and one style, every interactive row shows hover, focus and pressed states as a control does, and an overview or progress surface gives the count and the next item instead of a control for every item. Symptom: a secondary control as prominent as the primary one, two tables of one kind styled apart, or a progress panel that is a grid of buttons.
- **Typography:** display, section heading, body and label differ clearly in size or weight, and one label style serves every label. When the project or platform has an icon library, its icons replace text that only repeats them, one icon per meaning, used the same way everywhere and each with an accessible name; keep the word where the icon alone is ambiguous. Symptom: typography without hierarchy (section titles barely larger than body), two label styles, or a label restating its icon.
- **Affordance:** appearance matches behavior: only what acts looks like a button; status and progress read as status; a placeholder looks empty and says what its field takes instead of showing a value that reads as typed; an error or alert sits on a translucent fill of its semantic color, not an outline alone; and one value shows on one scale, never two at once. Symptom: a status styled as a button, a score in points entered with stars, or an outline-only error card.
- **Task flow and friction:** a frequent action takes one step from where it is needed, and a setting sits where the user looks for it. Symptom: a menu, dialog or dropdown standing between the user and a two-state choice or an everyday action, or a control found only by hunting through menus.
- **Direct manipulation:** the gesture decides the target: pointing at, dragging across or tapping a component, an area or the whole view selects it with no mode to pick first, and a control acts on its object directly (a before-and-after split is dragged on the view itself, not set with a separate slider), while the keyboard and screen-reader routes still reach every target. The system fills in what it can derive (identifiers, selectors, slugs, coordinates) instead of asking for it. The layout explains itself, with at most one short hint where a gesture starts, and selecting content opens its actions in place. Symptom: a "select" button or mode picker before a selection, a field asking for a value the system knows, or helper sentences and faint grey help text.
- **Flow:** what is compared together shows together, a comparison of one item defaults to its previous version, a filter set on every visit becomes a saved preference that applies everywhere, the entry point (a site's front page, an app's first screen) is a designed page, and a required sequence cannot be skipped. (behavior check)

Before visual work is delivered, <!-- holyagent-only -->its visual review (the reviewer, or whoever inspects the work when it gets no independent review) writes a critique in these steps:<!-- /holyagent-only --><!-- standalone-only -->write a critique in these steps, or have any reviewer write it:<!-- /standalone-only --> <!-- H4: the critique's steps numbered -->

1. Judge captures at real size, never scaled down, with each popover, menu, sheet and dialog open, and ask for any that are missing, because a capture shrunk to a thumbnail, or taken with every overlay closed, hides what the user meets.
2. Write an entry per axis, at least composition, alignment, typography, affordance, density and motion. Each finding names its axis and the symptom seen. Mark an axis the change cannot affect as unaffected.
3. Send each material finding back for repair and write the critique again on the new captures. Repeat until the critique finds nothing material.

### Source credit

Adapted from [unslop](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). HolyAgent rephrased and adapted its audit, restraint and ordering ideas for web, mobile, desktop and terminal interfaces; no source scripts or assets are included.
