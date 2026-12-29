---
name: t3code-design
description: "@catalog"
---

# Thread visuals in T3 Code

A visual inside a thread deserves the same finish, character, and care as a product screen. Start from the person's questions: put the direct answer first, and give each distinct question its own drawn form ordered by what it answers rather than leaving a second question as loose numbers. Draw any threshold or reference point that gives a measure meaning, let color mark meaningful shifts across kinds or sides of a boundary, and judge the finished look with your eyes on the rendered preview.

The visual and the text beside it form one answer, each carrying what it does best. Let the visual carry the figures and comparison while the text states the conclusion, what changes how to read the visual, and what the person would not see in it. Include a table only for values they need to look up that the visual omits, and keep from the method only what would change their conclusion.

Inside a T3 Code thread, open `common-design` alongside this skill for every visual; together they set the look, color, and composition. Any other charting or data-visualization skill serves only to pick chart forms or check data and color accuracy, never to override the finish, palette, or layout here.

## Match the form to the relationship

Choose the form that expresses each relationship directly, and vary forms across a multi-part analysis so each section takes the shape its data calls for rather than repeating the same chart down the page:

- Order or process → a single clear axis
- Quantities → lengths on a shared scale
- Change over time → a line or plotted marks
- Options against criteria → a clean comparison grid
- Connections → a graph
- Interactions over time → sequence columns
- Before and after → the same frame and scale
- Output depending on a choice → the control right beside the result

## Frame, themes, and typography

- Design for both thread widths without shrinking or horizontal scrolling: desktop around 728 px wide (~712 px inside 8 px insets, ~600 px tall visible whole) and phone around 360 px wide (~344 px inside 8 px insets, ~800 px tall visible whole). Keep a small question small, and bring a multi-part analysis together into one composition that opens with the essentials visible on the first screen—grouping separate subjects behind tabs or view controls, pairing compact related views side by side on desktop, and reflowing cleanly for phone width.
- Build clear structure and color with the theme CSS variables listed in `html_render`'s description (such as `--foreground`, `--font-mono`, `color-mix` tints, and the full `--chart-1` through `--chart-6` palette). Give distinct regions subtle tinted surfaces, quiet hairlines, and generous breathing room so the eye moves through the page with rhythm. Show the full range behind every measure so empty space informs too, keep reference lines subtle so they guide without shouting, and place legends cleanly beside their heading.
- Judge every color against the ground behind it, which changes with the theme: a translucent color takes on that ground, coming out dark and dull over a dark one however bright it started—airy in light theme, murky in dark. Give anything that carries meaning a color that stands on its own in both themes (mixing status colors toward `--foreground` in light theme where needed to hold contrast), and keep translucent tints for quiet surfaces meant to recede. When a large shape looks dull, a stronger tint does not fix it: the area is too large for how little it says, so pick a form that says the same with less area.
- Create clear hierarchy in size, weight, and tone across three levels for a visual inside a reply whose own text is about 14 px: the main answer reads as the heading of that reply, primary labels and figures read crisp and solid (using `--font-mono` with aligned columns for numbers and technical identifiers), and secondary figures, captions, and footnotes step back into a smaller, quieter tone. Keep text at least 4.5:1 and graphical marks at least 3:1 (including quiet labels and reference lines), and honor reduced motion.

## Preview before showing

Check the visual with `html_preview` at both 728 px and 360 px widths in both light and dark themes in one batch before calling `html_render`. Only the thread that calls `html_render` displays the visual—if a child agent built the file, the parent thread renders it.
