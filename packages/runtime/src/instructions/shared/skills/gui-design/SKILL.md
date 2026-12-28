---
name: gui-design
description: "@catalog"
---

# Graphical interface design

Pair this skill with `common-design`, and read only the one platform reference your work targets:

- Web interfaces: [references/web.md](references/web.md)
- Desktop apps (Windows, macOS, GNOME): [references/desktop.md](references/desktop.md)
- Mobile apps (iOS, iPadOS, Android): [references/mobile.md](references/mobile.md)

## Shared GUI rules

- **Native fit**: never stretch a mobile layout onto a wide desktop window, and never carry one operating system's navigation patterns onto another.
- **Context menus**: items that carry their own actions expose them on secondary click or long press while primary click still runs the main action. A context menu is never the only way to reach an action—provide a visible control and keyboard or accessibility access too.
- **State geometry**: only the focus ring may draw outside a control's bounds; hover and selected states draw inside the bounds.
