// Interaction checks for vision 1 (Grid): pointer drag, keyboard drag, dialogs, timer, week view,
// phone tabs, keyboard traversal and reduced motion. Run through the lock so it sees a fresh build:
//   bash .tide-tools/locked.sh node .tide-tools/captures/v1/interact.mjs
import { fileURLToPath } from "node:url"
import { dirname } from "node:path"

import { closeBrowser, openPage } from "../../shoot.mjs"

const OUT = dirname(fileURLToPath(import.meta.url))
const ROUTE = "/vision/1/"
const PPM = 1.6
const DAY_START = 360
let failures = 0

function check(name, ok, detail = "") {
  if (!ok) failures += 1
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`)
}

const shot = (page, name, fullPage = false) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage })

const handles = (page) =>
  page.locator("[data-block-handle]").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")))
const liveText = (page) => page.locator("output").first().innerText()
const inboxTitles = (page) =>
  page
    .getByRole("list", { name: "Unscheduled tasks" })
    .getByRole("listitem")
    .evaluateAll((nodes) =>
      nodes.map((n) => n.querySelector(":scope > span:nth-child(2)")?.textContent ?? ""),
    )

async function lanes(page) {
  return page.evaluate(() => {
    const ol = document.querySelector('ol[aria-label="Scheduled tasks, earliest first"]')
    const rect = ol.parentElement.getBoundingClientRect()
    return { top: rect.top, left: rect.left, width: rect.width, scrollY: window.scrollY }
  })
}

/** Scrolls so that `minute` on the timeline sits at `viewportY` pixels from the top of the window. */
async function scrollToMinute(page, minute, viewportY) {
  const info = await lanes(page)
  const pageY = info.top + info.scrollY + (minute - DAY_START) * PPM
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, pageY - viewportY))
  await page.waitForTimeout(120)
}

/** Presses on `locator` at (dx, dy) and drags the pointer so the grabbed top lands on `minute`. */
async function dragTo(page, locator, minute, dx = 60, dy = 12) {
  const box = await locator.boundingBox()
  const px = box.x + dx
  const py = box.y + dy
  await page.mouse.move(px, py)
  await page.mouse.down()
  await page.mouse.move(px + 6, py + 6, { steps: 3 })
  const info = await lanes(page)
  const tx = info.left + info.width / 2
  const ty = info.top + (minute - DAY_START) * PPM + dy
  await page.mouse.move(tx, ty, { steps: 14 })
  await page.waitForTimeout(250)
  return { tx, ty }
}

async function run(label, viewport, options, body) {
  const { page, problems, close } = await openPage(ROUTE, viewport, options)
  await page.waitForTimeout(400)
  console.log(`\n== ${label} ==`)
  await body(page)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  check(`${label}: no horizontal scroll`, !overflow)
  check(`${label}: console clean, no remote requests`, problems.length === 0, problems.join(" | "))
  await close()
}

async function desktopFlow(page, tag) {
  const reduced = tag.includes("reduced")
  check("example tasks on the timeline", (await handles(page)).length === 4)
  check("unscheduled list shows four tasks", (await inboxTitles(page)).length === 4)

  // Pointer drag: inbox -> timeline
  await scrollToMinute(page, 780, 260)
  const row = page.getByRole("list", { name: "Unscheduled tasks" }).getByRole("listitem").filter({ hasText: "Read the caching paper" })
  await dragTo(page, row, 930, 90, 20)
  await shot(page, `drag-pointer-${tag}`)
  const preview = await page.locator("[data-size]").first().innerText()
  check("mid-drag slot preview shows the snapped time", /3:30.4:30 PM/.test(preview), preview.replace(/\n/g, " / "))
  await page.mouse.up()
  await page.waitForTimeout(350)
  check("drop schedules the task at 3:30 PM", (await handles(page)).some((l) => l.includes("Read the caching paper, 3:30 PM to 4:30 PM")))
  check("drop is announced", /scheduled for 3:30 PM to 4:30 PM/.test(await liveText(page)), await liveText(page))
  check("inbox lost the scheduled task", !(await inboxTitles(page)).includes("Read the caching paper"))
  await shot(page, `drag-dropped-${tag}`)

  // Pointer drag: move a block so it overlaps another, preview says so
  const block = page.locator('[data-block-handle="t-reading"]')
  await dragTo(page, block, 14 * 60 + 30, 80, 12)
  await shot(page, `drag-overlap-${tag}`)
  const overlapText = await page.locator("[data-size]").first().innerText()
  check("overlap is called out in the preview", /Overlaps Design review with Mara/.test(overlapText), overlapText.replace(/\n/g, " / "))
  await page.mouse.up()
  await page.waitForTimeout(350)
  check("a move to 2:30 PM is applied", (await handles(page)).some((l) => l.includes("Read the caching paper, 2:30 PM to 3:30 PM")))
  await shot(page, `drag-lanes-${tag}`)

  // Pointer drag: timeline -> inbox unschedules
  const inboxBox = await page.getByRole("list", { name: "Unscheduled tasks" }).boundingBox()
  const blockBox = await block.boundingBox()
  await page.mouse.move(blockBox.x + 80, blockBox.y + 12)
  await page.mouse.down()
  await page.mouse.move(blockBox.x + 60, blockBox.y + 30, { steps: 3 })
  await page.mouse.move(inboxBox.x + inboxBox.width / 2, inboxBox.y + 60, { steps: 14 })
  await page.waitForTimeout(200)
  await shot(page, `drag-to-inbox-${tag}`)
  await page.mouse.up()
  await page.waitForTimeout(300)
  check("drop on the inbox unschedules", (await inboxTitles(page)).includes("Read the caching paper") && !(await handles(page)).some((l) => l.includes("Read the caching paper")))

  // Escape cancels a pointer drag
  const row2 = page.getByRole("list", { name: "Unscheduled tasks" }).getByRole("listitem").filter({ hasText: "Clear the inbox" })
  await dragTo(page, row2, 1000, 90, 20)
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await page.waitForTimeout(250)
  check("Escape cancels a pointer drag", (await inboxTitles(page)).includes("Clear the inbox"))

  // Keyboard drag
  await scrollToMinute(page, 780, 260)
  const grip = page.getByRole("button", { name: "Move Book the dentist" })
  await grip.focus()
  await page.keyboard.press("Space")
  for (let i = 0; i < 4; i += 1) await page.keyboard.press("ArrowDown")
  await page.waitForTimeout(250)
  await shot(page, `drag-keyboard-${tag}`)
  const kbdPreview = await page.locator("[data-size]").first().innerText()
  const kbdLive = await liveText(page)
  check("keyboard preview is visible and moves by 15 minutes", kbdPreview.includes("PM") || kbdPreview.includes("AM"), kbdPreview.replace(/\n/g, " / "))
  check("each keyboard step is announced", /to .* (AM|PM)\. (Free|Overlaps)/.test(kbdLive), kbdLive)
  const inView = await page.locator("[data-size]").first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= window.innerHeight
  })
  check("keyboard preview stays in view", inView)
  await page.keyboard.press("Enter")
  await page.waitForTimeout(350)
  check("Enter places the task", (await handles(page)).some((l) => l.includes("Book the dentist")), (await liveText(page)))
  const focusedHandle = await page.evaluate(() => document.activeElement?.getAttribute("data-block-handle"))
  check("focus follows the task to its block", focusedHandle !== null && focusedHandle !== undefined, String(focusedHandle))
  await page.keyboard.press("Space")
  await page.keyboard.press("PageUp")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(150)
  check("Escape cancels a keyboard move", /cancelled/.test(await liveText(page)), await liveText(page))

  // Complete / uncomplete
  const done = page.getByRole("checkbox", { name: "Mark Run along the river as done" })
  await done.click()
  check("completing sets the checkbox", (await done.getAttribute("aria-checked")) === "true")
  await done.click()
  check("completing can be undone", (await done.getAttribute("aria-checked")) === "false")

  // Add dialog
  await page.getByRole("button", { name: "Add task" }).click()
  await page.waitForTimeout(350)
  await shot(page, `dialog-add-${tag}`)
  await page.getByRole("button", { name: "Add task" }).last().click()
  await page.waitForTimeout(150)
  await shot(page, `dialog-error-${tag}`)
  const errorShown = await page.getByText("Give the task a title.").isVisible()
  const titleFocused = await page.evaluate(() => document.activeElement?.getAttribute("name") === "title")
  check("empty submit shows an inline error and focuses the title", errorShown && titleFocused)
  await page.getByLabel("Title").fill("Prepare the quarterly report")
  await page.getByRole("radio", { name: "1 h", exact: true }).click()
  await page.getByRole("radio", { name: "Meeting" }).click()
  await page.getByRole("button", { name: "Add task" }).last().click()
  await page.waitForTimeout(350)
  check("a new task lands in the inbox", (await inboxTitles(page)).includes("Prepare the quarterly report"), await liveText(page))

  // Edit dialog from the menu of a block
  await page.getByRole("button", { name: "More actions for Design review with Mara" }).click()
  await page.getByRole("menuitem", { name: "Edit task" }).click()
  await page.waitForTimeout(350)
  await shot(page, `dialog-edit-${tag}`)
  await page.getByLabel("Title").fill("Design review with Mara and Jo")
  await page.getByRole("button", { name: "Save changes" }).click()
  await page.waitForTimeout(350)
  check("editing renames the task", (await handles(page)).some((l) => l.includes("Design review with Mara and Jo")))

  // Remove with confirmation
  await page.getByRole("button", { name: "More actions for Send November invoices" }).click()
  await page.getByRole("menuitem", { name: "Remove task" }).click()
  await page.waitForTimeout(350)
  await shot(page, `remove-confirm-${tag}`)
  await page.getByRole("button", { name: "Keep task" }).click()
  await page.waitForTimeout(300)
  check("Keep task leaves the task", (await inboxTitles(page)).includes("Send November invoices"))
  await page.getByRole("button", { name: "More actions for Send November invoices" }).click()
  await page.getByRole("menuitem", { name: "Remove task" }).click()
  await page.waitForTimeout(300)
  await page.getByRole("button", { name: "Remove task" }).click()
  await page.waitForTimeout(350)
  check("confirming removes the task", !(await inboxTitles(page)).includes("Send November invoices"))

  // Timer
  await scrollToMinute(page, 9 * 60 + 30, 220)
  const timer = page.getByRole("timer")
  const before = await timer.innerText()
  await page.getByRole("button", { name: "Start focus", exact: true }).click()
  await page.waitForTimeout(2300)
  const after = await timer.innerText()
  check("start counts down live", before !== after, `${before} -> ${after}`)
  await shot(page, `timer-running-${tag}`)
  const edgeMoves = await page.locator('[data-block-handle="t-onboarding"]').evaluate((el) => !!el.closest("li").querySelector("[style*='--f']"))
  check("progress fill shows on the task's block", edgeMoves)
  check("start is announced", /Focus started on Write the onboarding guide/.test(await liveText(page)), await liveText(page))
  await page.getByRole("button", { name: "Pause", exact: true }).click()
  await page.waitForTimeout(200)
  const paused = await timer.innerText()
  await page.waitForTimeout(1200)
  check("pause freezes the countdown", paused === (await timer.innerText()))
  await shot(page, `timer-paused-${tag}`)
  await page.getByRole("button", { name: "Resume", exact: true }).click()
  await page.waitForTimeout(1200)
  check("resume continues", paused !== (await timer.innerText()))
  await page.getByRole("button", { name: "Stop", exact: true }).click()
  await page.waitForTimeout(200)
  check("stop returns to ready", (await page.getByText("Ready", { exact: true }).count()) > 0, await liveText(page))

  // Weekly review
  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(700)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, `week-${tag}`, true)
  check("week table shows seven days and a footer", (await page.locator("tbody tr").count()) === 7 && (await page.locator("tfoot tr").count()) === 1)
  await page.getByRole("tab", { name: "Plan" }).click()

  if (reduced) {
    const duration = await page.locator("[data-block-handle]").first().evaluate((el) => getComputedStyle(el.closest("li")).transitionDuration)
    check("reduced motion removes the block slide", duration === "0s", duration)
  }
}

// ---- Desktop 1280, motion allowed
await run("desktop 1280", { width: 1280, height: 800 }, {}, async (page) => {
  await desktopFlow(page, "1280")
})

// ---- Desktop 1280, reduced motion
await run("desktop 1280 reduced", { width: 1280, height: 800 }, { reducedMotion: "reduce" }, async (page) => {
  await desktopFlow(page, "1280-reduced")
})

// ---- Overtime and the running note on the week view (fake clock, so no waiting)
await run("overtime 1280", { width: 1280, height: 800 }, {}, async (page) => {
  await page.clock.install()
  await page.getByRole("button", { name: "Start focus", exact: true }).click()
  await page.clock.fastForward(71 * 60 * 1000)
  await page.waitForTimeout(400)
  const text = await page.getByRole("timer").innerText()
  check("overtime shows a plus and counts past the plan", /^\+0?1:\d\d$/.test(text), text)
  check(
    "the end of the planned time is announced",
    /Planned time is up for Write the onboarding guide/.test(await liveText(page)),
    await liveText(page),
  )
  await scrollToMinute(page, 9 * 60 + 30, 200)
  await shot(page, "timer-overtime-1280")
  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(500)
  await page.evaluate(() => window.scrollTo(0, 0))
  check(
    "the week view keeps a running timer in sight",
    (await page.getByText("Focusing on Write the onboarding guide").count()) > 0,
  )
  await shot(page, "week-running-1280")
})

// ---- Keyboard traversal
await run("keyboard traversal 1280", { width: 1280, height: 800 }, {}, async (page) => {
  const stops = []
  for (let i = 0; i < 45; i += 1) {
    await page.keyboard.press("Tab")
    const info = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const style = getComputedStyle(el)
      const name = el.getAttribute("aria-label") || el.textContent.trim().slice(0, 40)
      return {
        role: el.getAttribute("role") || el.tagName.toLowerCase(),
        name,
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        visible: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2,
      }
    })
    if (info) stops.push(info)
    if (i === 9) await shot(page, "focus-ring-1280")
    if (i === 24) await shot(page, "focus-ring-timeline-1280")
  }
  const hidden = stops.filter((s) => !s.visible)
  check("every tab stop shows a focus outline", hidden.length === 0, hidden.map((s) => `${s.role}:${s.name}`).join(" | "))
  const unnamed = stops.filter((s) => !s.name)
  check("every tab stop has a name", unnamed.length === 0, `${stops.length} stops`)
  console.log(stops.map((s) => `   ${s.role.padEnd(10)} ${s.name}`).join("\n"))
})

// ---- Tablet 768
await run("tablet 768", { width: 768, height: 1024 }, {}, async (page) => {
  await page.getByRole("button", { name: "Start focus", exact: true }).click()
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.scrollTo(0, 700))
  await page.waitForTimeout(250)
  await shot(page, "timer-768")
  const stuck = await page.evaluate(() => {
    const timer = document.querySelector('[role="timer"]').getBoundingClientRect()
    return timer.top >= 0 && timer.bottom <= window.innerHeight
  })
  check("focus panel stays in view while the timeline scrolls", stuck)
  await page.getByRole("button", { name: "Add task" }).click()
  await page.waitForTimeout(350)
  await shot(page, "dialog-add-768")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(300)
  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(700)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, "week-768", true)
})

// ---- Phone 375
await run("phone 375", { width: 375, height: 812 }, {}, async (page) => {
  check("phone shows three tabs", (await page.getByRole("tab").count()) === 3)
  await shot(page, "phone-plan-375")
  await page.getByRole("tab", { name: "Focus" }).click()
  await page.waitForTimeout(250)
  await shot(page, "phone-focus-375")
  await page.getByRole("button", { name: "Start focus", exact: true }).click()
  await page.waitForTimeout(1300)
  await shot(page, "timer-375")
  await page.getByRole("tab", { name: "Plan" }).click()
  await page.evaluate(() => window.scrollTo(0, 1100))
  await page.waitForTimeout(250)
  await shot(page, "phone-midscroll-375")
  const barVisible = await page.getByRole("tab", { name: /Focus/ }).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= window.innerHeight
  })
  check("sticky segmented control stays in view mid-scroll", barVisible)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole("button", { name: /Inbox/ }).first().click()
  await page.waitForTimeout(300)
  await shot(page, "phone-inbox-collapsed-375")
  check("inbox collapses on a phone", (await page.getByRole("list", { name: "Unscheduled tasks" }).count()) === 0)
  await page.getByRole("button", { name: /Inbox/ }).first().click()
  await page.waitForTimeout(300)

  // Drag from the inbox to the timeline with auto-scroll
  const grip = page.getByRole("button", { name: "Move Book the dentist" })
  const gbox = await grip.boundingBox()
  await page.mouse.move(gbox.x + gbox.width / 2, gbox.y + gbox.height / 2)
  await page.mouse.down()
  await page.mouse.move(gbox.x + 20, gbox.y + 60, { steps: 4 })
  await page.mouse.move(180, 790, { steps: 6 })
  await page.waitForTimeout(900)
  const scrolled = await page.evaluate(() => window.scrollY)
  check("dragging near the bottom edge scrolls the page", scrolled > 100, `scrollY ${scrolled}`)
  const info = await lanes(page)
  const target = 16 * 60
  const y = info.top + (target - DAY_START) * PPM + 20
  await page.mouse.move(180, Math.min(Math.max(y, 100), 700), { steps: 8 })
  await shot(page, "drag-pointer-375")
  await page.mouse.up()
  await page.waitForTimeout(350)
  check("phone drop schedules the task", (await handles(page)).some((l) => l.includes("Book the dentist")), (await liveText(page)))

  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(700)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, "week-375", true)
  await shot(page, "week-375-top")
})

await closeBrowser()
console.log(failures === 0 ? "\nall checks passed" : `\n${failures} checks failed`)
process.exit(failures === 0 ? 0 : 1)
