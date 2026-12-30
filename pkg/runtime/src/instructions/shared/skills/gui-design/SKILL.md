---
name: gui-design
description: "@catalog"
---

# GUI design

For web, desktop and phone apps. Taste and judgment are in `common-design`; read both.

Meet each platform on its own terms: no phone layout stretched over a wide window, no navigation of one system carried to another. Numbers in the makers' guidelines change with releases, so look them up in the present pages.

## Controls

An item with actions of its own shows them on a secondary click or long press; the main click still does the main thing. That menu is never the only way: there is also a visible control and a way by keyboard.

Hover and selection draw inside the control's edges; only the focus ring goes outside. Framed buttons have about 12 px on each side of their text.

## Web

Pointer targets are at least 24 by 24 px, on touch 44 by 44 px, shapes in charts included. Lines of running text hold 65 to 75 characters. What should survive a reload or be shared is in the address.

Motion answers at once and mostly ends within 150 to 250 ms; a spring may settle longer if the person can go on. Only `transform`, `opacity` and `clip` or `mask` move, and a moving part never makes a scrollbar appear.

On pages made ahead or on the server, work out time, time zone and language in the browser after loading. A run with the browser's clock one day ahead shows the mistake.

## Desktop

- macOS: no window frame drawn by hand.
- Windows: contrast themes are not dark mode; check them separately.
- GNOME: no Quit in the main menu; shortcuts use Ctrl, never Alt or Super.

## Phones

On iOS, put no light and dark switch inside the app. Tab bars are for places, never actions. Glass goes only on controls and navigation, never on content or on glass.

On Android, content draws behind the system bars and the platform predicts the back gesture.

## Checking

Take pictures at the narrowest and widest size, light and dark, with large text, with reduced motion, and in moving states: a sheet opening, a keyboard shown, a refresh. Web widths are 375, 768, 1024, 1440 and 1920 px.

Look at the view before scrolling at 1440 by 900 px, and dense product screens at 1280 px, so a tall header does not bury the content.

Where `scripts/capture.mjs` comes with this skill, import it by absolute path instead of rewriting its Playwright code. `capture({ browser, site, folder })` takes an address or a folder and gives `open`, `cover`, `measure`, `shot`, `sheet`, `drag`, `step` and `done`. `cover(path, name)` makes the sheets of all widths and variants; `measure` finds overflow, small targets, thin text and accessibility faults.
