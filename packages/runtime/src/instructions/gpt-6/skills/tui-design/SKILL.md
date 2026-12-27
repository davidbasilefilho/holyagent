---
name: tui-design
description: "@catalog"
---

# Terminal UI design

What a terminal adds to `common-design`, which you load with this skill: full-screen apps and line-based tools, judged on text frames and image frames. A behavior check is run in a terminal session, by interrupting and killing the app.

## Layout and focus

- Let the job choose the layout: a table with a detail view, one focused form, a stream, a dashboard. It meets an 80×24 floor and degrades gracefully below it, with no tearing or lost input, and a resize reflows every screen.
- Borders are rare and use real box-drawing characters: heavy for the focused pane, light for the rest. Before adding anything that is not content or a control, check that it says something.
- Check alignment on every text frame by display cell, along every edge that elements share: a header over its column, labels at one left edge, numbers on one right edge or decimal column, the tops of side-by-side panes. A cell of offset is a defect unless it is deliberate and visible as such; count wide glyphs at their cell width.
- One element owns input at a time, and the focused one is visibly marked.
- A frequent action has its own key, shown in the key bar or the help.
- Ctrl-C always exits, `q` quits where nothing is being edited, `?` shows help sized to the window, and `-h` or `--help` works. (behavior check)

## State and hygiene

- A slow reply never overwrites a newer one, and selection stays on the same item when the list reloads or re-sorts. (behavior check)
- Durable errors stay retrievable in a log or status view, not only in a toast that vanishes. Log lines never tear through the drawn screen.
- After the app exits, is interrupted or crashes, the shell works normally: echo on, the main screen back, the cursor visible. (behavior check)
- Pasted text is text, never commands, and untrusted text never changes colors or moves the cursor. (behavior check)
- Do not assume alternate-screen support; an inline mode is valid.

## Width, glyphs and color

- Measure and truncate by grapheme cells, never bytes or code points. Test real text with East Asian, emoji sequences and variation selectors; treat ambiguous width as narrow unless known.
- Read the locale (LC_ALL, then LC_CTYPE, then LANG). When it is not UTF-8, the whole glyph set is ASCII, never a mix, and an ASCII override always exists. (behavior check)
- Nerd Font glyphs are opt-in, and a private-use glyph is never the only carrier of meaning, so an icon joins its word instead of replacing it.
- Color precedence is flag, then config, then environment, then TTY detection. A non-empty NO_COLOR removes added color but keeps bold and underline; FORCE_COLOR forces color; empty variables count as unset. When both are set NO_COLOR wins, an accessibility choice this skill makes because its sources disagree; an explicit flag beats both. (behavior check)
- Capability tier: COLORTERM of truecolor or 24bit, then a TERM ending in 256color, then 16 colors; TERM=dumb or no TTY gets none. COLORTERM is a hint that SSH and multiplexers lose. (behavior check)
- Detect a light or dark background with a bounded query and default to dark; both stay legible. At most three semantic colors plus one accent (default), each paired with text or a shape.

## Output for scripts and screen readers

- Primary output goes to stdout and messages to stderr. With no TTY there is no animation, prompt or full-screen UI. (behavior check)
- Offer `--json`, `--plain` and `--no-input`, with JSON bypassing all formatting; page only on a TTY. First output appears within 100 ms (default). (behavior check)
- A linear, line-based mode exists: no decorative boxes, no redraw of unchanged content, static progress text instead of spinners, tables as "Header: value" lines, results left in scrollback.
- A reduced-motion switch exists. Independently updating content sits in a scrolling region instead of repainting the screen.
- A link label is followed by its full URL.

## Refuse list

Unless the brief asks for it, avoid:

- boxes around everything, or nested borders
- emoji as the only meaning
- a spinner with no static fallback
- a full-screen UI where a line of output would do (preference)

## Capture checklist

A new screen or a redesign gets the full set; a local change gets the states and sizes it can affect. Capture:

- text frames, with and without escapes, and image frames, at 80×24 and a large size;
- each color tier (truecolor, 256 color, 16 color and NO_COLOR), light and dark backgrounds, an ASCII locale and piped output;
- a resize, the help view, the error view and each menu or dialog open;
- a few-state setting before and after one press of its key.
