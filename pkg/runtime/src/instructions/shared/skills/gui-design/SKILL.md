---
name: gui-design
description: "@catalog"
---

# GUI design

Use this skill together with `common-design` for web, desktop, and phone apps. Meet each platform on its own terms: do not stretch a phone layout across a wide window, and do not carry one system's navigation to another. Numbers in platform guidelines change with releases, so look them up on the makers' current pages.

## Controls and states

An item with its own actions shows them on a secondary click or a long press, while the main click still performs the main action. That menu is never the only way; also provide a visible control and a keyboard path.

Hover and selection draw inside a control's edges, and only the focus ring goes outside. Framed buttons have about 12 px of space on each side of their text.

## Web

Pointer targets are at least 24 by 24 px, and touch targets are at least 44 by 44 px, shapes in charts included. Keep running text to 65 to 75 characters per line. Keep motion between 150 and 250 ms, animating only `transform`, `opacity`, and `clip` or `mask`. Anything that should survive a reload or be shared belongs in the address.

On pages built ahead of time or on the server, work out time, time zone, and language in the browser after loading; a run with the browser's clock one day ahead shows the mistake. Check the view before scrolling at 1440 by 900 px, and dense product screens at 1280 px, so a tall header does not bury the content.

## Desktop and phones

On macOS, do not draw window frames by hand. On Windows, contrast themes are distinct from dark mode and need a separate check. On GNOME, the main menu has no Quit item, and shortcuts use Ctrl, never Alt or Super.

On iOS, omit any in-app switch for light and dark mode, use tab bars only for places and never for actions, and apply glass only to controls and navigation, never to content and never on glass. On Android, draw content behind the system bars and let the platform predict the back gesture.

## Visual checks

Capture views at the narrowest and widest sizes, in light and dark modes, with large text, with reduced motion, and in moving states such as a sheet opening, a keyboard shown, or a refresh. On the web, check widths of 375, 768, 1024, 1440, and 1920 px.

Where `scripts/capture.mjs` comes with this skill, import it by its absolute path instead of writing the same Playwright code again. `capture({ browser, site, folder })` takes an address or a folder and returns `open`, `cover`, `measure`, `shot`, `sheet`, `drag`, `step`, and `done`. `cover(path, name)` makes sheets across all widths and variants, and `measure` finds overflow, small targets, thin text, and accessibility faults.
