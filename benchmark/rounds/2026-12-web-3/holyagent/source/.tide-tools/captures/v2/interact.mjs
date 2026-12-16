// Interaction run for vision 2: pointer drag, keyboard placement, dialogs, timer and weekly review.
//   bash .tide-tools/locked.sh node .tide-tools/captures/v2/interact.mjs
// Writes screenshots next to this file and prints PASS or FAIL for every check, then every console
// problem, remote request and horizontal page scroll that the pages collected.
import { closeBrowser, openPage } from "../../shoot.mjs"

const DIR = new URL(".", import.meta.url).pathname
const ROUTE = "/vision/2/"
const results = []
const allProblems = []

function check(ok, label, detail = "") {
  results.push(ok)
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` | ${detail}` : ""}`)
}

async function shot(page, name, options = {}) {
  await page.screenshot({ path: `${DIR}${name}.png`, ...options })
}

async function noPageScroll(page, label) {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  check(!wide, `no horizontal page scroll: ${label}`)
}

function parts(page) {
  return {
    scroller: page.getByRole("region", { name: /Today's timeline/ }),
    shelf: page.locator('section[aria-labelledby="shelf-heading"]'),
    focus: page.locator('section[aria-labelledby="focus-heading"]'),
    bar: page.getByRole("group", { name: "Selected task" }),
    live: page.locator("output[aria-live=polite]"),
  }
}

const block = (p, title) => p.scroller.getByRole("button", { name: new RegExp(`^${title}`) })
const chip = (p, title) => p.shelf.getByRole("button", { name: new RegExp(`^${title}`) })
const liveText = async (p) => ((await p.live.textContent()) ?? "").trim()

/** The page point over the band for a block of `minutes` that should start at `start`. */
async function bandPoint(page, start, minutes, anchor) {
  return page.evaluate(
    ([s, m, a]) => {
      const el = document.querySelector('section[aria-label^="Today"]')
      const rect = el.getBoundingClientRect()
      const x = rect.left + (s - 360) * 3 - el.scrollLeft + (a ?? (m * 3) / 2)
      return { x, y: rect.top + 36 + 68 }
    },
    [start, minutes, anchor],
  )
}

async function center(locator) {
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Drags with the mouse: press on `from`, move to `to` in steps, run `mid`, release. */
async function pointerDrag(page, from, to, mid) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 8, from.y - 8, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 18 })
  await page.waitForTimeout(220)
  if (mid) await mid()
  await page.mouse.up()
  await page.waitForTimeout(450)
}

async function runDesktop() {
  const { page, problems, close } = await openPage(ROUTE, { width: 1280, height: 800 })
  const p = parts(page)
  await page.waitForTimeout(500)
  await shot(page, "start-1280-viewport")

  // 1. The example content is there.
  check((await p.scroller.getByRole("button").count()) === 4, "four example blocks on the timeline")
  check((await p.shelf.getByRole("listitem").count()) === 4, "four chips on the shelf")

  // 2. Pointer drag from the shelf to the band; the preview snaps to 15 minutes.
  const invoices = chip(p, "Send November invoices")
  const target = await bandPoint(page, 11 * 60 + 7, 30)
  await pointerDrag(page, await center(invoices), target, async () => {
    await shot(page, "drag-mid-1280", { animations: "allow" })
    const status = await page.locator("p[aria-hidden=true]").filter({ hasText: /AM|PM/ }).allTextContents()
    check(status.some((t) => /11:00 to 11:30 AM/.test(t)), "preview snaps to 15 minutes", status.join(" / "))
  })
  const placed = await block(p, "Send November invoices").getAttribute("aria-label")
  check(/11:00 to 11:30 AM/.test(placed ?? ""), "drop schedules the task at the snapped time", placed ?? "")
  check(/scheduled for 11:00 to 11:30 AM/.test(await liveText(p)), "drop is announced", await liveText(p))
  check((await p.shelf.getByRole("listitem").count()) === 3, "chip left the shelf")

  // 3. A drop over another task is flagged and lands on the nearest free slot.
  const reading = chip(p, "Read the caching paper")
  const over = await bandPoint(page, 10 * 60, 60)
  await pointerDrag(page, await center(reading), over, async () => {
    const status = await page.locator("p[aria-hidden=true]").filter({ hasText: /overlaps/ }).allTextContents()
    await shot(page, "drag-overlap-1280")
    check(status.length > 0, "overlap is called out in the preview", status.join(" / "))
  })
  const shifted = await block(p, "Read the caching paper").getAttribute("aria-label")
  check(/to/.test(shifted ?? "") && !/10:00 to 11:00 AM/.test(shifted ?? ""), "overlapping drop moves clear", shifted ?? "")
  check(/moved clear/.test(await liveText(p)), "shift is announced", await liveText(p))

  // 4. Moving a block, then dropping a block back on the shelf.
  // The target is off screen, so the drag holds at the right edge until the band has scrolled there.
  const run = block(p, "Run along the river")
  const runBox = await run.boundingBox()
  const runBefore = await run.getAttribute("aria-label")
  const bandBox = await p.scroller.boundingBox()
  await page.mouse.move(runBox.x + 50, runBox.y + 50)
  await page.mouse.down()
  await page.mouse.move(runBox.x + 60, runBox.y + 40, { steps: 3 })
  await page.mouse.move(bandBox.x + bandBox.width - 20, bandBox.y + 100, { steps: 12 })
  const scrollBefore = await p.scroller.evaluate((el) => el.scrollLeft)
  await page.waitForTimeout(1500)
  const scrollAfter = await p.scroller.evaluate((el) => el.scrollLeft)
  check(scrollAfter > scrollBefore + 300, "dragging at the edge scrolls the band", `${scrollBefore} to ${scrollAfter}`)
  const toLater = await bandPoint(page, 18 * 60, 45, 50)
  await page.mouse.move(toLater.x, toLater.y, { steps: 14 })
  await page.waitForTimeout(250)
  await shot(page, "drag-autoscrolled-1280")
  await page.mouse.up()
  await page.waitForTimeout(500)
  const runAfter = await block(p, "Run along the river").getAttribute("aria-label")
  check(runBefore !== runAfter && /6:00 to 6:45 PM/.test(runAfter ?? ""), "dragging a block moves it", runAfter ?? "")
  await page.evaluate(() => window.scrollTo(0, 0))
  await p.scroller.evaluate((el) => {
    const target = el.querySelector('[data-task-id="t-lunch-run"]')
    el.scrollLeft = target.parentElement.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft - 200
  })
  await page.waitForTimeout(300)
  const visible = await block(p, "Run along the river").boundingBox()
  const shelfBox = await p.shelf.boundingBox()
  await pointerDrag(
    page,
    { x: visible.x + 50, y: visible.y + 50 },
    { x: shelfBox.x + shelfBox.width / 2, y: Math.min(shelfBox.y + 140, 700) },
    async () => shot(page, "drag-to-shelf-1280"),
  )
  check((await chip(p, "Run along the river").count()) === 1, "dropping a block on the shelf unschedules it")
  check(/back on the shelf/.test(await liveText(p)), "unschedule is announced", await liveText(p))

  // 5. Keyboard placement with a preview, overlap warning and announcements.
  await p.scroller.evaluate((el) => {
    el.scrollLeft = 516
  })
  await page.evaluate(() => window.scrollTo(0, 0))
  await chip(p, "Book the dentist").focus()
  await page.keyboard.press("Enter")
  await page.waitForTimeout(450)
  await shot(page, "keyboard-drag-1280")
  check(await page.getByText(/^Placing Book the dentist/).isVisible(), "Enter picks a chip up and shows the placing bar")
  check(/Picked up Book the dentist/.test(await liveText(p)), "pick-up is announced", await liveText(p))
  let announced = ""
  for (let i = 0; i < 40 && !/overlaps/.test(announced); i += 1) {
    await page.keyboard.press("ArrowRight")
    announced = await liveText(p)
  }
  await page.waitForTimeout(400)
  await shot(page, "keyboard-overlap-1280")
  check(/overlaps/.test(announced), "keyboard preview announces an overlap", announced)
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Shift+ArrowRight")
  check(/\d/.test(await liveText(p)), "arrow keys announce each step", await liveText(p))
  await page.keyboard.press("Enter")
  await page.waitForTimeout(500)
  check((await block(p, "Book the dentist").count()) === 1, "Enter places the task from the keyboard")
  check(
    await page.evaluate(() => document.activeElement?.getAttribute("data-task-id") === "t-dentist"),
    "focus returns to the placed block",
  )
  await block(p, "Book the dentist").focus()
  await page.keyboard.press("Enter")
  await page.waitForTimeout(300)
  await page.keyboard.press("ArrowDown")
  check(/Over the shelf/.test(await liveText(p)), "Down arrow sends a block to the shelf preview", await liveText(p))
  await page.keyboard.press("Escape")
  await page.waitForTimeout(300)
  check(/Cancelled/.test(await liveText(p)), "Escape cancels", await liveText(p))
  check((await block(p, "Book the dentist").count()) === 1, "cancel leaves the block where it was")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(300)
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(400)
  check((await chip(p, "Book the dentist").count()) === 1, "keyboard can put a block back on the shelf")

  // 6. Complete, edit, add and remove.
  await block(p, "Run along the river").count()
  await block(p, "Design review with Mara").click()
  await p.bar.getByText("Done", { exact: true }).click()
  await page.waitForTimeout(200)
  check(
    (await p.bar.getByRole("checkbox").getAttribute("aria-checked")) === "true",
    "the Done checkbox completes a task",
  )
  check(/marked done/.test(await liveText(p)), "completion is announced", await liveText(p))
  await shot(page, "selected-done-1280")
  await p.bar.getByText("Done", { exact: true }).click()

  await block(p, "Design review with Mara").click()
  await p.bar.getByRole("button", { name: "Edit" }).click()
  await page.waitForTimeout(450)
  await shot(page, "dialog-edit-1280")
  const dialog = page.getByRole("dialog", { name: "Edit task" })
  check(await dialog.isVisible(), "Edit opens a dialog")
  await dialog.getByRole("textbox", { name: "Title" }).fill("Design review with Mara and Jo")
  await dialog.getByRole("radio", { name: "1 h 30 min" }).click()
  await dialog.getByRole("button", { name: "Save changes" }).click()
  await page.waitForTimeout(500)
  check((await block(p, "Design review with Mara and Jo").count()) === 1, "saving an edit updates the block")
  check(/2:00 to 3:30 PM/.test((await block(p, "Design review with Mara and Jo").getAttribute("aria-label")) ?? ""), "a longer length widens the block")

  await page.getByRole("button", { name: "New task" }).click()
  await page.waitForTimeout(450)
  const add = page.getByRole("dialog", { name: "New task" })
  await add.getByRole("button", { name: "Add task" }).click()
  await page.waitForTimeout(250)
  await shot(page, "dialog-error-1280")
  check(await add.getByText("Give the task a title.").isVisible(), "an empty title shows an inline error")
  check(
    await page.evaluate(() => document.activeElement?.tagName === "INPUT"),
    "focus moves to the invalid field",
  )
  await add.getByRole("textbox", { name: "Title" }).fill("Water the plants")
  await add.getByRole("radio", { name: "15 min" }).click()
  await add.getByRole("radio", { name: "Personal" }).click()
  await shot(page, "dialog-add-1280")
  await add.getByRole("button", { name: "Add task" }).click()
  await page.waitForTimeout(500)
  check((await chip(p, "Water the plants").count()) === 1, "a new task lands on the shelf")
  check(/Added Water the plants/.test(await liveText(p)), "adding is announced", await liveText(p))

  await chip(p, "Water the plants").click()
  await p.bar.getByRole("button", { name: "Remove" }).click()
  await page.waitForTimeout(450)
  await shot(page, "remove-confirm-1280")
  const confirm = page.getByRole("alertdialog")
  check(await confirm.isVisible(), "Remove asks for confirmation")
  await confirm.getByRole("button", { name: "Keep task" }).click()
  await page.waitForTimeout(400)
  check((await chip(p, "Water the plants").count()) === 1, "Keep task leaves the task")
  await p.bar.getByRole("button", { name: "Remove" }).click()
  await page.waitForTimeout(400)
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove task" }).click()
  await page.waitForTimeout(500)
  check((await chip(p, "Water the plants").count()) === 0, "confirming removes the task")

  // 7. Focus timer: start, live numerals, progress on the block, pause, resume, stop.
  await block(p, "Write the onboarding guide").click()
  await p.focus.getByRole("button", { name: "Start focus" }).click()
  await page.waitForTimeout(400)
  const readTimer = async () => ((await p.focus.getByRole("timer").locator("span").first().textContent()) ?? "").trim()
  const first = await readTimer()
  await page.waitForTimeout(2200)
  const second = await readTimer()
  check(first !== second && first && second, "the countdown runs", `${first} then ${second}`)
  check(/Focus started on Write the onboarding guide/.test(await liveText(p)), "start is announced", await liveText(p))
  await shot(page, "timer-running-1280")
  await p.scroller.screenshot({ path: `${DIR}timer-band-1280.png` })
  check(await p.focus.getByText("Running").isVisible(), "the focus band says it is running")
  await p.focus.getByRole("button", { name: "Pause" }).click()
  await page.waitForTimeout(300)
  const paused = await readTimer()
  await page.waitForTimeout(1200)
  check((await readTimer()) === paused, "pause holds the countdown", paused)
  await shot(page, "timer-paused-1280")
  await p.focus.getByRole("button", { name: "Resume" }).click()
  await page.waitForTimeout(300)
  check(await p.focus.getByRole("button", { name: "Pause" }).isVisible(), "resume runs it again")
  await p.focus.getByRole("button", { name: "Stop" }).click()
  await page.waitForTimeout(300)
  check(await p.focus.getByRole("button", { name: "Start focus" }).isVisible(), "stop returns to idle")

  // 8. Weekly review drawer.
  await page.getByRole("button", { name: "Weekly review" }).click()
  await page.waitForTimeout(150)
  await shot(page, "review-opening-1280")
  await page.waitForTimeout(500)
  await shot(page, "review-1280")
  const review = page.getByRole("dialog", { name: "Weekly review" })
  check(await review.isVisible(), "Weekly review opens a dialog")
  check((await review.getByRole("row").count()) === 9, "the table lists seven days with a header and totals", String(await review.getByRole("row").count()))
  await review.getByRole("button", { name: /^Mon/ }).click()
  await page.waitForTimeout(450)
  check(/Monday 7/.test((await review.locator("p[aria-live=polite]").textContent()) ?? ""), "choosing a day updates the readout")
  await shot(page, "review-monday-1280")
  await review.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await page.waitForTimeout(250)
  await shot(page, "review-end-1280")
  // The table must be as tall as its rows: a squeezed wrapper would scroll inside the sheet.
  const tableFits = await review.locator("table").evaluate((table) => {
    const wrap = table.parentElement
    return { wrap: wrap.clientHeight, rows: table.getBoundingClientRect().height, scrolls: wrap.scrollHeight > wrap.clientHeight + 1 }
  })
  check(!tableFits.scrolls && tableFits.wrap >= tableFits.rows - 1, "the weekly table shows every row without its own scrolling", JSON.stringify(tableFits))
  await page.keyboard.press("Escape")
  await page.waitForTimeout(500)
  check(!(await review.isVisible().catch(() => false)), "Escape closes the drawer")
  check(
    await page.evaluate(() => document.activeElement?.textContent?.includes("Weekly review")),
    "focus returns to the Weekly review button",
  )
  await noPageScroll(page, "desktop after interactions")
  allProblems.push(...problems.map((line) => `desktop: ${line}`))
  await close()
}

async function runOverdue() {
  // A fake clock lets the timer run past its plan without waiting.
  const { page, problems, close } = await openPage(ROUTE, { width: 1280, height: 800 })
  await page.clock.install({ time: new Date() })
  await page.reload({ waitUntil: "networkidle" })
  const p = parts(page)
  await block(p, "Write the onboarding guide").click()
  await p.focus.getByRole("button", { name: "Start focus" }).click()
  await page.waitForTimeout(300)
  await page.clock.fastForward("01:15:00")
  await page.waitForTimeout(600)
  const text = ((await p.focus.getByRole("timer").locator("span").first().textContent()) ?? "").trim()
  check(text.startsWith("+"), "past the plan the numerals count overtime", text)
  await shot(page, "timer-overtime-1280")
  await p.scroller.screenshot({ path: `${DIR}timer-overtime-band-1280.png` })
  allProblems.push(...problems.map((line) => `overtime: ${line}`))
  await close()
}

async function runPhone() {
  const { page, problems, close } = await openPage(ROUTE, { width: 375, height: 812 })
  const p = parts(page)
  await page.waitForTimeout(500)
  await shot(page, "start-375-viewport")
  // Select a chip, then place it with the on-screen controls (the touch route).
  await chip(p, "Clear the inbox").click()
  await p.bar.getByRole("button", { name: "Place on timeline" }).click()
  await page.waitForTimeout(500)
  await page.evaluate(() => window.scrollTo(0, 100))
  await page.waitForTimeout(300)
  await shot(page, "keyboard-drag-375")
  await page.getByRole("button", { name: "Place here" }).click()
  await page.waitForTimeout(500)
  check((await block(p, "Clear the inbox").count()) === 1, "phone: the on-screen controls place a task")
  // Mouse drag at phone width, with the page scrolled so the band and the shelf are both in view.
  await page.evaluate(() => window.scrollTo(0, 380))
  await page.waitForTimeout(200)
  const reading = chip(p, "Read the caching paper")
  const box = await reading.boundingBox()
  const bandBox = await p.scroller.boundingBox()
  if (box && bandBox && box.y < 800) {
    await pointerDrag(
      page,
      { x: box.x + 40, y: box.y + box.height / 2 },
      { x: bandBox.x + 200, y: bandBox.y + 100 },
      async () => shot(page, "drag-mid-375"),
    )
    check((await block(p, "Read the caching paper").count()) === 1, "phone: pointer drag schedules a task")
  } else {
    console.log("NOTE phone: chip and band not in one viewport, drag frame skipped", JSON.stringify({ box, bandBox }))
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole("button", { name: "Weekly review" }).click()
  await page.waitForTimeout(700)
  await shot(page, "review-375")
  const sheet = page.getByRole("dialog", { name: "Weekly review" })
  await sheet.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await page.waitForTimeout(200)
  await shot(page, "review-375-end")
  const tableFit = await sheet.locator("table").evaluate((table) => {
    const wrap = table.parentElement
    return { wrap: wrap.clientWidth, content: wrap.scrollWidth }
  })
  check(tableFit.content <= tableFit.wrap + 1, "phone: the weekly table fits without sideways scrolling", JSON.stringify(tableFit))
  const sheetBox = await sheet.boundingBox()
  check(sheetBox.y > 20 && sheetBox.width === 375, "phone: the review is a bottom sheet", JSON.stringify(sheetBox))
  await noPageScroll(page, "phone with the review open")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(500)
  await page.getByRole("button", { name: "New task" }).click()
  await page.waitForTimeout(500)
  await shot(page, "dialog-add-375")
  await noPageScroll(page, "phone with the add dialog open")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(500)
  await chip(p, "Book the dentist").click()
  await p.bar.getByRole("button", { name: "Remove" }).click()
  await page.waitForTimeout(500)
  await shot(page, "remove-confirm-375")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(400)
  await block(p, "Write the onboarding guide").click()
  await p.focus.getByRole("button", { name: "Start focus" }).click()
  await page.waitForTimeout(1500)
  await p.focus.scrollIntoViewIfNeeded()
  await shot(page, "timer-running-375")
  await noPageScroll(page, "phone after interactions")
  allProblems.push(...problems.map((line) => `phone: ${line}`))
  await close()
}

// 200% browser zoom of a 375 x 812 phone is a 188 x 406 CSS px viewport. Emulating it with the CSS
// `zoom` property is wrong for viewport units (the bottom sheet would be taller than the screen), so
// the overlays are captured in a real narrow viewport.
async function runZoomedOverlays() {
  const { page, problems, close } = await openPage(ROUTE, { width: 188, height: 406 })
  await page.waitForTimeout(500)
  await page.getByRole("button", { name: "New task" }).click()
  await page.waitForTimeout(500)
  await shot(page, "zoom-dialog-add-375")
  await noPageScroll(page, "200% zoom with the add dialog open")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(500)
  await page.getByRole("button", { name: "Weekly review" }).click()
  await page.waitForTimeout(700)
  await shot(page, "zoom-review-375")
  const sheetBox = await page.getByRole("dialog", { name: "Weekly review" }).boundingBox()
  check(
    sheetBox.y >= 0 && sheetBox.y + sheetBox.height <= 406 + 1,
    "200% zoom: the review sheet fits inside the screen",
    JSON.stringify(sheetBox),
  )
  await noPageScroll(page, "200% zoom with the review open")
  allProblems.push(...problems.map((line) => `zoomed overlays: ${line}`))
  await close()
}

async function runTablet() {
  const { page, problems, close } = await openPage(ROUTE, { width: 768, height: 1024 })
  await page.waitForTimeout(400)
  await page.getByRole("button", { name: "Weekly review" }).click()
  await page.waitForTimeout(700)
  await shot(page, "review-768")
  const sheet = page.getByRole("dialog", { name: "Weekly review" })
  const box = await sheet.boundingBox()
  check(box.x > 0 && box.height >= 1024 - 2, "tablet: the review is a full-height side sheet", JSON.stringify(box))
  await noPageScroll(page, "tablet with the review open")
  allProblems.push(...problems.map((line) => `tablet: ${line}`))
  await close()
}

async function runKeyboardTour() {
  const { page, problems, close } = await openPage(ROUTE, { width: 1280, height: 800 })
  await page.waitForTimeout(400)
  const stops = []
  for (let i = 0; i < 24; i += 1) {
    await page.keyboard.press("Tab")
    const stop = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const style = getComputedStyle(el)
      const name =
        el.getAttribute("aria-label") || (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)
      return {
        tag: el.tagName.toLowerCase(),
        name,
        ring: el.matches(":focus-visible") && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2,
      }
    })
    stops.push(stop)
    if (i === 0) await shot(page, "focus-first-stop-1280")
    if (i === 6) await shot(page, "focus-block-1280")
  }
  console.log("TAB ORDER:")
  stops.forEach((stop, index) => console.log(`  ${index + 1}. ${stop ? `${stop.tag} "${stop.name}" ring=${stop.ring}` : "body"}`))
  // The last Tab leaves the page for the browser's own controls, which shows as `null`.
  const onPage = stops.filter(Boolean)
  check(onPage.length >= 20 && onPage.every((stop) => stop.ring), "every tab stop on the page shows a visible focus ring", `${onPage.length} stops`)
  allProblems.push(...problems.map((line) => `keyboard tour: ${line}`))
  await close()
}

async function runReduced() {
  const { page, problems, close } = await openPage(
    ROUTE,
    { width: 1280, height: 800 },
    { reducedMotion: "reduce" },
  )
  await page.waitForTimeout(400)
  const animated = await page.evaluate(() =>
    [...document.querySelectorAll('[class*="waveBack"], [class*="waveFront"]')].map(
      (el) => getComputedStyle(el).animationName,
    ),
  )
  check(animated.length === 2 && animated.every((name) => name === "none"), "reduced motion stops the ambient wave", animated.join(","))
  const p = parts(page)
  await block(p, "Write the onboarding guide").click()
  await p.focus.getByRole("button", { name: "Start focus" }).click()
  await page.waitForTimeout(600)
  const lapping = await page.evaluate(() =>
    [...document.querySelectorAll('[class*="fill"][data-lapping] [class*="edge"]')].map(
      (el) => getComputedStyle(el).animationName,
    ),
  )
  check(lapping.length > 0 && lapping.every((name) => name === "none"), "reduced motion stops the lapping edge", lapping.join(","))
  await page.getByRole("button", { name: "Weekly review" }).click()
  await page.waitForTimeout(500)
  const transform = await page.getByRole("dialog", { name: "Weekly review" }).evaluate((el) => getComputedStyle(el).transform)
  check(transform === "none", "reduced motion: the drawer fades instead of sliding", transform)
  await shot(page, "review-reduced-1280")
  allProblems.push(...problems.map((line) => `reduced: ${line}`))
  await close()
}

try {
  await runDesktop()
  await runOverdue()
  await runPhone()
  await runZoomedOverlays()
  await runTablet()
  await runKeyboardTour()
  await runReduced()
} finally {
  await closeBrowser()
}
console.log("\nCONSOLE, NETWORK AND LAYOUT PROBLEMS:")
if (allProblems.length === 0) console.log("  none")
for (const line of allProblems) console.log(`  ${line}`)
const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed} of ${results.length} checks passed`)
process.exit(failed === 0 && allProblems.length === 0 ? 0 : 1)
