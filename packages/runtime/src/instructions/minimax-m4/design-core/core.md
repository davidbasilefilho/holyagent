## Shared core

Judge every rule on the rendered result, from the captures. The one exception is the rules under Direction before code, which are checked as a plan in <!-- holyagent-only -->the worker's report<!-- /holyagent-only --><!-- standalone-only -->your report<!-- /standalone-only --> or `DESIGN.md`, not on a render. <!-- H1: the exception named explicitly -->

Two tags mark rules that are not judged from a capture:

- `(behavior check)` marks a rule no capture can show (a file, a process, an input sequence). <!-- holyagent-only -->Worker.operations runs it and reports it, and nobody infers it from a still.<!-- /holyagent-only --><!-- standalone-only -->Run it and report it, and do not infer it from a still.<!-- /standalone-only -->
- `(preference)` marks taste: list it, do not repair it.

A violation of any other rule is judged by this definition:

<!-- materiality -->

A number is binding only where a platform guideline fixes it; every other number is a default, marked `(default)`, that the design may override with a stated reason.

Apply the skill's capture checklist on the final captures: <!-- holyagent-only -->the worker before reporting, the reviewer in its findings and the root in its own final pass.<!-- /holyagent-only --><!-- standalone-only -->the author before reporting, any reviewer in its findings and whoever accepts the work in the final pass.<!-- /standalone-only --> Check your own work as it takes shape, from captures wherever the environment can produce them. Report only checks actually run, and name each check not run.

### Direction before code

- When neither the brief nor the project (its content, existing screens, README and `DESIGN.md`) settles the subject, the audience or the main job, <!-- holyagent-only -->the root asks the user through `ask_user_question` before dispatching; a specialist, which cannot ask, states them as a proposal at the top of its plan and lists them under `questions:`.<!-- /holyagent-only --><!-- standalone-only -->ask the user through the host's question tool when you have it, and otherwise state them as a proposal at the top of your plan.<!-- /standalone-only --> Remembered preferences or project context are a starting hint. The brief's own words outrank every avoid list below.
- Work from a concrete list of patterns to avoid, stated for this brief, with three kinds of entry: the clichés the subject and platform invite, the matching entries of the skill's refuse list and the user's own dislikes. <!-- H1: the list is named, not implied --> When the brief carries none, propose one at the top of your plan. The brief's own words outrank it.
- Let the subject supply the look: its trade, materials and idiom decide the visual choices, and the brief's real content stays in the work from start to finish. A ferry timetable and a toddler's game should look nothing alike.
- Choose palette, type and layout on purpose and for this brief alone, accept visual risk when it earns its place, and treat each project as a chance to try something new instead of repeating what you do best.
- Sketch a plan before building, in this order: <!-- H4: the plan's steps numbered -->
  1. A small named palette: four to six colors, each with a value and a role.
  2. The type roles.
  3. A layout idea in one sentence, compared through rough ASCII wireframes, with how the content aligns (left, centered or justified).
  4. Two or three principles.
  5. An audit with two questions: "would I make this for any similar product?" and the competitor test (drop an idea that still works with a competitor's name on it).
  6. A rewrite of what fails, with a note of what changed and why.
  7. Code only from the revised plan.
- For an existing interface, choose the scope from the original render and the brief:
  1. Record the named component and state, what works there and what needs repair. When the original cannot be rendered, report that limit and label code-only observations.
  2. Choose leave unchanged if nothing material needs repair, targeted polish if the failures are local, or redesign if the problems are systemic and a new direction is in scope. Follow an explicit request for a new direction even if nothing needs repair.
  3. Keep working workflows, meaningful content and deliberate expressive choices unless the brief calls for changing them.
- Read `DESIGN.md` at the project root before UI work and create or update it after. It holds: platform and stack, direction, color roles, type roles, spacing and shape, components and states, do and don't, and a brief log of the options already tried, so later passes explore new ground. Note a changed decision instead of silently overwriting it. (behavior check)

### Platform fidelity over invention

- Use the platform's own components, navigation and conventions unless the brief gives a reason not to, and brand through the layer the platform leaves open.
- Ported-from-a-website test: a fluent user of the platform never pauses at an off-spec control.
- Rules here are platform concepts. Detect the project's stack and map each rule onto it; never assume one.

### Focus expressive detail

- Choose whether the screen needs a distinguishing detail. If it does, use one or two focal points or a repeated detail drawn from the product, and let surrounding controls support them. Keep ornament that serves the brief. Restrained and expressive designs are both valid; do not add a signature just to check a box. (preference)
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

- Text contrast is at least 4.5:1 and non-text control contrast at least 3:1. Color is never the only signal, and the colors work together as a palette.
- Every state exists and is captured where reachable: hover or press, focus, disabled, loading, empty, error and long content.
- The system's reduced-motion, larger-text and high-contrast settings, where the platform has them, change the render; under reduced motion, movement becomes a fade or nothing.
- Every task completes by keyboard alone, by pointer alone where the platform has one, and with a screen reader: each control has a name and role, focus order follows the reading order, and a result that arrives later (a save, an error, new data) is announced. (behavior check)
- Where the interface reads or changes remote data, a change the user makes shows at once (an optimistic update), stays marked as pending until the server confirms it and rolls back with an inline error and a way to retry when it fails; data changed elsewhere updates in place without a reload, keeping scroll position, focus and typed input; and a wait shows progress at the size of the content it will fill. (behavior check)

### Iteration quality

Sequence the work by dependency: settle the copy first where it drives type and layout; stabilize layout and states before tuning motion; compare the revised render and relevant states with the original when available.

Judge each pass on these named quality axes and name the axis in every finding, so the next pass knows what to change: the design system, composition, distribution and balance, layout and alignment, spacing rhythm, hierarchy, placement and sizing, density, contrast, responsiveness, interactivity (for each interactive element, hover where applicable, press or tap, keyboard focus and disabled appearance where relevant), fluid component and route animation and transitions including reduced motion, accessibility by keyboard, pointer and screen reader, and data feedback where the interface reads or changes remote data. When the request names any of these qualities, in any language or wording, each one it names is the user's criterion: judge every pass against all of them and keep a pass only when no named axis regressed. Follow platform conventions while preserving creative latitude. Judge composition, layout and spacing on every capture at every size, by the symptom that shows each failing:

- **Composition and distribution:** one focal point the eye reaches first, a reading order that follows the task, and visual weight spread across the view on purpose. Symptom: two elements competing for the first look, or a crowded cluster beside a large empty region.
- **Layout and spacing:** content on a grid or a few shared edges, every gap a step of one spacing scale, and more space around a group than inside it. Symptom: edges that nearly line up, near-identical gaps, or content flush against an edge or a divider.
- **Hierarchy and density:** size, weight, color and position rank the content by importance, and the density fits the job (roomy for reading, tighter for scanning data) and stays consistent across views of the same kind. Symptom: a secondary control as prominent as the primary one.

### Source credit

Adapted from [unslop](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). HolyAgent rephrased and adapted its audit, restraint and ordering ideas for web, mobile, desktop and terminal interfaces; no source scripts or assets are included.
