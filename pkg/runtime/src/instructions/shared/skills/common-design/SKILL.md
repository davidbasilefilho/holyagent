---
name: common-design
description: "@catalog"
---

# Common Design

This skill sets the taste and judgment for everything a person sees or uses on the web, desktop, phone, and terminal. Use it together with `gui-design` or `tui-design`.

## Project precedent and research

The project's own design document, components, and patterns win over the guidance here. Read the project's `DESIGN.md` before changing an interface, and write into it only the decisions that changed.

Before designing, look at similar products and note what was tried so the same search does not repeat.

## Subject, restraint, and character

The look comes from the subject itself, so it would not fit another subject if the name changed. A generic interface is one nobody decided on.

Everything on screen says something true and useful, because decoration and needless frames take attention from what matters. Place content directly on the page and group it with space, alignment, type, and thin lines. Use a box only for what floats, takes input, or is moved or compared as a unit.

Restraint is not grayness. Colour, light, depth, and character belong on the page where they fit the subject and carry meaning, neither stark nor overdone.

## Hierarchy, alignment, and type

What the person came to read or do comes first on the screen. Its size is a relation: make it as large as it takes to be seen first given its length and neighbours, and no larger, or it looks like a poster.

A figure means something only with the words that name it, so the two must read as one. Show empty or sparse data honestly, never filled with zeros or empty comparisons.

Alike things look alike and different things look different, so a person learns the screen once. What is meant to match or be compared shares position, edges, and scale even when items grow, labels wrap, states are empty, or widths change; structure decides alignment, not the content that happens to be there.

Text looks solid and reads without effort. Use light weights only for large display type.

## Interaction

Interaction stays predictable: what is being read or moved stays where it is, inputs show what they understood and never drop or guess in silence, and the platform behaves as its users expect. Opening a dialog puts focus on its main input or action, not on its close button.

## Visual review

Judge every rendered screen from pictures as someone seeing it for the first time, never from the code alone. `references/rendering.md` explains how to get something running to take pictures from.

Check screens with long, missing, and strange content, on narrow and wide screens, in light and dark modes, and across hover, focus, selection, and press states. Measure contrast only after animations end.

Combine pictures of several views onto one or two sheets. Two rounds of pictures are enough: the first finds the faults, and the second proves the repairs. After the second round, fix only what blocks use, hides content, or cannot be read.

## Revisions and taste

When revising, keep what works. A complaint has a reason that shows how far to go, and moving to the opposite extreme creates a new fault.

When something is only a matter of taste, report it as such and leave it as it is.

_(Adapted from [`unslop`](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).)_
