---
name: common-design
description: "@catalog"
---

# Common Design

This skill sets taste and judgment for every interface. Use it together with `gui-design` for web, desktop and phone, or `tui-design` for the terminal.

## Start from what exists

The project's own design document, components and patterns win. Read `DESIGN.md` before changing an interface, and write into it only the decisions that changed. Look at similar products first, and note what was tried so the search is not repeated.

## Find the look

The look comes from the subject, so it would not fit another subject with the name changed. A generic interface is one nobody decided on.

When the look is still open, variety comes first, while it is cheap: many quick versions of the same content, side by side on one sheet, that truly differ in idea, not in color. Pick the one that serves the request best, say why in a sentence, and work on that one. Show the person the sheet, so they can choose another or mix parts while the work goes on. Where the person or the project already settled the look, make no versions.

Restraint is not grayness. Color, light, depth and character belong where they fit the subject and mean something, neither stark nor overdone. Different kinds of thing are told apart by color too; one accent over neutrals rarely carries a whole product. Fills and controls stand out from what is behind them, and borders are quieter than content.

## Give the content the page

Everything on screen says something true and useful; decoration and needless frames take attention from it. Content sits on the page itself, grouped by space, alignment, type and thin lines. A box is for what floats, takes input, or is moved or compared as a unit.

What the person came to read or do is seen first. Its size is a relation to its length and its neighbors: as large as that takes and no larger, or it looks like a poster. Text looks solid and reads without effort, so light weights are only for large display type.

Words are for what only words can say. A familiar icon or a small figure replaces repeated text; an unfamiliar icon gets a name. A drawing of data shows by itself what it stands for and what changes it. A number means something only with the words that name it, so both read as one. Empty or sparse data is shown honestly, never filled with zeros or empty comparisons.

## Let structure hold the layout

Alike looks alike and different looks different, so a screen is learned once. What should match or be compared shares position, edges and scale even when items grow, labels wrap, states are empty or widths change: structure decides alignment, not the content that happens to be there.

Every width uses its room. A wide screen carries more at once, instead of one narrow column stretched or left with holes. What matters most stands high at every width, so think the order through again for each size.

What goes on past an edge shows that it does, by a fade or a part cut in view, and scrolls inside its own area. The page never scrolls sideways.

## Make controls plain

A control looks like what it is before anyone touches it: an action is a button, a link leads somewhere, a field shows its whole shape, a disabled control looks disabled, and what is chosen looks chosen. It has the size its content needs, with room around its text, and is not stretched by its container.

An action sits by what it acts on, and an action for the whole view sits in the head of that view. Rarer actions of an item go into its own menu, not into a row or panel far from it.

Interaction is predictable. What is being read or moved stays where it is. Inputs show what they understood and never drop or guess in silence. The platform behaves as its users expect. An opened dialog puts focus on its main input or action, not on its close button.

## Show change as movement

What changes moves from what it was to what it becomes: state, selection, order, opening, view and route. Nothing jumps, a new view comes from the side its tab is on, and a closing thing leaves as it came. Motion is not one setting for all; it takes its character from the thing, elastic for what is touched, dragged or lands, calm for the rest, and never long enough to be waited for.

## Judge from pictures

Judge every screen from pictures, as someone seeing it for the first time would, never from code alone. `references/rendering.md` tells how to get something running to take pictures from. Check long, missing and strange content; narrow and wide; light and dark; hover, focus, selection and press. Measure contrast only after animations end, since a color in transition is not the one people read.

Put pictures of several views together on one or two sheets. Two rounds are enough: the first finds the faults, the second proves the repairs. After that, mend only what blocks use, hides content or cannot be read.

## Revise with proportion

Keep what works. A complaint has a reason, and the reason tells how far to go; the opposite extreme is a new fault. Report what is only taste as taste, and leave it as it is.

A fault pointed out in one place is a principle broken: find the principle, look for it on every screen, and mend it as each place needs. Made absolute, a correction breaks what was good.

_(Adapted from [`unslop`](https://github.com/heydamir/unslop/blob/620163eedb3529d9cd23a3994ed8d287d06f760d/skills/unslop/SKILL.md) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).)_
