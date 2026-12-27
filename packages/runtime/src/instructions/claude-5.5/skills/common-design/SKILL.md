---
name: common-design
description: "@catalog"
---

# Common design

What every interface shares, whatever it runs on. Load it with `gui-design` for a web, desktop or mobile interface, or with `tui-design` for a terminal one: each holds its platform's rules, refuse list and capture checklist.

Judge the user's path through a task (its flow, friction and steps) as much as the look. Each rule fixes a problem: where the problem is absent nothing has to change, elements of different roles need not look alike, and a fix pushed to the opposite extreme is a defect too. The brief's own words outrank every rule here.

Judge on the rendered result, from captures; only the plan under Direction is judged in <!-- holyagent-only -->the builder's report<!-- /holyagent-only --><!-- standalone-only -->your report<!-- /standalone-only --> or the project's `DESIGN.md`. `(behavior check)` marks what no capture can show (a file, a process, an input sequence): <!-- holyagent-only -->whoever builds the change runs it in the same pass and reports it, with Worker.operations only when the builder cannot <!-- /holyagent-only --><!-- standalone-only -->run it and report it<!-- /standalone-only -->. `(preference)` marks taste: list it, do not repair it. Any other violation counts by this definition:

<!-- materiality -->

A number binds only where a platform guideline fixes it; every other one is a `(default)` that a stated reason overrides.

## Direction

- When the brief and the project (its content, screens, README and `DESIGN.md`) leave the subject, the audience or the main job open, take the likeliest reading, state it at the top of your plan and build on it<!-- holyagent-only -->, and list it under `questions:` <!-- /holyagent-only -->: a direction is easier to correct on something visible than in a question.
- Work from a concrete list of patterns to avoid for this brief: each of the user's own dislikes, complete, the clichés its subject and platform invite, and the entries of the platform's refuse list that fit. When the brief carries none, propose one at the top of your plan. A dislike names an excess and is no ban: keep the reason it was given for, apply it where that reason holds, and leave alone what already worked.
- Let the subject supply the look: its trade, materials and idiom decide the visual choices, and the brief's real content stays in the work from start to finish. A ferry timetable and a toddler's game should look nothing alike.
- Before you plan something new or a redesign, study a few real products that do the same job for the same people, where you can open them. Keep what people expect to find there, and let what they all do alike show you where this one can differ. Take ideas, never a layout, image or text. If you could open none, say so.
- Note in the plan the directions this work already tried and, in a redesign, the look the product has now, each with its palette, type, layout and idea in a line and why a dropped one was dropped. Repeat none of them, unless the person or the product's identity asks for it.
- For a new or reshaped interface, settle the palette (a small named set, each color with a role), the type roles, the layout and how the content aligns in a short plan before building. Accept visual risk when it earns its place, and drop any choice that would still fit with a competitor's name on it. A local change to an existing design needs no plan.
- For an existing design, render the original first and name the component and state behind each finding, including what already works. Leave it alone when nothing material is wrong, polish when the problems are local, and redesign when they run through the design and a new direction is in scope or the brief asks for one. Keep working flows, real content and deliberate choices. If you cannot render the original, say so and claim no visual finding from code.
- Put visual richness in one or two focal points or one recurring detail that belongs to the subject, and let a quiet screen stay quiet. Light and color can carry it: a soft glow on what is live now, or a gradient that says something, such as the hours of a day. Keep one that works when you change the rest. A labeled gray placeholder beats drawn art. (preference)
- Use the platform's own components, navigation and conventions unless the brief gives a reason not to: someone fluent in the platform never pauses at an off-spec control.
- Read the project's `DESIGN.md` before UI work and record in it a decision that changes; create one only when the brief or the project asks for it. (behavior check)

## Content and copy

- Text on a screen helps someone understand or act, or it goes: a tagline in a tool, a line that repeats its heading, a sentence that explains what a control already shows, an eyebrow over every heading. A border, label or number stays where it says something true about the content, and numbers mark only a real sequence.
- Invent specific copy from the subject when the brief has no content, because generic words flatten a design as much as a generic layout does.
- Call a thing what the user calls it ("saved searches", not "query presets"), in sentence case unless the platform sets its own.
- A control names its outcome ("Send invoice", not "Submit"), and the action keeps that name to its confirmation: Duplicate leads to "Duplicated".
- Where something failed, is still empty or cannot be reached, point the way: an error says what happened and how to recover, without an apology, and an empty state invites the first action.
- A count or total agrees with what the view shows.

## Layout

- **Composition:** one focal point the eye reaches first, a reading order that follows the task, and visual weight spread on purpose, with no crowded cluster beside a large empty region.
- **Work object:** what the user reads, judges or edits (a document, a canvas, a record) is the largest element, at its real readable scale and high in the view, with tools over or beside it that never shrink it. Room left over goes to it or to something useful; space that lets the content breathe is not left over.
- **Reach:** at every size below the widest, the main task stays within one gesture. What is dragged and where it lands are both in view, live state and the control that starts or stops it (a timer and its button) stay in view while the person works elsewhere, and a view of time opens at the relevant time, usually now. The main parts sit a tap or a key apart, through tabs, a menu or another switch, instead of stacked in one long scroll. Content wider than its room moves one part at a time by a swipe, a tap or a key, instead of sitting behind a sideways scroll bar, and whatever is dragged also has a tap or key route.
- **Shared edges:** content sits on a grid or a few shared edges, every gap is a step of one spacing scale, and there is more space around a group than inside it. An item's buttons keep one place and one gap from its text in every row and state, and fit in one row. A button is as wide as its label with equal padding, about 12 px at each side (default), and stretches only where the platform's own pattern does. Text wraps between words, never inside one.

- **Scrolling:** the view never scrolls sideways as a whole, at any size and mid-drag. A region that goes on past its edge shows it, by the next item cut in view, a fade or a scroll bar in the design's own style, and the controls that move it sit with it. A side column is no taller than the area it serves and stays in view while that area scrolls.
- **Nothing jumps or covers:** what appears on an action (a toolbar, a hint, a validation message) overlays the content or opens in space kept for it, so what the person reads or drags stays put; compare the frames before and after. A badge covers no label. What comes up by itself, a toast above all, covers no control the person needs next at any width: give it an empty corner or a strip of its own.
- **Dialogs and forms:** controls fit inside what holds them at every width. A form for one item opens as a small panel at its trigger on a wide screen and a sheet on a phone. Whatever opens to take input has the focus in its first field, not on its close button, where Enter would close it.
- **Items drawn to scale:** the shortest item, such as 15 minutes in a day, still shows its title on one line, and an item that spans several rows shows its title once, whole.

## Look

- **Boxes:** a card is one tool and not the default way to lay out an interface. Content sits on the page's own surface first, and space, alignment, type size and a thin line between rows set its parts apart. A box of its own helps where it floats over the page, takes input, or holds one object a person handles or compares as one thing, such as an event, a card on a board or a plan beside other plans. List rows, settings, page sections, empty views and the main parts of a view usually read better without one. Where a capture reads as a wall of boxes, ask what each says that space would not and lighten those that say little; a count is a prompt to look, not a limit.
- **Hierarchy and density:** size, weight, color and position rank the content, and the density fits the job, roomy for reading and tighter for scanning. A heading that holds two facts, such as a weekday and its date, gives each its own line and size, and in a daily tool it stays smaller than the work it heads. The strongest contrast goes to the main action or the focal point, never to a selected tab.
- **One component per kind:** tables, lists, fields, controls and dialogs of one kind share one component and one style, one focus style included, and a panel that opens from a field is as wide as it. Before delivery, search the code for an input, button or select drawn by hand that a shared component covers.
- **Color:** the colors belong together, and every accent comes from the palette and means one thing. Each kind of item has a color easy to tell from the others, and no hue washes over the whole screen. Black, white and one bright accent are seldom a palette: give kinds, states and surfaces colors of their own, unless the brief asks for the single accent.
- **Typography:** display, section heading, body and label differ clearly in size or weight, one style serves every label, and fields, buttons and counters use the chosen typefaces too. Text and drawn lines read as solid: usually regular for text and a step heavier for names and controls, with light weights for very large type only (default).
- **Icons:** where the project or platform has an icon library, icons from one set serve wherever a person scans, picks or recognizes something: an icon with its word in a navigation bar or an action menu, an icon button with a tooltip for an action repeated on every row. One icon has one meaning everywhere and an accessible name, the word stays where the icon alone is ambiguous, and one that only decorates goes.
- **Data drawn:** a graphic is understood at a glance, from its shape and a word or two beside it. A figurative one (a jar that fills, a wave) can keep its character: give it the word it lacks before you turn to a plain bar. Judge a chart or summary where its data is unusual (none, one item, far more than expected), and let zeros and empty periods give way to what the person can read or do. An overview gives the count and the next item, with progress drawn beside its number, not a control for every item.

## Controls and task flow

- **Affordance:** only what acts looks like a button, and it looks like one at rest and before the pointer reaches it, beside the item it acts on. The control that adds something is drawn as the main button where the eye starts, and a quiet link suits a minor step beside it. Status reads as status, a disabled control looks disabled, a placeholder never reads as a typed value, a field in a form has a fill or a border, since a lone line reads as a divider, and an error sits on a translucent fill of its color. One value shows on one scale, never points beside stars.
- **One primary action** per view, dominant over the rest. A destructive action is confirmed or undoable (behavior check), and its strong styling sits inside the confirmation, which you capture.
- **Few steps:** a frequent action takes one step, on the item or surface it acts on, not behind a menu or a confirmation it does not need; a rare or destructive one may take more. A setting with two or three states changes on each press and shows the new state on itself; a list to pick from is for a choice too long to cycle through. A setting sits where the user looks for it, and what a person sets on every visit becomes a saved preference.
- **Direct manipulation:** pointing at, dragging across or tapping something selects it, with no mode to pick first, and a control acts on its object directly: a before-and-after split is dragged on the view itself. The system fills in what it can derive (identifiers, slugs, coordinates). Selecting content opens its actions in place, not in a panel on the far side.
- **First sight:** someone who has never seen the product understands the main action from the layout, with at most one short hint where a gesture starts. A field that reads a sentence marks what it recognized while the person types, with named fields or one tap on a usual entry beside that quick way, and what a person typed is never dropped without a word: try input that is incomplete, repeated and as long as people really type.
- **Comparison and entry:** what is compared together shows together, one item against its previous version by default, the first screen is a designed page, and a required sequence cannot be skipped. (behavior check)

## States, access and data

- Text contrast is at least 4.5:1 and non-text control contrast at least 3:1, in every state, the ones that show only during a task included, and color is never the only signal.
- Every state a person can meet exists and is captured where reachable: hover, press, focus, disabled, selected, loading, empty, error, long content, offline. Hover (where there is a pointer) and press each look different from rest: capture one element of each kind of control in the three states and report every one whose captures match. Controls of one kind change state the same way.
- What a person set in the system changes the render: reduced motion turns movement into a fade or nothing, and larger text, high contrast and whatever else the platform offers are followed.
- Every task completes by keyboard alone, by pointer alone where there is one, and with a screen reader: each control has a role and a name that contains its visible label, because voice control uses the words on screen, focus order follows the reading order, and a result that arrives later is announced. Run the platform's automated accessibility scan at every size where one exists. (behavior check)
- With remote data, the user's change shows at once, stays marked as pending until the server confirms it, and rolls back with an inline error and a way to retry. Data changed elsewhere updates in place, keeping scroll position, focus and typed input, and a wait shows progress at the size of the content it will fill. (behavior check)

## Motion

Judge motion on frames from the start, middle and end of the enter, the exit and the resize, because a still of the settled state cannot show it.

- **Origin and exit:** what opens from a trigger grows from it and returns to it, and every enter has a matching exit that suits the element: a menu fades and shifts a little, a sheet slides back the way it came. It leaves at the size it had, with nothing re-wrapping as it closes.
- **Resize and reflow:** a resize is animated with the content laid out once at its final size and revealed. When an item is added, finished, moved or removed, what stays slides to its new place, because a layout that jumps loses the person's place.
- **Springs:** where the platform draws motion, what a person moves continues from the position and speed of the finger or pointer and settles with a light spring, livelier for a large or playful piece, barely there in a dense work tool, none on fades and text. The platform's or the project's own springs come first. A press moves its own item a little and nothing around it.
- **Restraint:** Disney's twelve principles are a vocabulary, not a checklist. Timing, slow in and out and one leading movement at a time fit nearly everything; another earns its place only where it helps the person follow what happened, and many elements need none.

## Checking the render

Settle copy before fitting type and layout, and tune motion after layout and states are stable. <!-- holyagent-only -->The builder applies the platform's capture checklist before reporting, the reviewer in its findings and the root in its own final pass, each once.<!-- /holyagent-only --><!-- standalone-only -->Apply the platform's capture checklist once before reporting, as does any reviewer and whoever accepts the work.<!-- /standalone-only --> Scale the captures to the change, and name each check not run.

Check a view with one script run twice, because each further look costs a model call and its images. **The first run finds.** List every condition before it (the sizes and the ones between, the states, reduced motion, larger text) and put them all in. It does each action the request names, by pointer and by keyboard, at the widest and the narrowest size, and prints what a still hides: what the accessibility scan fails, each box whose content is wider than it, each cut title, each target under the minimum size, each control or heading that an open message or menu covers. It lays the captures of the view on one or two sheets, a phone at its own size and a wider one at half, none larger than about 1200 by 840 px, because an image costs by its area. Collect every finding and repair them together. **The second run confirms.** Recapture only what the repairs can affect. After it, repair only what stops a task, hides content or cannot be read, and name the small rest in the report. A contrast finding that is gone once an entry animation has ended is no defect. Where several pages or screens share code, give the first one both runs before writing the second, so a shared defect is repaired once. Build no general tester, and make no closing pass over what already passed.

Judge each pass on these quality axes and name the axis in every finding, so the next pass knows what to change: the design system, composition and distribution, layout and alignment, spacing rhythm, hierarchy, typography, affordance, placement and sizing, density, contrast, responsiveness, task flow and friction, interactivity, motion, accessibility and data feedback. Each quality the request names, in any language or wording, is the user's criterion: judge every pass against all of them, and keep a pass only when no named axis regressed.

Before visual work is delivered, <!-- holyagent-only -->its visual review (the reviewer, or whoever inspects the work when it gets no independent review) writes<!-- /holyagent-only --><!-- standalone-only -->write, or have any reviewer write,<!-- /standalone-only --> a critique with an entry for each axis the change can affect and one line naming the rest as unaffected. It is judged on the final captures, with each popover, menu, sheet and dialog open, and at real size where a finding turns on a detail. Nothing material may remain.

## Source credit

Adapted from [unslop](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). HolyAgent rephrased and adapted its audit, restraint and ordering ideas for web, mobile, desktop and terminal interfaces; no source scripts or assets are included.
