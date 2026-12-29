---
name: tui-design
description: "@catalog"
---

# Terminal interface design

Pair this skill with `common-design`. Terminal interfaces carry the same taste as graphical ones—character and color where they belong to the subject, every mark earning its cell, solid legibility, and graceful degradation when resized, piped, or run without color.

## Layout, width, and glyphs

- Support down to `80×24` and degrade cleanly below it.
- Measure alignment and truncation by grapheme display cells, never bytes or code points (treat ambiguous width as narrow unless known, and test East Asian text, emoji sequences, and variation selectors).
- Escape or strip untrusted and pasted text so raw control sequences cannot alter colors, move the cursor, or inject commands.
- Check locale in order `LC_ALL`, `LC_CTYPE`, `LANG`: on non-UTF-8 locales, use pure ASCII throughout (never mixed glyphs), and offer an explicit ASCII override. Keep Nerd Font or private-use glyphs opt-in and never let them carry meaning alone.

## Color and theming

- Color precedence: explicit flag beats everything; next come config, environment, and TTY detection. A non-empty `NO_COLOR` strips color (keeping bold and underline) and beats `FORCE_COLOR`; empty values count as unset.
- Detect capability in order: `COLORTERM` (`truecolor` or `24bit`), `TERM` ending in `256color`, then 16 colors; `TERM=dumb` or non-TTY gets no color (note that SSH and multiplexers may drop `COLORTERM`).
- Query background with a bounded timeout and default to dark. Use color with intent rather than flooding the screen or draining it to gray (at most three semantic colors plus one accent by default).

## Streams, keys, and terminal hygiene

- Send primary output to `stdout` and messages to `stderr`. When output is not a TTY, disable animations, prompts, paging, and full-screen UI. Provide `--json` (bypassing visual formatting), `--plain`, and `--no-input`; aim for first output within 100 ms by default.
- Support `Ctrl-C` to exit, `q` to quit outside text editing, `?` for window-sized help, and `-h`/`--help`.
- Never assume alternate-screen support, and always restore the terminal on normal exit, interrupt, or crash (echo on, main screen, cursor visible).

## Captures

Inspect both text frames (with and without ANSI escapes) and rendered images at `80×24` and a large size across color tiers (`truecolor`, 256, 16, `NO_COLOR`), light and dark backgrounds, ASCII locale, piped output, resize, help view, error view, open menus or dialogs, and interactive controls before and after keypresses.
