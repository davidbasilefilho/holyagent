# Mobile GUI design

Verify current vendor guidelines before relying on platform numbers that an OS release may have changed.

## iOS and iPadOS

- Touch targets 44×44 pt standard (28×28 pt minimum for dense controls); roughly 12 pt padding around bezeled controls and 24 pt around unbezeled ones.
- Use system text styles (17 pt default, 11 pt minimum, no light weights) scaling to at least 200%, including custom fonts. Do not add an in-app light/dark switch; 7:1 contrast on small text is a `(preference)`.
- Tab bars hold top-level sections only (never actions), with single-word labels, never hidden or disabled and never overflowing into "More". Keep a visible Back button; keep iPad sidebars at two levels or fewer.
- Sheets place Cancel leading and Done trailing (never Cancel, Done, and Back together) and confirm before swipe-dismissing unsaved changes.
- On iOS 26+ Liquid Glass: apply glass to the control and navigation layer only (never content), never stack glass on glass, use the regular variant (clear only over rich media), and keep corners concentric (`inner radius = outer radius - padding`). Check current iOS 27+ guidance where relevant.

## Android

- Window size classes (dp): width compact `< 600`, medium `600–839`, expanded `840–1199`, large `1200–1599`, extra-large `>= 1600`; height compact `< 480`, medium `480–899`, expanded `>= 900`.
- Primary navigation follows width class: navigation bar on compact, bar or rail on medium, rail (preferring expanded rail over drawer) on expanded and above.
- Touch targets at least 48×48 dp with at least 8 dp spacing; pointer targets at least 44 dp.
- Support Android 15+ edge-to-edge rendering (draw behind system bars, inset interactive content, add scrims under scrolled bars) and predictive back through platform back handling. Check standard, medium, and high contrast in both light and dark themes.

## Captures

Capture at least compact and one wider size class across light and dark themes, largest standard and accessibility text sizes, and reduced motion (plus increased contrast on iOS), alongside active states such as refresh in progress, sheet or back transitions, and an open keyboard. Capture both platforms when the app targets both.
