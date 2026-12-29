---
name: common-design
description: "@catalog"
---

# Design craft and visual review

Let the look grow out of the subject so it would not fit another with the name changed—generic is simply what nobody decided. Everything on screen earns its place by saying something true and useful; ornament and needless framing steal attention from what matters. Content normally sits directly on the page, grouped by space, alignment, type, and thin lines; a box earns its fill or border when it floats, takes input, or is moved or compared as a unit.

What the person came to read or do leads the screen, and everything else serves it. Size is a relation, not an amount: set the lead as large as it takes to be seen first—judged from its context, length, and neighbors—and no larger, lest it steal room and read like a poster. A figure means something only with the words that name it, so the two read as one; when data is empty or sparse, show that honestly instead of padding missing periods with zeros or empty comparisons. Restraint is not grayness: color, light, surface depth, and character belong on the page itself wherever they fit the subject and carry meaning, steering clear of both the stark and the overdone. Make alike things look alike and different things look different so the eye learns the screen once: things meant to match or be compared share position, edges, and scale even as items grow, labels wrap, states empty, or widths change—structure decides alignment, not the content that happens to sit there. Make text look solid and read without effort.

Nothing should surprise the hand: what is read or moved stays put, inputs show what they understood instead of dropping or guessing silently, and the platform behaves as its users expect. Judge every rendered screen as someone meeting it for the first time—its main action clear without prior knowledge—never from code alone. When revising, keep what already works; pushing a fix to the opposite extreme creates a new defect, because every objection carries a reason that tells you how far to go.

Pair this skill with `gui-design` (web, desktop, mobile) or `tui-design` (terminal). A task brief overrides any rule here; platform guidelines bind their own numbers, and every other number is a default you may adjust when the design earns it.

## Project design document

If the repository has a `DESIGN.md`, read it before changing any interface; update only changed decisions, and create one only when the brief or project asks.

## Visual fundamentals

- **Contrast**: keep text at least 4.5:1 and non-text controls at least 3:1 across every interactive state, measured after entry animations settle.
- **Typography and controls**: reserve light weights for large display type, reuse the project's shared controls instead of hand-rolling raw ones beside them, and give framed buttons comfortable horizontal breathing room (around 12 px by default).
- **Interactive states and focus**: use one clean focus style across controls, with hover, press, selected, and focus states visibly distinct from rest and captured individually. Opening a dialog focuses its primary input or action rather than its close button so Enter does not dismiss it.

## Capturing and reviewing

- Lay multiple views onto one or two contact sheets (phones at 1×, wider viewports at 0.5×, each within ~1200×840 px) so every state is easy to inspect without burning context.
- Cap visual verification at two capture runs: the first finds defects, the second confirms repairs. After the second, repair only blocking, hidden, or unreadable defects, and skip views that already passed.
- Scope checks to changed views and flows rather than reusable visual test suites, exercising primary inputs and navigation with long, incomplete, ambiguous, and sparse states—including on narrow viewports.
- Tag every finding with its quality axis—`design system`, `composition and distribution`, `layout and alignment`, `spacing rhythm`, `hierarchy`, `typography`, `affordance`, `placement and sizing`, `density`, `contrast`, `responsiveness`, `task flow and friction`, `interactivity`, `motion`, `accessibility`, or `data feedback`—and mark behavior-only items as `(behavior check)` and taste calls as `(preference)` (report preferences without repairing them).

_(Adapted from [`unslop`](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).)_
