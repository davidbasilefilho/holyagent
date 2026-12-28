---
name: gui-design
description: "@catalog"
---

# GUI design

What a graphical interface adds to `common-design`, which you load with this skill. Read the reference of the platform you work on and no other, because each holds that platform's own rules, refuse list and capture checklist:

- [references/web.md](references/web.md): a website or web app, one shown in a phone's browser or a desktop shell included.
- [references/desktop.md](references/desktop.md): a native app on Windows, macOS, GNOME or another desktop, or one built with a cross-platform toolkit.
- [references/mobile.md](references/mobile.md): an iOS, iPadOS or Android app.

## Every graphical interface

- Check alignment on every capture wherever elements share an edge, a baseline or a center: stacked blocks, blocks side by side, icons with their labels, numbers in a column. An element a few pixels off its neighbors' line is a defect unless the offset is deliberate and visible as such; measure element boxes where a tool allows instead of trusting the eye.
- Draw hover and selected states inside the control's bounds: the fill and the selected indicator share the control's edge, with no border or underline outside it, and where a control has no fill at rest the indicator neither runs past it nor curves round the corners of a shape nobody sees. A progress fill never covers its border, and a tooltip keeps a gap from its control. The focus ring is the exception, offset outside by design.
- An item with actions of its own, in a menu, a bar or a panel, also opens them as a context menu: a secondary click, or a long press on touch, opens the same actions at the pointer and growing from it. The primary press still selects the item or does its main action. The menu is never the only route, since the visible control and the keyboard or the platform's accessibility actions reach the same actions. An item whose only action is already a button in view needs none, and an area with no actions of its own keeps the system's menu (text, links, images, fields).

## Captures

The platform's checklist gives the sizes and conditions. A new screen or a redesign gets all of them; a local change gets the states and sizes it can affect. Whatever the platform, capture as well:

- a control of each kind at rest, hovered where a pointer exists, selected, and selected while hovered with its tooltip showing;
- a control with few states before and after one press;
- each popover, menu, sheet and dialog open, the context menu at the pointer or the pressed item included;
- the main view with each side panel scrolled to its end;
- a keyboard-only focus traversal.
