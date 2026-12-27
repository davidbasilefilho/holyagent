---
name: tui-design
description: "@catalog"
---

# Terminal UI design

Rules for the UI and UX of full-screen terminal apps and line-based tools, judged on text frames and image frames. The skill covers UX (task flow, friction and steps) as well as UI. Its rules are rules of thumb with a boundary, not one style for every element: elements of different roles or rank need not look or behave alike when another treatment serves the task. Terminal behavior that no still shows is a behavior check that <!-- holyagent-only -->Worker.operations runs<!-- /holyagent-only --><!-- standalone-only -->you run<!-- /standalone-only --> in a terminal session by interrupting and killing the app.

<!-- design-core -->

## Terminal rules

### Layout follows the work

- Let the job choose the layout, for example a list or table with a detail view, one focused form, a log or stream, or a dashboard.
- The layout meets an 80×24 floor and degrades gracefully below it, with no tearing or lost input.
- Run a clutter audit before adding anything that is not content or a control, such as a border or a panel. Borders are rare and use real box-drawing characters: heavy for the focused pane, light for the rest.
- Alignment is checked on every text frame by display cell, along every edge that elements share: for example a header sits over its column, labels start at one left edge, numbers share one right edge or decimal column, and the tops of side-by-side panes match.
- A cell of offset is a defect unless it is deliberate and visible as such. Measure on the frame, counting wide glyphs at their cell width. Symptom: a column header off its column, two rows of one kind starting at different cells.

### Input and focus

- One element owns input at a time, and the focused one is visibly marked.
- A setting with few states (two or three, such as a sort order, a view mode or an on/off option) changes state directly on each press of its key and shows the new state on the item, so a choice that fits one press takes no picker. A picker is for a choice too long to cycle through, and a destructive state still goes through its confirmation.
- A frequent action has its own key, shown in the key bar or the help, and takes one step, not behind a menu or a confirmation it does not need; a rare or destructive action may take more. Symptom: a daily action two menus deep, a confirmation on a harmless change.
- Ctrl-C always exits, `q` quits where nothing is being edited, `?` shows help sized to the window, and `-h` or `--help` works. (behavior check)
- Pasted text is text, never commands. (behavior check)
- A resize reflows every screen. Capture before and after.

### State

- A slow reply never overwrites a newer one. (behavior check)
- Selection stays on the same item whenever the list changes under it, for example when it reloads or re-sorts. (behavior check)
- Durable errors stay retrievable in a log or status view, not only in a toast that vanishes.
- Log lines never tear through the drawn screen.

### Terminal hygiene

- After the app exits, is interrupted or crashes, the shell works normally: echo on, the main screen back, the cursor visible. (behavior check)
- Untrusted text never changes colors or moves the cursor. (behavior check)
- Do not assume alternate-screen support; an inline mode is valid.

### Width and glyphs

- Measure and truncate by grapheme cells, never bytes or code points. Test real text with East Asian, emoji sequences and variation selectors; treat ambiguous width as narrow unless known.
- Read the locale (LC_ALL, then LC_CTYPE, then LANG). When it is not UTF-8, the whole glyph set is ASCII, never a mix, and an ASCII override always exists. (behavior check)
- Nerd Font glyphs are opt-in, and a private-use glyph is never the only carrier of meaning, so in a terminal an icon joins its word instead of replacing it.

### Color

- Precedence is flag, then config, then environment, then TTY detection. A non-empty NO_COLOR removes added color but keeps bold and underline; FORCE_COLOR forces color; empty variables count as unset. When both are set NO_COLOR wins, an accessibility choice this skill makes because its sources disagree; an explicit flag beats both. (behavior check)
- Capability tier: COLORTERM of truecolor or 24bit, then a TERM ending in 256color, then 16 colors; TERM=dumb or no TTY gets none. COLORTERM is a hint that SSH and multiplexers lose. (behavior check)
- Detect a light or dark background with a bounded query and default to dark.
- At most three semantic colors plus one accent. (default)
- Status colors pair with text or a shape. Both light and dark backgrounds stay legible.

### Piped and scripted output

- Primary output goes to stdout and messages to stderr. With no TTY there is no animation, prompt or full-screen UI. (behavior check)
- Offer `--json`, `--plain` and `--no-input`, with JSON bypassing all formatting; page only on a TTY. (behavior check)
- First output appears within 100 ms. (default) (behavior check)

### Accessibility

- A linear, line-based mode exists: no decorative boxes, no redraw of unchanged content, static progress text instead of spinners, tables as "Header: value" lines, results left in scrollback.
- A reduced-motion switch exists. Independently updating content sits in a scrolling region instead of repainting the screen.
- A link label is followed by its full URL.

## Refuse list

Unless the brief asks for it, avoid:

- boxes around everything, or nested borders
- emoji or private-use glyphs as the only meaning
- a spinner with no static fallback
- color as the only status signal
- a full-screen UI where a line of output would do (preference)

## Capture checklist

For a new screen or a redesign, capture the full set below; for a local change, capture the states and sizes it can affect.

Capture text frames (with and without escapes) and image frames at 80×24 and a large size. Vary:

- the color tier: truecolor, 256 color, 16 color and NO_COLOR;
- light and dark backgrounds;
- an ASCII locale;
- piped output.

Also capture a resize, the help view, the error view, each menu or dialog open and a few-state setting before and after one press of its key. <!-- H6 -->
