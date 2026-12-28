# Web

- Name the mode in the plan. An expressive page (marketing, editorial) is judged on point of view and composition; a product UI on familiarity and speed of use. A product UI keeps one type family, motion of about 150 to 250 ms as feedback plus one short entry when the page loads, and a modal only as a last resort. (default)
- Every feature the brief names, motion included, is present in every variant or vision; a placeholder is a defect. (behavior check)

## Look

- Fill the hero with what is most distinctive about the subject, in the form that shows it best: a headline, an image, a live demo, an interaction. The stock hero (one big figure over a small caption, a row of stats, a gradient accent) needs a reason to be chosen.
- Treat the height of an expressive page as material: an object that travels with the scroll and arrives somewhere, a step that stays in view while its result builds, sections whose heights follow what they carry, or one short dense page. It is creative when the scroll tells something true about the subject, and sensible when content and the main action stay easy to reach, scrolling keeps its normal speed and direction, and reduced motion shows the same content at rest.
- Typography is where a page gets its character: pick faces for this brief, two only when they differ plainly. (preference) Hierarchy comes from weight and color before size, with two weights and at most three text colors, and holds in grayscale. Body text runs 65 to 75 characters a line. (default)
- Judge the design system on its quality as well as its consistency: a palette and type with a lively character chosen for this brief, not a safe default that reads as lifeless. List the palette and compare each color in the captures with it; a stray color is a defect. The page's ground is its largest surface and takes part: a quiet texture, pattern or tone from the subject, faint enough that text reads as well as on a plain one. (default) An ornament says something about the subject, is never the largest thing in a view and never crosses text, and the product's mark does not recall another product's.
- Selection color, caret, scrollbars and focus rings are styled as part of the design in both themes.

## Sizes and content

- The layout holds from phone width to desktop with no horizontal scroll or clipped content, whatever the content turns out to be: long words, an empty state, a single item, a missing image, a longer translation.
- The desktop has a layout of its own, not the phone's stretched: parts side by side, controls at their own size, and the main view whole on the first screen when its content allows. It uses the width, on a 1920 px screen too, and fills the height, with no large empty band and enough shown at once to work from. Check at 1440 by 900: measure the main content's width and where it ends, and report a narrow column, an empty band or a sparse view the design does not justify. In a product UI, also count at 1280 px how much of the main object's whole range (the hours of a day, the rows of a list) the first view shows; when a tall header or a stretched scale hides most of it, tighten them until most shows, with the smallest item's text whole.
- Where the viewport is small, fixed and sticky chrome (bars, trays, floating buttons) together leave most of it to content and never hide it.
- Set section spacing in one place and keep selector specificity flat, so a class rule and an element rule never override each other's padding or margin.

## Input

- Buttons act and links navigate. (behavior check)
- Focus is visible on every interactive element. When using a control takes it away (Stop, Remove, Done), focus moves to what replaced it or to the nearest related control, and the view stays where the person was working.
- Forms accept paste, use the input type and autofill hint that fit each field, and never block the user. (behavior check) After a failed submit, each error sits beside its field and focus moves to the first one. A field that takes commands or known values suggests them as the person types, and a command field shows the key that opens it as a key.
- A keyboard alternative to drag shows its preview, keeps it scrolled into view, and says so when a drop collides with other content. It starts on the first place where the item fits, and the placing mode ends, with its bar and preview, as soon as the item is placed, completed or removed. (behavior check)
- Pointer targets are at least 24 by 24 px, shapes on charts and dials included, and at least 44 by 44 px where touch is the input (any phone width, or a coarse pointer), the fingertip size that Apple's guidelines and WCAG 2.5.5 set. Grow the hit area, not the drawing. (behavior check)

## State and time

- State that should survive a reload or a share lives in the URL: the copied URL, opened fresh, returns the same view. (behavior check)
- A page generated ahead of its visit works out in the browser, after it loads, whatever depends on the visit: the clock above all, the time zone and the language. A date worked out while the page is generated is wrong the next day, and a framework that compares the two texts reports an error on every visit. Open the built page with the browser's clock a day ahead: it shows that day and the console stays clean. (behavior check)

## Motion

- The main content has a short entry when the page loads or a route brings in a new main view, for example a fade or rise over a few hundred milliseconds, and on a route change the outgoing content leaves by its reverse. A switch between main views through tabs or a navigation bar slides them toward the side of the tab chosen while the bar stays still and nothing around them jumps. A redirect, a filter within the same view and a view reopened many times a minute get none, because it would only slow the task. It is the page's one load moment: entrance animations on every section and hover effects on every card are the stock look.
- Every animation can be interrupted, and only transform and opacity animate, plus a clip or mask that reveals a resize. (behavior check)

## Refuse list

Unless the brief asks for it, and without filling a choice the brief leaves open with one of these defaults:

- identical icon-card grids and hero metric tiles
- a card-kit page: nearly every part in a rounded panel, bordered or shadowed, one corner radius whatever an element's rank, the same faint shadow on every panel, and gradients that say nothing about the subject
- emoji as icons, gradient text, side-stripe borders, picking out one word or phrase of a headline with italics, bold or another color, and glass as decoration (preference)
- a newspaper front page (hairline rules, square corners, dense multi-column text) for a subject that is not editorial (preference)
- default-kit trimmings that show up regardless of subject: pill-shaped buttons, a trailing arrow on links and buttons, monospace captions on small data, off-black fills used in place of true black, labels shaped as a capitalized word, a dash and a fragment, and metadata strung together with dots
- a warm paper-cream ground with a high-contrast serif and a terracotta accent, which has become a generated-page signature, or a near-black ground with one lone neon or red-orange accent (preference)

## Capture checklist

`scripts/capture.mjs` in the folder of `gui-design` does the mechanical part with the project's own Playwright, on Bun and Node: it takes a page at every size and condition it is judged by, measures it, lays the captures on sheets, drags, and prints each finding once with the places that show it. Import it by its absolute path instead of writing those parts, so your script holds only the views and the actions; the example below is its whole interface, so do not open the file. Keep your script and its images in a scratch folder inside the project, since a sandbox often refuses writes anywhere else, and remove that folder before you finish. A finding can be intended, so judge it against the view. Where the project has no Playwright, work through the checklist with the browser tools you have.

```js
import { capture } from "<the gui-design folder>/scripts/capture.mjs"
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

`look.cover` takes phone, tablet and desktop widths with those between and beyond them, light and dark, reduced motion, 200% text size, the unscrolled view at 1440 by 900, a frame partway through the entry of a load, and the page late in the day and at night; it leaves out a condition that changes nothing, so no later pass goes back for one. Your script adds the states: where the page has routes, a frame partway through a route change; the confirmation of a destructive action; a failed form submit; a phone capture mid-scroll with the fixed chrome in place; and, at phone and at tablet width, the main task mid-gesture with the work object and its source both in view. Where something drags, add a frame of the keyboard drag with its preview showing.
