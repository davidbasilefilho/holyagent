---
name: desktop-design
description: "@catalog"
---

# Desktop design

Rules for the UI and UX of desktop apps, judged on what renders. The skill covers UX (task flow, friction and steps) as well as UI. Its rules are rules of thumb with a boundary, not one style for every element: elements of different roles or rank need not look or behave alike when another treatment serves the task. Apply the shared part and the section of each platform the app ships on; never carry one platform's conventions to another, and keep the native window chrome in every capture.

<!-- design-core -->

## Shared desktop rules

- Design to the window, not the screen, and reflow smoothly at every width. Symptom: clipped or stranded content when the window narrows.
- Everything the pointer can do, the keyboard can do. Tab order follows visual order, arrows move inside composite controls, and a custom focusable element shows a visible focus indicator. (behavior check)
- Shortcuts are discoverable in menus and tooltips.
- The app follows the system light or dark theme, accent color, text scale and high-contrast mode. A hard-coded color that breaks high contrast is a defect.
- Desktop is denser than mobile, but frequent or high-consequence targets get more room.
- Settings are few, have good defaults, apply immediately and do not duplicate system options.
- Hover and selected states are drawn inside the control's bounds: the fill and the selected indicator share the control's edge, with no border, ring or underline outside it. Where the control has no fill at rest, the indicator neither runs past the control toward its container's ends nor curves round the corners of a shape nobody sees. A fill inside a bordered element, such as a progress fill, never covers its border. Symptom: a border outside a hovered or selected toolbar button, a sidebar indicator curving at both ends over the window.
- A tooltip sits clear of its control, with a gap, and never touches its edge or a border. The focus indicator is the exception to the bounds rule: an outline by design, offset outside.
- Alignment is checked on every capture wherever elements share an edge or a baseline, in the toolbar and title bar as much as the content: for example the left and right edges of stacked blocks, the tops of side-by-side panes, and the text baselines and the centers of icons and labels across a row.
- An element a few pixels off its neighbors' line is a defect unless the offset is deliberate and visible as such. Measure element boxes where a tool allows instead of trusting the eye.
- A control with few states (two or three, such as a table's sort order, a view mode or an on/off setting) changes state directly on each activation and shows the new state on itself, so a choice that fits one click takes no dropdown. A dropdown is for a choice too long to cycle through, and a destructive state still goes through its confirmation.
- A frequent action sits where it is used and takes one step: a control or shortcut on the item or surface it acts on, not behind a menu, a dialog or a confirmation it does not need; a rare or destructive action may take more.
- An item with actions of its own, wherever they are shown (a dropdown menu, a toolbar, a side panel), also opens them as a context menu, unless its only action is a button already in view: a secondary click on the item's information or on its dropdown trigger opens the same actions at the pointer, growing from it.
- The context menu is an alternative route and never the only one: the visible trigger, the platform's keyboard route to a context menu and the menu bar still reach the actions, and an area with no actions of its own keeps the system menu (text, fields).

## Windows

- Standard controls align to 40×40 epx and compact ones to 32×32 epx, on a 4 epx grid, with 8 epx between buttons.
- The title bar is 32 px high. Empty space drags the window, right-click shows the system menu, and double-click toggles maximize. (behavior check)
- Caption buttons sit at the right and stay fully visible, so the title truncates first. The bar dims when the window is inactive. Capture both.
- Direct manipulation comes first, then a command bar, and a menu bar for complex apps. Context menus hold secondary commands.
- Accelerators are Ctrl plus a letter and access keys are Alt plus a letter; F6 and Shift+F6 cycle the panes. (behavior check)
- Use the system font and its ramp, sentence case, semibold instead of bold, and no italics. The accent marks emphasis and state, sparingly.
- Mica is for windows and acrylic only for transient surfaces. Contrast themes are not dark mode and are captured on their own.

## macOS

- System window frames and controls, never custom chrome. Default control size is 28×28 pt with 20×20 pt as the minimum.
- Text is 13 pt by default with 10 pt as the minimum. There is no dynamic text size, so use the system font roles.
- The menu bar keeps the standard order: App, File, Edit, Format, View, the app's own menus, Window, Help. Unavailable items are dimmed, not hidden.
- Settings lives in the app menu and opens with Cmd+comma; the toolbar has no settings button. Standard shortcuts keep their meaning, and one is reused only when its standard action does not exist in the app. Full Keyboard Access works. (behavior check)
- Toolbars are customizable and monochrome over colorful content, with short titles that are never the app name.
- Sheets are modal; a long task gets a window. Glass belongs to the control layer, and content uses standard materials with vibrancy.

## GNOME

- The header bar puts main actions at the start, the title or view switcher in the center and menus at the end. Controls are few, flat icon buttons with tooltips, and drag space always remains.
- The primary menu sits at the end of the header bar and holds Preferences, Keyboard Shortcuts, Help and About, with no Quit or Close item.
- Shortcuts use Ctrl, and Shift+Ctrl reverses; never Alt (access keys) or Super (system). F10 opens the menu and Esc closes transient views. (behavior check)
- Design from the narrowest size up. Support at least 1024×600, and down to 360×294 for phone-capable apps. Content width is capped in large windows.
- Use the system font and text styles, with no italics, no all caps and no text over images.
- Default to light and follow the system preference; offer light, dark and system when an in-app choice exists, and never hard-code an accent the system provides.
- Settings use boxed lists with one control per row, two at most.

## Refuse list

Unless the brief asks for it, avoid:

- custom window chrome or caption buttons
- one platform's menu bar, shortcuts or settings placement on another
- a hamburger menu that holds the primary commands of a desktop app
- hard-coded colors that ignore the system theme and high contrast
- a mobile layout stretched across a wide window
- a framed panel around every group, setting or empty view

## Capture checklist

For a new window or a redesign, capture the full set below; for a local change, capture the states and sizes it can affect.

Capture narrow, default and wide window widths. At each width capture:

- light, dark and high contrast;
- 150% or 200% text scale, where the platform has a text scale.

Also capture a keyboard-only focus traversal, each menu, popover, sheet and dialog open, the main view with each side pane scrolled to its end, an inactive window, a control at rest, hovered, selected and selected while hovered with its tooltip showing, a few-state control before and after one activation and, where an item has a dropdown menu, its context menu open at the pointer. Show the native window chrome in every capture. <!-- K7 -->
