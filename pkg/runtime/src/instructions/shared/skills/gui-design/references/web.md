# Web GUI design

## Targets, layout, and motion

- **Targets**: pointer targets at least 24×24 px (including interactive shapes on charts and dials); touch targets on phone widths or coarse pointers at least 44×44 px.
- **Defaults**: body line length 65–75 characters; product UI motion 150–250 ms. Animate only `transform`, `opacity`, and resize-revealing `clip` or `mask`.
- **URL and hydration**: keep state that should survive reload or sharing in the URL. On pre-generated or server-rendered pages, compute clock, timezone, and language on the client after load and test with the browser clock shifted a day ahead to catch hydration mismatches.
- **Layout check**: verify the unscrolled view at 1440×900 and product UI density at 1280 px so tall headers or cramped columns do not bury content, and check 200% text scaling alongside 375, 768, 1024, 1440, and 1920 px viewports.

## Automated capture helper

Where `scripts/capture.mjs` ships alongside this skill, import it by its absolute path instead of rewriting Playwright boilerplate. Keep your scratch runner and captured images inside the project folder (sandboxes often block writes outside it) and delete the scratch folder before finishing.

Its `capture({ browser, site, folder })` helper accepts an `http(s)` URL or local static directory and exposes `{ open, cover, measure, shot, sheet, drag, step, done }`:

- `cover(path, name)` builds the primary contact sheet (`375×812`, `768×1024`, `1280×800`, phones at 1×, wider views at 0.5×, max 1200×840 px) and a secondary sheet covering `560×800`, `1024×768`, `1440×900`, `1920×1080`, entry settling, dark scheme, reduced motion, 200% text at desktop and phone widths, and late/night local clocks (dropping variants that produce no visual change).
- `open()` waits for `load` and `document.fonts.ready`, logs console and page errors, verifies reduced motion suppresses animations over 50 ms, and settles finite animations.
- `measure` / inspection flags horizontal overflow, undersized pointer/touch targets, thin small text (`fontWeight < 400` under 40 px), cramped button padding (`< 12` px), bare bottom-border inputs, buttons without transitions, occluded controls, oversized empty vertical bands, missing context menus on actionable rows, and `axe-core` accessibility violations when installed, and reports filled or bordered box counts (including nested boxes) as facts for review.
- `drag(page, from, to)` exercises touch drag via CDP when touch is active and mouse drag otherwise.
