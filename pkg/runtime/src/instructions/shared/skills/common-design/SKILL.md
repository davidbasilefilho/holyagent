---
name: common-design
description: "@catalog"
---

# Design craft and visual review

Let the look grow out of the subject itself. Something made for one subject should never fit another with the name changed; what looks generic is simply what nobody decided. Everything on screen earns its place by saying something true and useful—anything that only frames or decorates steals attention from what matters.

What the person came to read or do leads the screen, and everything else serves it. Size is a relation, not an amount: set the lead as large as it takes to be seen first—judged from where it appears, what surrounds it, how much it says, and how much else must fit—and no larger, because past that point it takes room from what it introduces and looks like a poster. A figure means something only with the words that say what it is, so the two read as one. Restraint is not grayness: color, light, and character belong wherever they fit the subject and carry meaning, steering clear of both the empty and the overdone. Make alike things look alike and different things look different everywhere so the eye learns the screen once: things meant to match or be compared share their position, edges, and scale, and keep them when items grow, a label wraps, a state is empty, or the width changes—structure decides the alignment, not the content that happens to be there. Make text look solid and read without effort.

Nothing should surprise the hand: what is being read or moved stays put, and the platform behaves the way its users know it. Judge every screen with your eyes on the rendered result as the person using it sees it, never from code alone. When revising, keep what already works—pushing a correction to the opposite extreme creates a new defect, because every objection carries a reason that tells you how far to go.

Pair this skill with `gui-design` (web, desktop, mobile) or `tui-design` (terminal). A task brief overrides any rule here; platform guidelines bind their own numbers, and every other number is a default you may adjust when the design earns it.

## Project design document

If the repository has a `DESIGN.md`, read it before changing any interface. Update only decisions that actually changed, and create `DESIGN.md` only when the brief or project asks for one.

## Visual fundamentals

- **Contrast**: keep text at least 4.5:1 and non-text controls at least 3:1 across every interactive state, measured after entry animations have settled.
- **Typography and controls**: keep light font weights for large display type so smaller text stays solid and legible, and give framed buttons comfortable horizontal breathing room (around 12 px by default).
- **Interactive states and focus**: hover, press, selected, and focus states must be visibly distinct from rest, captured individually rather than assumed. When opening a dialog, focus its primary input or action rather than its close button so pressing Enter does not dismiss it.

## Capturing and reviewing

- Lay multiple views onto one or two contact sheets (phones at 1×, wider viewports at 0.5×, each sheet within roughly 1200×840 px) so every state is easy to inspect without burning context.
- Cap visual verification at two capture runs: the first finds all defects, the second confirms repairs. After the second run, repair only blocking, hidden, or unreadable defects, and never re-run captures on views that already passed.
- Scope checks to the views and behaviors changed rather than building reusable generic visual test suites.
- Tag every finding with its quality axis—`design system`, `composition and distribution`, `layout and alignment`, `spacing rhythm`, `hierarchy`, `typography`, `affordance`, `placement and sizing`, `density`, `contrast`, `responsiveness`, `task flow and friction`, `interactivity`, `motion`, `accessibility`, or `data feedback`—and mark behavior-only items as `(behavior check)` and taste calls as `(preference)` (report preferences without repairing them).

_(Adapted from [`unslop`](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).)_
