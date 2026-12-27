---
name: web-design
description: "@catalog"
---

# Web design

Rules for the UI and UX of pages and web apps, judged on what renders: the visual direction, the systems, the semantics and the capture floor. The skill covers UX (task flow, friction and steps) as well as UI. Its rules are rules of thumb with a boundary, not one style for every element: elements of different roles or rank need not look or behave alike when another treatment serves the task.

<!-- design-core -->

## Web rules

- Name the mode in the plan. An expressive page (marketing, editorial) is judged on point of view and composition; a task-oriented product UI is judged on familiarity and speed of use. (preference) A product UI earns familiarity: one type family, motion of about 150 to 250 ms as feedback to an action plus one short entry transition when the page loads, and a modal only as a last resort. (default)
- Every feature the brief names, motion included, is present in every variant or vision; a placeholder or a missing feature is a defect. (behavior check)

### Hero and typography

- Fill the hero with what is most distinctive about the subject, then pick the form that shows it best: a headline, an image, motion, a live demo or an interaction. The stock hero (one big figure over a small caption, a row of supporting stats, a gradient accent) needs a reason to be chosen. Treat headline and display type as a design element in its own right, not a transparent carrier for the words.
- Treat the height of an expressive page as material, and let the subject decide how to spend it: an object from the subject that travels with the scroll and arrives somewhere, a step that stays in view while its result builds beside it, sections whose heights follow what they carry, or one short dense page when that serves the reader better. It is creative when the scroll tells something true about the subject, and sensible when content and the main action stay easy to reach, scrolling keeps its normal speed and direction, and reduced motion shows the same content at rest. Symptom: every section with the same height and shape, a tall empty band, or a scroll effect that would fit any product.
- Typography is where a page gets its character. One family may carry both display and body when it suits the brief; two work if they differ plainly. Pick faces for this brief, and build a clear scale on the conventions of The Elements of Typographic Style, with weights, widths and spacing set on purpose. (preference)

### Systems, not values

- Space, type size, shadow and opacity come from small scales. For space, for example 4, 8, 12, 16, 24, 32, 48, 64 and 96, with no adjacent steps closer than about 25%. Symptom: near-identical gaps or one-off sizes in the capture. (default)
- Alignment is checked on every capture wherever elements share an edge or a baseline: for example the left and right edges of stacked blocks, the tops of blocks side by side, the text baselines and the centers of icons and labels across a row, and the right edge of the numbers in a column. An element a few pixels off its neighbors' line is a defect unless the offset is deliberate and visible as such; measure element boxes where a tool allows instead of trusting the eye. Symptom: a label, icon, badge or column header off its neighbors' line, or two blocks of one kind starting at different offsets.
- Two font weights. Hierarchy comes from weight and color before size, with at most three text colors, and holds in grayscale before color is added. (default)
- Judge the design system on its quality as well as its consistency: a palette and type with a distinctive, lively character chosen for this brief, not a safe default that reads as lifeless, and enough colors to tell the kinds of item and their states apart, which black, white and one accent seldom do. Every color on the page belongs to one set. Check it by listing the palette and comparing each color in the captures against it; a stray color outside the set is a defect. The page's ground is its largest surface and takes part in that character: a quiet texture, pattern or tone from the subject, faint enough that text reads as well as on a plain ground, instead of one flat color. (default) An ornament says something about the subject, is never the largest thing in a view and never crosses text. The product's mark does not recall another product's.
- Body text measure is 65 to 75 characters, and a line never spans a wide screen. A serif body face tolerates a somewhat longer measure but wants extra leading compared with a sans. (default)
- Set section spacing in one place and keep selector specificity flat, so a class rule and an element rule never override each other's padding or margin. Symptom: uneven or doubled gaps between sections.
- The layout holds from phone width to desktop with no horizontal scroll or clipped content. At desktop widths the layout uses the available width instead of a narrow column with large empty margins, keeps using it on a wider screen (for example 1920 px) and lets a progress bar that heads the page run its width when that reads better than a short one, and the work also fills the viewport's height: no large empty band below or around the content or inside a panel, and a product UI shows enough at once to work from, not a sparse view. Give the desktop a layout of its own, not the phone's stretched: parts side by side, controls at their own size, and the main view whole on the first screen when its content allows. Symptom: phone cards pulled wide, or a page that scrolls beside empty space. Check: at a desktop viewport (for example 1440 px), measure the main content's width against the viewport, and at 1440 by 900 where the content ends against its height; report a narrow column that leaves empty space the design does not justify, an empty band or a sparse view. In a product UI, also count what the first view shows at 1280 px wide: how much of the main object's whole range (the hours of a day, the rows of a list) and whether the main action is in view. When a tall header or a stretched scale hides most of that range while the space beside it is empty, tighten the scale and the header until most of the range shows, and keep the text of the smallest item whole at that scale.

### Actions and hierarchy

- A control with few states (two or three, such as a table's sort order, a view mode or an on/off setting) changes state directly on each press and shows the new state on itself, since a dropdown adds a step to a choice that fits one press; a sort button cycles ascending, descending and off. A dropdown is for a choice too long to cycle through, and a destructive state still goes through its confirmation.
- A frequent action sits where it is used and takes one step: a control on the item or surface it acts on, not behind a menu, a page or a confirmation it does not need; a rare or destructive action may take more. A field that takes commands or known values suggests them as the person types. Symptom: a daily action two menus deep, a confirmation on a harmless change.
- An item with actions of its own (in a dropdown menu, a bar or a panel) also opens them as a context menu: a secondary press on the item's information or on its dropdown trigger opens the same actions at the pointer, growing from it. Items of one kind have it wherever they are shown, and an item whose only action is already a button in view needs none. Only the secondary press opens it: the primary one selects the item or does its main action. It is an alternative route and never the only one, since the visible trigger and the keyboard still reach the actions, and an area with no actions of its own keeps the browser's menu (text, links, images, fields).

### Semantics and input

- Buttons act and links navigate. A control that navigates is a link and one that acts is a button. (behavior check)
- Icon-only buttons have an accessible label, and a tooltip on hover and focus where a pointer exists.
- Focus is visible on every interactive element in a keyboard traversal. An outline is never removed without a visible replacement. When using a control takes it away (Stop, Remove, Done), focus moves to what replaced it or to the nearest related control, and the view stays where the person was working. Symptom: after Stop, the next Tab starts from the top of the page.
- Hover and selected states are drawn inside the control's bounds: the fill and the selected indicator share the control's edge, with no border, ring or underline outside it, and where the control has no fill at rest the indicator neither runs past the control toward its container's ends nor curves round the corners of a shape nobody sees. A fill inside a bordered element, such as a progress fill, never covers its border. A tooltip sits clear of its control, with a gap, and never touches its edge or a border. The focus ring is the exception, an outline by design offset outside. Symptom: a border outside a hovered or selected control, a tab indicator curving at both ends over the page, a tooltip pressed against a border.
- Forms accept paste, use the input type and autofill hint that fit each field, and never block the user. (behavior check)
- After a failed submit, each error sits inline beside its field and focus moves to the first one. Capture that frame.
- A keyboard alternative to drag shows its preview, keeps it scrolled into view, and says so when a drop collides with other content. It starts on the first place where the item fits, not on a taken one. The placing mode ends, with its bar and preview, as soon as its item is placed, completed or removed. (behavior check)
- Pointer targets are at least 24 by 24 px, including shapes on charts and dials; where touch is the input (any phone width, or a coarse pointer), targets are at least 44 by 44 px, the fingertip size that Apple's guidelines and WCAG 2.5.5 set. Grow the hit area, not the drawing. (behavior check)

### Content edge cases

- The layout holds whatever the content turns out to be, with no overflow, overlap or broken part: truncation, long words, an empty state and very long content, and just as well a single item, a missing image or a longer translation.
- Where the viewport is small, a phone above all, fixed and sticky chrome (bars, trays, floating buttons) together leave most of it to content and never hide it. Symptom: a title or control under a bar or tray mid-scroll.
- State that should survive a reload or a share lives in the URL: reload and open the copied URL fresh, and the same view returns. (behavior check)
- A page generated ahead of its visit works out in the browser, after it loads, whatever depends on the visit: the clock above all, and the visitor's time zone and language. A date or time worked out while the page is generated is wrong the next day, and a framework that compares the two texts reports an error on every visit. Open the built page with the browser's clock a day ahead: the page shows that day and the console stays clean. (behavior check)

### Motion

- A page or route has a short entry transition when it loads or the route changes, for example a fade or rise of the main content over a few hundred milliseconds. It goes on every route where it makes sense: one that brings in a new main view, not a redirect, a change of filter within the same view, or a view a person reopens many times a minute, where it would only slow the task. A switch between the main views through tabs or a navigation bar is such a change: the views usually slide toward the side of the tab chosen while the bar stays still, and nothing around them jumps in height or scroll position, on a phone above all. On a route change the outgoing main content gets a short matching exit, the reverse of the entry (fading out or sinking slightly), before or as the incoming content enters, so navigation reads as one continuous move; the first load has only the entry. Both are interruptible and off under reduced motion; capture a frame partway through the load, one partway through a route change and again with reduced motion on. It is the page's one load moment: spend other unprompted motion sparingly too, since entrance animations on every section and hover effects on every card are the stock look. Feedback motion earns its place by making the change visible, and every animation can be interrupted.
- Only transform and opacity animate, plus a clip or mask that reveals a resize, never a blanket "all properties" transition and never an animated width or height. (behavior check)

### Themed browser surfaces

- Selection color, caret, scrollbars and focus rings are styled as part of the design in both themes.

## Refuse list

The brief's own words win over this list. Unless the brief asks for it, and without filling a choice the brief leaves open with one of these defaults:

- identical icon-card grids and hero metric tiles
- a card-kit page: nearly every part in a rounded panel, bordered or shadowed, one corner radius whatever an element's rank, the same faint shadow on every panel, and gradients that say nothing about the subject
- emoji as icons, gradient text, side-stripe borders, picking out one word or phrase of a headline with italics, bold or another color, and glass as decoration (preference)
- a newspaper front page (hairline rules, square corners, dense multi-column text) for a subject that is not editorial (preference)
- default-kit trimmings that show up regardless of subject: pill-shaped buttons, a trailing arrow on links and buttons, monospace captions on small data, off-black fills used in place of true black, labels shaped as a capitalized word, a dash and a fragment, and metadata strung together with dots
- a warm paper-cream ground with a high-contrast serif and a terracotta accent, which has become a generated-page signature, or a near-black ground with one lone neon or red-orange accent (preference)

## Capture checklist

`scripts/capture.mjs` in this skill's folder does the mechanical part with the project's own Playwright, on Bun and Node: it takes a page at every size and condition it is judged by, measures it, lays the captures on sheets, drags, and prints each finding once with the places that show it. Import it by its absolute path instead of writing those parts, so your script holds only the views and the actions; the example below is its whole interface, so do not open the file. Keep your script and its images in a scratch folder inside the project, since a sandbox often refuses writes anywhere else, and remove that folder before you finish. A finding can be intended, so judge it against the view. Where the project has no Playwright, work through the checklist with the browser tools you have.

```js
import { capture } from "<this skill's folder>/scripts/capture.mjs"
import { chromium } from "playwright"
const browser = await chromium.launch() // or the project's own launch helper
const look = await capture({ browser, site: "out", folder: ".scratch/png" }) // or a server's address
await look.cover("/", "home") // every size and condition: writes home.png and home-more.png
// Then your own states, on a Playwright page after its entry; a last argument takes `time` and context options.
const page = await look.open("/", 375, 812)
await look.step("move a task", async () => {
  const drop = await look.drag(page, page.getByText("Write"), page.getByText("Noon")) // by finger on a phone
  await look.shot(page, "home-drag")
  await drop()
  await look.measure(page, "home after the drop")
})
await look.sheet(["home-375", "home-drag"], "home-states") // `cover` took home-375
await page.clock.install().then(() => page.clock.fastForward(25 * 60_000)) // a timer's end, never waited out
await look.done() // prints the findings and closes the browser
```

For a new page or a redesign, the first run covers the set below; for a local change, it covers the states and sizes the change can affect. `look.cover` takes phone, tablet and desktop widths with those between and beyond them, light and dark, reduced motion on, 200% text size, the unscrolled view at a desktop viewport of 1440 by 900, a frame partway through the entry transition of a load, and the page late in the day and at night; it leaves out a condition that changes nothing, so no later pass goes back for one. Your script adds the states: a keyboard-only focus traversal, each state of the key control, the confirmation of a destructive action, a failed form submit, where the page has routes a frame partway through a route change, the main view at desktop width with each side panel scrolled to its end, each popover, menu, sheet and dialog open, a phone capture mid-scroll with the fixed chrome in place and, where something drags, a keyboard drag sequence frame with its preview showing. Add, at phone and at tablet width, the main task mid-gesture with the work object and its source both in view. Also capture a control at rest, hovered (where a pointer exists), selected, and selected while hovered with its tooltip showing, a few-state control before and after one press and, where an item has a dropdown menu, its context menu open at the pointer.
