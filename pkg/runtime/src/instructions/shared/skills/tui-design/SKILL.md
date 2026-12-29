---
name: tui-design
description: "@catalog"
---

# Terminal and CLI design

## Taste and layout

A terminal interface calls for the same taste as a graphical one: character and colour where they belong to the subject, with every mark justifying its cell. Colour carries meaning without flooding the screen or draining to gray; by default, use at most three colours with a meaning and one accent. The layout works from 80 by 24 cells and degrades cleanly below that size.

## Text and encoding

Measure width in display cells of whole graphemes, never bytes or code points, and test East Asian text and emoji sequences. Strip control sequences from external text so it cannot change colours, move the cursor, or inject commands. Determine character support from `LC_ALL`, then `LC_CTYPE`, then `LANG`. Without UTF-8, use plain ASCII everywhere rather than a mix, and provide a flag for plain ASCII as well. Use Nerd Font symbols only when the user turns them on, and never rely on them alone to carry meaning.

## Colour

Colour follows a clear precedence: a flag overrides everything, followed by settings, environment, and whether output is a terminal. A non-empty `NO_COLOR` removes colour while keeping bold and underline, and overrides `FORCE_COLOR`; an empty value counts as unset. Check `COLORTERM`, then `TERM`, for how many colours are supported; `TERM=dumb` and pipes get none. Query the background colour with a short time limit, and assume dark if there is no answer.

## Streams, controls, and exit

Write results to `stdout` and messages to `stderr`. Without a terminal, omit animation, prompts, pagers, and full-screen mode. Support `--json`, `--plain`, and `--no-input`, and produce the first output within 100 ms. `Ctrl-C` exits the program, `q` exits except while typing, `?` shows help that fits the window, and `-h` and `--help` work. However the program ends, including on a crash, restore the terminal to its prior state: echo on, main screen, and cursor visible.

## Verification

Judge the interface from captured frames as both text and images. Check it at 80 by 24 and at a large size, across all colour levels, on light and dark backgrounds, in ASCII mode, when piped, when resized, and with help, an error, and a menu open.
