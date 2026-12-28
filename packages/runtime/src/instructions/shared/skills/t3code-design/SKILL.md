---
name: t3code-design
description: "@catalog"
---

# Thread visuals in T3 Code

A visual inside a thread deserves the same taste and care as a product screen, following the same way of seeing as `common-design`. Start from the person's questions: give each distinct question its own drawn form ordered by what it answers rather than tucking a second question into loose numbers or generic containers. Make the takeaway visible at a glance, draw any reference point or threshold that gives the measure meaning, and use color deliberately to separate kinds or states instead of draining the frame to near-monochrome—keeping every mark true and useful, and judging the result with your eyes on the rendered preview.

The visual and the text beside it form one answer, each carrying what it does best. Let the visual carry the figures and comparison while the text states the conclusion, what changes how to read the visual, and what the person would not see in it. Include a table only for values they need to look up that the visual omits, and keep from the method only what would change their conclusion.

Pair this skill with `common-design` whenever the visual includes interactive controls or multiple states.

## Match the form to the relationship

Choose the form that expresses each relationship directly:

- Order or process → a single clear axis
- Quantities → lengths on a shared scale
- Change over time → a line or plotted marks
- Options against criteria → a clean comparison grid
- Connections → a graph
- Interactions over time → sequence columns
- Before and after → the same frame and scale
- Output depending on a choice → the control right beside the result

## Frame, themes, and typography

- Design for both thread widths without shrinking or horizontal scrolling: desktop around 728 px wide (~712 px inside 8 px insets, ~600 px tall visible whole) and phone around 360 px wide (~344 px inside 8 px insets, ~800 px tall visible whole). Reflow cleanly for phone width.
- Style with the theme CSS variables listed in `html_render`'s description (such as `--foreground`, `--font-mono`, and `color-mix` tints). Status colors in light theme often need mixing toward `--foreground` to hold contrast.
- Keep text solid and easy to read: at least 4.5:1 for text and 3:1 for graphical marks (including quiet labels and gridlines). Default to 16 px body text, reserving larger sizes for the main answer figure, and use tabular numerals or `--font-mono` for numbers and identifiers. Honor reduced motion.

## Preview before showing

Check the visual with `html_preview` at both 728 px and 360 px widths in both light and dark themes in one batch before calling `html_render`. Only the thread that calls `html_render` displays the visual—if a child agent built the file, the parent thread renders it.
