---
name: t3code-design
description: "@catalog"
---

# T3 Code visuals

A visual drawn in HTML inside a T3 Code thread gets the same finish as a product. Pair this skill with `common-design`, which sets the look; any other skill about charts is only for choosing the form and checking data and colours.

## Structure and form

Start from the person's questions. Put the direct answer first, and give each separate question its own drawn form in the order of what it answers instead of loose numbers. A page with several parts does not repeat one chart.

The form follows the relationship:

- Show an order or process on one clear axis.
- Show amounts as lengths on one scale.
- Show change over time as a line or marks.
- Show options against criteria as a grid.
- Show connections as a graph.
- Show exchanges over time as columns of a sequence.
- Show before and after in the same frame and scale.
- Place a result that depends on a choice with the control right beside it.

Draw any threshold or reference that gives a number its meaning, and keep the whole range behind a measure visible so empty space says something too.

## Visual and text

Visual and text are one answer. Put the figures and the comparison in the visual, and put the conclusion, anything that changes how to read the visual, and what the visual does not show in the text. Use a table only for values the person has to look up. Include only the parts of the method that would change the conclusion.

## Layout and viewport

A desktop thread is about 728 px wide (712 px inside, with about 600 px tall visible at once), and a phone thread is about 360 px wide (344 px inside, about 800 px tall). Avoid sideways scrolling and shrinking. A small question gets a small visual. In a large visual, fit the essential part on the first screen, put separate subjects behind tabs, and stack side-by-side desktop layouts on the phone.

## Type, colour, and motion

The surrounding reply text is about 14 px. Set the main answer as the heading of the reply at about 24 to 28 px on desktop, with its figure inside the sentence rather than as a lone number. Keep labels and figures crisp, set numbers in `--font-mono` and aligned, and keep captions smaller and quieter.

Take colours from the app's theme variables listed in the description of `html_render` (`--foreground`, `--font-mono`, `--chart-1` to `--chart-6`, and mixes with `color-mix`). The app has a light and a dark theme. Because a translucent colour takes on the ground behind it and turns dull over a dark one, use a colour that stands by itself in both themes for anything that carries meaning, and leave translucent tints for quiet surfaces. Keep contrast at least 4.5:1 for text and 3:1 for marks against what is behind them, quiet labels included.

Respect the setting for reduced motion.

## Preview and render

Before showing the visual, check it with `html_preview` at 728 px and 360 px in light and dark themes in one call, then display it with `html_render`. Only the thread that calls `html_render` displays the visual.
