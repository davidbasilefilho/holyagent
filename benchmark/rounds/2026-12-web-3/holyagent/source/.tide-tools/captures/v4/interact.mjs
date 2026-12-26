// Interaction script for Tide vision 4 (Punch), run against the static export:
//   bash .tide-tools/locked.sh node .tide-tools/captures/v4/interact.mjs
// Drives pointer drag, keyboard drag, dialogs, commands, the timer and the review with real input,
// takes mid-interaction screenshots into this folder, and prints PASS/FAIL lines plus every console
// problem, refused request and horizontal scroll collected on the way.
import { writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"

import { closeBrowser, openPage } from "../../shoot.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
const shot = (page, name, options = {}) => page.screenshot({ path: join(HERE, `${name}.png`), ...options })

const lines = []
let failures = 0
const allProblems = []

function log(text) {
  lines.push(text)
  console.log(text)
}

function check(name, ok, detail = "") {
  if (!ok) failures += 1
  log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` | ${detail}` : ""}`)
}

async function open(label, viewport, options = {}) {
  const handle = await openPage("/vision/4/", viewport, options)
  handle.label = label
  await handle.page.waitForSelector('[role="grid"]')
  await handle.page.waitForTimeout(400)
  return handle
}

async function finish(handle) {
  const overflow = await handle.page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  if (overflow) handle.problems.push("[layout] horizontal scroll present")
  for (const problem of handle.problems) allProblems.push(`${handle.label}: ${problem}`)
  check(`${handle.label}: console clean, no remote request, no horizontal scroll`, handle.problems.length === 0, handle.problems.join(" ; "))
  await handle.close()
}

const cell = (page, slot) => page.locator(`td[data-slot="${slot}"]`)

/** Scrolls every locator into view first, then measures them all, so no point goes stale. */
async function points(...targets) {
  for (const target of targets) {
    if (typeof target.scrollIntoViewIfNeeded === "function") await target.scrollIntoViewIfNeeded()
  }
  const out = []
  for (const target of targets) {
    if (typeof target.boundingBox === "function") {
      const box = await target.boundingBox()
      out.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
    } else out.push(target)
  }
  return out
}
const center = async (locator) => (await points(locator))[0]
const startsAt = async (page, title) =>
  page.evaluate(
    (name) =>
      document.querySelector(`td[aria-label*="${name}, starts here"]`)?.getAttribute("data-slot") ?? null,
    title,
  )
const queueTitles = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('section[aria-labelledby="punch-queue-title"] li')].map((li) =>
      li.querySelector("button[aria-pressed]")?.textContent ?? "",
    ),
  )
const liveText = (page) => page.evaluate(() => document.querySelector("output")?.textContent ?? "")
const statusText = (page) =>
  page.evaluate(() => document.querySelector("[data-error], [class*='status']")?.textContent ?? "")

/** Reads the start of the held task from the live region ("... 4:00 PM to 4:30 PM ...") as minutes. */
async function heldStart(page) {
  const text = await liveText(page)
  const match = /(\d{1,2}):(\d{2}) (AM|PM) to/.exec(text)
  if (!match) throw new Error(`no held start in live region: ${text}`)
  return ((Number(match[1]) % 12) + (match[3] === "PM" ? 12 : 0)) * 60 + Number(match[2])
}

/** Moves a held task with the arrow keys: whole hours with Up and Down, then quarters with Left and Right. */
async function walkHeldTo(page, target, from = null) {
  const diff = target - (from ?? (await heldStart(page)))
  const hours = Math.trunc(diff / 60)
  const quarters = Math.round((diff - hours * 60) / 15)
  for (let i = 0; i < Math.abs(hours); i += 1) await page.keyboard.press(hours > 0 ? "ArrowDown" : "ArrowUp")
  for (let i = 0; i < Math.abs(quarters); i += 1) await page.keyboard.press(quarters > 0 ? "ArrowRight" : "ArrowLeft")
}

async function dragPointer(page, fromTarget, toTarget, { steps = 14, shotName, release = true } = {}) {
  const [from, to] = await points(fromTarget, toTarget)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 8, from.y + 8, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps })
  await page.waitForTimeout(150)
  if (shotName) await shot(page, shotName)
  if (release) await page.mouse.up()
  await page.waitForTimeout(250)
}

/* ------------------------------------------------------------------ desktop */
async function desktop(label, options = {}) {
  const h = await open(label, { width: 1280, height: 800 }, options)
  const { page } = h
  try {
    // initial state
    const grid = await page.locator('[role="grid"]').ariaSnapshot()
    log(`grid aria snapshot (first lines):\n${grid.split("\n").slice(0, 8).join("\n")}`)
    check(`${label}: four example tasks start on the card`, (await page.locator('td[aria-label*="starts here"]').count()) === 4)
    check(`${label}: four tasks wait in the queue`, (await queueTitles(page)).length === 4, (await queueTitles(page)).join(" / "))
    await shot(page, `${label}-initial`)

    // pointer drag from the queue to a free slot, with a preview and a clash message
    const grip = page.getByRole("button", { name: /^Pick up Send November invoices/ })
    await dragPointer(page, grip, cell(page, 930), { shotName: `${label}-drag-pointer-mid`, release: false })
    check(`${label}: slot preview follows the pointer`, (await page.locator('[class*="preview"]').count()) >= 1)
    check(`${label}: ghost follows the pointer`, (await page.locator('[class*="ghost"]').count()) >= 1)
    await page.mouse.up()
    await page.waitForTimeout(250)
    check(`${label}: pointer drop from queue schedules at the snapped slot`, (await startsAt(page, "Send November invoices")) === "930", `start=${await startsAt(page, "Send November invoices")}`)
    check(`${label}: queue shrank`, (await queueTitles(page)).length === 3)

    // clash: drag Read the caching paper (60 min) onto 9:00
    const read = page.getByRole("button", { name: /^Pick up Read the caching paper/ })
    await dragPointer(page, read, cell(page, 555), { shotName: `${label}-drag-pointer-clash`, release: false })
    const tag = await page.locator('[class*="tag"]').first().textContent().catch(() => "")
    check(`${label}: preview says it would overlap`, /Overlaps/.test(tag ?? ""), tag ?? "")
    await page.mouse.up()
    await page.waitForTimeout(250)
    check(`${label}: a clashing drop is refused`, (await startsAt(page, "Read the caching paper")) === null)

    // keyboard drag: the pick-up slot depends on the clock, so walk from wherever it starts
    const inboxGrip = page.getByRole("button", { name: /^Pick up Clear the inbox/ })
    await inboxGrip.focus()
    await page.keyboard.press("Enter")
    await page.waitForTimeout(150)
    check(`${label}: Enter on the grip picks up and moves focus to the card`, (await page.evaluate(() => document.activeElement?.getAttribute("data-slot") ?? "")) !== "")
    log(`  live region after pick up: ${await liveText(page)}`)
    await walkHeldTo(page, 840)
    await page.waitForTimeout(100)
    log(`  live region at clash: ${await liveText(page)}`)
    check(`${label}: live region reports the overlap`, /Overlaps/.test(await liveText(page)))
    await shot(page, `${label}-drag-keyboard-clash`)
    await page.keyboard.press("Enter")
    await page.waitForTimeout(150)
    check(`${label}: Enter on a clash does not place`, (await startsAt(page, "Clear the inbox")) === null)
    await walkHeldTo(page, 1155, 840)
    await page.waitForTimeout(100)
    log(`  live region at free slot: ${await liveText(page)}`)
    await shot(page, `${label}-drag-keyboard-preview`)
    await page.keyboard.press("Enter")
    await page.waitForTimeout(250)
    check(`${label}: Enter places the held task`, (await startsAt(page, "Clear the inbox")) === "1155", `start=${await startsAt(page, "Clear the inbox")}`)
    log(`  live region after place: ${await liveText(page)}`)

    // move a scheduled task (the invoices already hold 15:30), then drop it back on the queue
    await dragPointer(page, cell(page, 840), cell(page, 960), {})
    check(`${label}: dragging a scheduled task moves it`, (await startsAt(page, "Design review with Mara")) === "960", `start=${await startsAt(page, "Design review with Mara")}`)
    const queuePanel = page.locator('section[aria-labelledby="punch-queue-title"]')
    await dragPointer(page, cell(page, 960), queuePanel, { shotName: `${label}-drag-to-queue`, release: false })
    await page.mouse.up()
    await page.waitForTimeout(250)
    check(`${label}: dropping on the queue unschedules`, (await startsAt(page, "Design review with Mara")) === null && (await queueTitles(page)).some((t) => t.includes("Design review")), (await queueTitles(page)).join(" / "))

    // Escape cancels and returns focus
    const dentist = page.getByRole("button", { name: /^Pick up Book the dentist/ })
    await dentist.focus()
    await page.keyboard.press("Space")
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Escape")
    await page.waitForTimeout(150)
    const back = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "")
    check(`${label}: Escape cancels and focus returns to the grip`, /^Pick up Book the dentist/.test(back) && (await startsAt(page, "Book the dentist")) === null, back)

    // moving a scheduled task from the card cursor
    // a click on the task puts the card cursor on its first slot, as a pointer user would
    await cell(page, 930).click({ force: true })
    await page.keyboard.press("Enter")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("Enter")
    await page.waitForTimeout(200)
    check(`${label}: card cursor Enter picks up a scheduled task and moves it`, (await startsAt(page, "Send November invoices")) === "960", `start=${await startsAt(page, "Send November invoices")}`)

    // add dialog
    await page.getByRole("button", { name: "New task" }).first().click()
    await page.getByRole("dialog").waitFor()
    await page.waitForTimeout(250)
    await shot(page, `${label}-dialog-add`)
    await page.getByRole("button", { name: "Add task" }).click()
    await page.waitForTimeout(150)
    const focusedId = await page.evaluate(() => document.activeElement?.id)
    check(`${label}: empty title shows an inline error and focuses the field`, focusedId === "punch-title" && (await page.locator("#punch-title-error").isVisible()))
    await shot(page, `${label}-dialog-add-error`)
    await page.keyboard.type("Prep sprint notes")
    await page.getByRole("radio", { name: "45 min", exact: true }).click()
    await page.getByRole("radio", { name: "Meeting" }).click()
    await page.getByRole("button", { name: "Add task" }).click()
    await page.waitForTimeout(350)
    check(`${label}: adding puts the task in the queue`, (await queueTitles(page)).some((t) => t.includes("Prep sprint notes")), (await queueTitles(page)).join(" / "))
    check(`${label}: dialog closed after adding`, (await page.getByRole("dialog").count()) === 0)

    // edit dialog and the overlap check
    await page.mouse.click(...Object.values(await center(cell(page, 540))))
    await page.waitForTimeout(150)
    await page.getByRole("button", { name: "Edit", exact: true }).click()
    await page.getByRole("dialog").waitFor()
    await page.getByRole("radio", { name: "1 h 30 min", exact: true }).click()
    await page.getByRole("button", { name: "Save changes" }).click()
    await page.waitForTimeout(200)
    check(`${label}: editing the length checks for overlap inline`, await page.locator("#punch-length-error").isVisible(), await page.locator("#punch-length-error").textContent().catch(() => ""))
    await shot(page, `${label}-dialog-edit-error`)
    await page.getByRole("radio", { name: "30 min", exact: true }).click()
    await page.locator("#punch-title").fill("Team stand-up (hybrid)")
    await page.getByRole("button", { name: "Save changes" }).click()
    await page.waitForTimeout(350)
    check(`${label}: saving an edit updates the card`, (await startsAt(page, "Team stand-up (hybrid)")) === "540")

    // complete: check box in the queue row and in the readout
    await page.getByRole("checkbox", { name: /^Book the dentist, done/ }).click()
    await page.waitForTimeout(150)
    check(`${label}: queue check box completes a task`, await page.locator('section[aria-labelledby="punch-queue-title"] li[class*="row"][data-done]').count() === 1)
    const standupDone = async () => ((await cell(page, 540).getAttribute("aria-label")) ?? "").includes(", done")
    const wasDone = await standupDone()
    await page.getByRole("checkbox", { name: /^Team stand-up \(hybrid\), done/ }).click()
    await page.waitForTimeout(150)
    check(`${label}: readout check box toggles done`, (await standupDone()) !== wasDone, `was done: ${wasDone}`)

    // remove with confirmation
    await page.mouse.click(...Object.values(await center(cell(page, 1155))))
    await page.getByRole("button", { name: "Remove", exact: true }).click()
    await page.getByRole("alertdialog").waitFor()
    await page.waitForTimeout(250)
    await shot(page, `${label}-remove-confirm`)
    await page.getByRole("button", { name: "Keep task" }).click()
    await page.waitForTimeout(250)
    check(`${label}: keep task leaves it in place`, (await startsAt(page, "Clear the inbox")) === "1155")
    await page.getByRole("button", { name: "Remove", exact: true }).click()
    await page.getByRole("alertdialog").waitFor()
    await page.getByRole("button", { name: "Remove task" }).click()
    await page.waitForTimeout(350)
    check(`${label}: confirmed removal deletes the task`, (await page.locator('td[aria-label*="Clear the inbox"]').count()) === 0)

    // timer
    await page.mouse.click(...Object.values(await center(cell(page, 960))))
    await page.waitForTimeout(100)
    await page.getByRole("button", { name: "Start focus" }).first().click()
    await page.waitForTimeout(1200)
    const t1 = await page.locator('[role="timer"]').textContent()
    await page.waitForTimeout(1500)
    const t2 = await page.locator('[role="timer"]').textContent()
    check(`${label}: timer counts down live`, t1 !== t2, `${t1} -> ${t2}`)
    await shot(page, `${label}-timer-running`)
    await page.getByRole("button", { name: "Pause", exact: true }).click()
    const p1 = await page.locator('[role="timer"]').textContent()
    await page.waitForTimeout(1300)
    const p2 = await page.locator('[role="timer"]').textContent()
    check(`${label}: pause holds the time`, p1 === p2, `${p1} / ${p2}`)
    await shot(page, `${label}-timer-paused`)
    await page.getByRole("button", { name: "Resume" }).first().click()
    await page.waitForTimeout(600)
    await page.getByRole("button", { name: "Stop", exact: true }).click()
    await page.waitForTimeout(150)
    check(`${label}: stop ends the session`, (await page.locator('[class*="state"][data-state]').first().textContent()) === "Ready")

    // overtime, with a fake clock
    await page.clock.install()
    await page.locator('section[aria-labelledby="punch-queue-title"] button[aria-pressed]', { hasText: "Book the dentist" }).click()
    await page.getByRole("button", { name: "Start focus" }).first().click()
    await page.clock.fastForward(16 * 60 * 1000)
    await page.waitForTimeout(400)
    const over = await page.locator('[role="timer"]').textContent()
    check(`${label}: overtime shows +time in red`, over.startsWith("+"), over)
    await shot(page, `${label}-timer-overtime`)
    await page.getByRole("button", { name: "Stop", exact: true }).click()
  } catch (error) {
    check(`${label}: scenario ran to the end`, false, String(error).split("\n").slice(0, 3).join(" "))
    await shot(page, `${label}-failure`).catch(() => {})
  }
  await finish(h)
}

/* ------------------------------------------------------------------ commands */
async function commands(label, options = {}) {
  const h = await open(label, { width: 1280, height: 800 }, options)
  const { page } = h
  try {
    await page.locator("body").click({ position: { x: 5, y: 400 } })
    await page.keyboard.press("/")
    check(`${label}: slash focuses the command bar`, (await page.evaluate(() => document.activeElement?.id)) === "punch-command")
    const run = async (text) => {
      await page.locator("#punch-command").fill(text)
      await page.keyboard.press("Enter")
      await page.waitForTimeout(200)
    }
    await page.locator("#punch-command").fill("sta")
    await shot(page, `${label}-commands-typing`)
    await run("add Call Sam 30m admin")
    check(`${label}: add Call Sam 30m admin`, (await queueTitles(page)).some((t) => t.includes("Call Sam")), (await queueTitles(page)).join(" / "))
    await shot(page, `${label}-command-added`)
    await run("start invoices")
    const state = () => page.locator('[class*="state"][data-state]').first().textContent()
    check(`${label}: start invoices runs the timer and places the task`, (await state()) === "Running" && (await startsAt(page, "Send November invoices")) !== null, `state=${await state()}`)
    await run("pause")
    check(`${label}: pause`, (await state()) === "Paused")
    await run("resume")
    check(`${label}: resume`, (await state()) === "Running")
    await run("stop")
    check(`${label}: stop`, (await state()) === "Ready")
    await run("done invoices")
    check(`${label}: done invoices`, await page.locator('[class*="segment"][data-done]').count() >= 2)
    await run("add Review notes 1h at 7pm")
    check(`${label}: add with a time places it`, (await startsAt(page, "Review notes")) === "1140", `start=${await startsAt(page, "Review notes")}`)
    await run("foo bar")
    const err = await page.locator('[class*="status"]').first().textContent().catch(() => "")
    check(`${label}: unknown command explains itself`, /not a command/.test(err ?? ""), err ?? "")
    await shot(page, `${label}-command-error`)
    await run("schedule caching at 9am")
    const err2 = await page.locator('[class*="status"]').first().textContent().catch(() => "")
    check(`${label}: schedule onto a taken slot is refused`, /taken/.test(err2 ?? ""), err2 ?? "")
    await run("remove dentist")
    check(`${label}: remove opens the confirmation`, (await page.getByRole("alertdialog").count()) === 1)
    await page.getByRole("button", { name: "Keep task" }).click()
    await page.waitForTimeout(250)
    await run("week")
    check(`${label}: week opens the review and the address says so`, (await page.evaluate(() => location.hash)) === "#week" && (await page.getByRole("heading", { name: "Last week" }).count()) === 1)
    await run("today")
    check(`${label}: today returns`, (await page.evaluate(() => location.hash)) === "")

    // menus
    await page.getByRole("button", { name: "Actions", exact: true }).click()
    await page.getByRole("menu").waitFor()
    await page.waitForTimeout(250)
    await shot(page, `${label}-menu-actions`)
    await page.keyboard.press("Escape")
    await page.waitForTimeout(250)
    await page.getByRole("button", { name: /^Actions for Read the caching paper/ }).click()
    await page.getByRole("menu").waitFor()
    await page.waitForTimeout(250)
    await shot(page, `${label}-menu-row`)
    await page.getByRole("menuitem", { name: "Place in the next free slot" }).click()
    await page.waitForTimeout(250)
    check(`${label}: row menu places in the next free slot`, (await startsAt(page, "Read the caching paper")) !== null, `start=${await startsAt(page, "Read the caching paper")}`)
  } catch (error) {
    check(`${label}: scenario ran to the end`, false, String(error).split("\n").slice(0, 3).join(" "))
    await shot(page, `${label}-failure`).catch(() => {})
  }
  await finish(h)
}

/* ------------------------------------------------------------------ keyboard traversal */
async function traversal(label) {
  const h = await open(label, { width: 1280, height: 800 })
  const { page } = h
  const stops = []
  try {
    for (let i = 0; i < 46; i += 1) {
      await page.keyboard.press("Tab")
      const info = await page.evaluate(() => {
        const el = document.activeElement
        if (!el || el === document.body) return null
        const style = getComputedStyle(el)
        const form = el.closest("form")
        const ring = (s) => s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2
        const cursor = document.querySelector('[class*="cursor"][data-visible]')
        return {
          tag: el.tagName.toLowerCase(),
          name: el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 28) || el.id,
          ring: ring(style) || (form && ring(getComputedStyle(form))) || (el.getAttribute("data-slot") && !!cursor),
        }
      })
      if (!info) continue
      stops.push(info)
      if (i === 2) await shot(page, `${label}-focus-command`)
      if (i === 9) await shot(page, `${label}-focus-queue`)
    }
    const missing = stops.filter((s) => !s.ring)
    log(`  ${stops.length} tab stops: ${stops.map((s) => `${s.tag}:${s.name}`).join(" > ")}`)
    check(`${label}: every tab stop shows a focus ring`, missing.length === 0, missing.map((s) => s.name).join(", "))
    await page.keyboard.press("Tab")
    await shot(page, `${label}-focus-late`)
  } catch (error) {
    check(`${label}: traversal ran`, false, String(error))
  }
  await finish(h)
}

/* ------------------------------------------------------------------ review */
async function review(label, viewport, options = {}) {
  const h = await open(label, viewport, options)
  const { page } = h
  try {
    await page.getByRole("tab", { name: "Week review" }).click()
    await page.waitForTimeout(700)
    check(`${label}: tab opens the review, address has #week`, (await page.evaluate(() => location.hash)) === "#week" && (await page.getByRole("heading", { name: "Last week" }).count()) === 1)
    const sums = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('[class*="heat"] [data-level]')].filter((el) => /^\d+$/.test(el.textContent ?? ""))
      const all = [...document.querySelectorAll('[class*="heat"] > span[class*="cell"]')]
      const out = Array(7).fill(0)
      all.forEach((el, index) => { out[index % 7] += Number(el.textContent || 0) })
      return { out, count: all.length, filled: cells.length }
    })
    check(`${label}: heatmap hours add up to each day's focused minutes`, JSON.stringify(sums.out) === JSON.stringify([295, 210, 340, 250, 185, 75, 40]), JSON.stringify(sums))
    const rows = await page.locator("table tbody tr").count()
    check(`${label}: table has a row per past day`, rows === 7, `rows=${rows}`)
    await shot(page, `${label}-week`, { fullPage: true })
    await page.reload({ waitUntil: "networkidle" })
    await page.waitForTimeout(500)
    check(`${label}: reload at #week keeps the review`, (await page.getByRole("heading", { name: "Last week" }).count()) === 1)
  } catch (error) {
    check(`${label}: review ran`, false, String(error).split("\n").slice(0, 3).join(" "))
  }
  await finish(h)
}

/* ------------------------------------------------------------------ phone */
async function phone(label, options = {}) {
  const h = await open(label, { width: 375, height: 812 }, options)
  const { page } = h
  try {
    await shot(page, `${label}-initial`)
    await page.evaluate(() => window.scrollTo(0, 520))
    await page.waitForTimeout(200)
    await shot(page, `${label}-midscroll`)
    // pointer drag from the queue, scrolling the page by the edge
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(200)
    const grip = page.getByRole("button", { name: /^Pick up Send November invoices/ })
    const gripAt = await center(grip)
    await page.mouse.move(gripAt.x, gripAt.y)
    await page.mouse.down()
    await page.mouse.move(gripAt.x + 10, gripAt.y - 10, { steps: 3 })
    await page.mouse.move(200, 30, { steps: 6 })
    for (let i = 0; i < 40; i += 1) {
      await page.waitForTimeout(100)
      const box = await cell(page, 930).boundingBox()
      if (box && box.y > 140 && box.y < 640) break
    }
    const box = await cell(page, 930).boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
    await page.waitForTimeout(200)
    await shot(page, `${label}-drag-pointer-mid`)
    const ghost = await page.locator('[class*="ghost"]').first().boundingBox()
    const viewport = page.viewportSize()
    check(`${label}: the drag ghost stays inside the viewport`, ghost !== null && ghost.x >= 0 && ghost.x + ghost.width <= viewport.width, JSON.stringify(ghost))
    await page.mouse.up()
    await page.waitForTimeout(250)
    check(`${label}: pointer drag with edge scrolling places the task`, (await startsAt(page, "Send November invoices")) === "930", `start=${await startsAt(page, "Send November invoices")}`)
    // bottom bar timer
    await page.getByRole("button", { name: "Start focus" }).last().click()
    await page.waitForTimeout(1500)
    await page.evaluate(() => window.scrollTo(0, 700))
    await page.waitForTimeout(300)
    await shot(page, `${label}-timer-running`)
    check(`${label}: bottom bar shows the running timer`, (await page.locator('[class*="miniDigits"]').textContent()) !== "")
    await page.getByRole("button", { name: "Stop focus" }).click()
    // dialog on the phone
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole("button", { name: "New task" }).last().click()
    await page.getByRole("dialog").waitFor()
    await page.waitForTimeout(300)
    await shot(page, `${label}-dialog-add`)
    await page.keyboard.press("Escape")
    await page.waitForTimeout(250)
    // keyboard preview on the phone
    await page.getByRole("button", { name: /^Pick up Read the caching paper/ }).focus()
    await page.keyboard.press("Enter")
    await page.keyboard.press("ArrowDown")
    await page.waitForTimeout(250)
    await shot(page, `${label}-drag-keyboard-preview`)
    await page.keyboard.press("Escape")
    // remove confirmation
    await page.getByRole("button", { name: "Remove", exact: true }).click()
    await page.getByRole("alertdialog").waitFor()
    await page.waitForTimeout(250)
    await shot(page, `${label}-remove-confirm`)
    await page.getByRole("button", { name: "Keep task" }).click()
  } catch (error) {
    check(`${label}: scenario ran to the end`, false, String(error).split("\n").slice(0, 3).join(" "))
    await shot(page, `${label}-failure`).catch(() => {})
  }
  await finish(h)
}

/* ------------------------------------------------------------------ tablet */
async function tablet(label, options = {}) {
  const h = await open(label, { width: 768, height: 1024 }, options)
  const { page } = h
  try {
    await shot(page, `${label}-initial`)
    const grip = page.getByRole("button", { name: /^Pick up Book the dentist/ })
    await dragPointer(page, grip, cell(page, 930), { shotName: `${label}-drag-pointer-mid`, release: false })
    await page.mouse.up()
    await page.waitForTimeout(250)
    check(`${label}: tablet pointer drag places the task`, (await startsAt(page, "Book the dentist")) === "930", `start=${await startsAt(page, "Book the dentist")}`)
    await page.getByRole("button", { name: /^Pick up Clear the inbox/ }).focus()
    await page.keyboard.press("Enter")
    await page.keyboard.press("ArrowDown")
    await page.waitForTimeout(250)
    await shot(page, `${label}-drag-keyboard-preview`)
  } catch (error) {
    check(`${label}: scenario ran to the end`, false, String(error).split("\n").slice(0, 3).join(" "))
  }
  await finish(h)
}

/* ------------------------------------------------------------------ reduced motion */
async function reducedProbe() {
  const h = await open("reduced-probe", { width: 1280, height: 800 }, { reducedMotion: "reduce" })
  const { page } = h
  const names = await page.evaluate(() => {
    const seg = document.querySelector('[class*="segment"]')
    const fill = document.querySelector('[class*="fillBar"]')
    return { animation: getComputedStyle(seg).animationName, transition: getComputedStyle(fill).transitionDuration }
  })
  check("reduced: card animations and fills are instant", names.animation === "none" && /^0s/.test(names.transition), JSON.stringify(names))
  await finish(h)
}

await desktop("desktop")
await commands("commands")
await traversal("keys")
await review("week-desktop", { width: 1280, height: 800 })
await review("week-phone", { width: 375, height: 812 })
await phone("phone")
await tablet("tablet")
await desktop("reduced-desktop", { reducedMotion: "reduce" })
await review("reduced-week", { width: 768, height: 1024 }, { reducedMotion: "reduce" })
await reducedProbe()
await closeBrowser()

log(failures === 0 && allProblems.length === 0 ? "ALL CLEAN" : `${failures} failed checks, ${allProblems.length} collected problems`)
writeFileSync(join(HERE, "interact-output.txt"), `${lines.join("\n")}\n`)
process.exit(failures === 0 && allProblems.length === 0 ? 0 : 1)
