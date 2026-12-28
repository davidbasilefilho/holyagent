# Desktop GUI design

Verify current vendor guidelines before relying on platform numbers that a release may have changed.

## Windows

- Standard controls 40×40 epx (compact 32×32 epx), aligned to a 4 epx grid with 8 epx gaps between buttons.
- Title bar 32 px high: empty space drags, right-click opens the system menu, double-click toggles maximize, inactive windows dim, and caption buttons remain visible on the right.
- Keys: `Ctrl+<letter>` for accelerators, `Alt+<letter>` for access keys, `F6` / `Shift+F6` to cycle panes.
- Use Mica for windows and acrylic only for transient surfaces. Contrast themes are separate from dark mode and need their own captures.

## macOS

- Default control size 28×28 pt (minimum 20×20 pt); default text 13 pt (minimum 10 pt) using system font roles rather than dynamic text sizing.
- Menu bar order: App, File, Edit, Format, View, app menus, Window, Help; dim unavailable items instead of hiding them.
- Put Settings in the App menu under `Cmd+,`, not as a toolbar button. Support Full Keyboard Access, and never draw custom window chrome.

## GNOME

- Minimum window size 1024×600 (360×294 when phone-capable).
- Primary menu at the end of the header bar holds Preferences, Keyboard Shortcuts, Help, and About—no Quit or Close.
- Shortcuts use `Ctrl` (and `Shift+Ctrl` to reverse), never `Alt` (access keys) or `Super` (system); `F10` opens the menu and `Esc` closes transient views.
- Default to light and follow the system; if an in-app switch exists, offer light, dark, and system.

## Captures

Capture narrow, default, and wide window sizes across light, dark, and high-contrast themes, plus 150% or 200% text scaling where supported and an inactive window state.
