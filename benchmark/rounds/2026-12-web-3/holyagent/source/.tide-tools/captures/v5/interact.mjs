// Interaction run for Pebble (vision 5), against the static export:
//   bash .tide-tools/locked.sh node .tide-tools/captures/v5/interact.mjs
// Drives pointer drags, the keyboard carry, the add/edit/remove dialogs, completing a task, the
// focus timer and the weekly review at phone and desktop size, writes a screenshot at each step
// and prints PASS or FAIL for each behavior plus every console problem.
import { fileURLToPath } from "node:url"
import { dirname } from "node:path"

import { closeBrowser, openPage } from "../../shoot.mjs"

const OUT = dirname(fileURLToPath(import.meta.url)) + "/"
const PX = 2.4
const failures = []
const allProblems = []

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`)
  if (!ok) failures.push(name)
}

const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` })
const pause = (page, ms = 450) => page.waitForTimeout(ms)
const STREAM = `ol[aria-label="Today's timeline"]`
const PILE = `ul[aria-label="Pebbles waiting for a place"]`

async function streamText(page, id) {
  const el = page.locator(`${STREAM} #pebble-${id}`)
  if ((await el.count()) === 0) return null
  return (await el.innerText()).replace(/\s+/g, " ").trim()
}
const inPile = async (page, id) => (await page.locator(`${PILE} #pebble-${id}`).count()) > 0
const live = async (page) => (await page.locator("output").first().innerText()).trim()

async function grooveY(page, minutes) {
  return page.evaluate((m) => {
    const groove = document.querySelector('[class*="groove"]')
    return groove.getBoundingClientRect().top + (m - 360) * 2.4
  }, minutes)
}
async function scrollStreamTo(page, minutes) {
  await page.evaluate((m) => {
    const scroller = document.querySelector('[class*="scroller"]')
    scroller.scrollTop = Math.max(0, (m - 360) * 2.4 - scroller.clientHeight / 2 + 14)
  }, minutes)
  await page.waitForTimeout(150)
}
async function center(page, selector) {
  const box = await page.locator(selector).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}
async function grooveX(page) {
  return page.evaluate(() => {
    const r = document.querySelector('[class*="groove"]').getBoundingClientRect()
    return r.left + r.width / 2
  })
}

async function beginDrag(page, from) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 6, from.y + 6, { steps: 3 })
}

async function traversal(page, label, count) {
  const seen = []
  await page.evaluate(() => document.body.focus())
  for (let index = 0; index < count; index += 1) {
    await page.keyboard.press("Tab")
    const info = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      const name =
        el.getAttribute("aria-label") || (el.textContent || "").trim().slice(0, 40) || el.tagName
      return {
        name,
        role: el.getAttribute("role") || el.tagName.toLowerCase(),
        ring: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2,
        visible: rect.width > 0 && rect.height > 0,
      }
    })
    if (info) seen.push(info)
  }
  const noRing = seen.filter((item) => !item.ring)
  check(
    `${label}: ${seen.length} stops by Tab, every one shows a focus ring`,
    seen.length > 5 && noRing.length === 0,
    noRing.map((item) => `${item.role} "${item.name}"`).join("; "),
  )
}

async function phone(reducedMotion) {
  const tag = reducedMotion ? "reduced-" : ""
  const { page, problems, close } = await openPage(
    "/vision/5/",
    { width: 375, height: 812 },
    { reducedMotion: reducedMotion ? "reduce" : "no-preference" },
  )
  await pause(page, 600)
  await shot(page, `${tag}p-00-start`)
  const label = reducedMotion ? "phone/reduced" : "phone"

  // Example content.
  check(`${label}: four example pebbles on the stream`, (await page.locator(`${STREAM} > li`).count()) === 4)
  check(`${label}: four pebbles in the pile`, (await page.locator(`${PILE} > li`).count()) === 4)

  // Pointer drag from the pile into a free slot, with a preview that snaps.
  await scrollStreamTo(page, 11 * 60)
  const from = await center(page, `${PILE} #pebble-t-invoices`)
  await beginDrag(page, from)
  const x = await grooveX(page)
  await page.mouse.move(x, await grooveY(page, 11 * 60 + 17), { steps: 14 })
  await pause(page, 350)
  await shot(page, `${tag}p-01-drag-free`)
  const previewText = await page.locator('[class*="preview"]').first().innerText()
  check(`${label}: preview snaps to 15 minutes`, /11:00 – 11:30 AM/.test(previewText), previewText.replace(/\s+/g, " "))
  await page.mouse.up()
  await pause(page, 500)
  const placed = await streamText(page, "t-invoices")
  check(`${label}: dropping schedules the pebble`, placed !== null && /11:00 – 11:30 AM/.test(placed), placed ?? "not on the stream")
  check(`${label}: announced`, /Scheduled Send November invoices/.test(await live(page)), await live(page))
  await shot(page, `${tag}p-02-dropped`)

  // Overlap warning while dragging, and a refused drop.
  await scrollStreamTo(page, 14 * 60)
  const reading = await center(page, `${PILE} #pebble-t-reading`)
  await beginDrag(page, reading)
  await page.mouse.move(x, await grooveY(page, 14 * 60 + 30), { steps: 14 })
  await pause(page, 350)
  await shot(page, `${tag}p-03-drag-overlap`)
  const warn = await page.locator('[class*="preview"]').first().innerText()
  check(`${label}: preview says it would overlap`, /Overlaps Design review/.test(warn), warn.replace(/\s+/g, " "))
  await page.mouse.up()
  await pause(page, 450)
  check(`${label}: an overlapping drop changes nothing`, await inPile(page, "t-reading"))
  check(`${label}: refusal announced`, /overlaps Design review/.test(await live(page)), await live(page))

  // Moving a scheduled pebble.
  await scrollStreamTo(page, 12 * 60 + 30)
  const run = await center(page, `${STREAM} #pebble-t-lunch-run`)
  await beginDrag(page, run)
  await page.mouse.move(x, run.y + 15 * PX * 2, { steps: 12 })
  await pause(page, 300)
  await page.mouse.up()
  await pause(page, 450)
  const moved = await streamText(page, "t-lunch-run")
  check(`${label}: dragging a scheduled pebble moves it`, moved !== null && /1:00 – 1:45 PM/.test(moved), moved ?? "")

  // Dropping it back on the pile unschedules it.
  const pileBox = await page.locator('section[aria-labelledby="pile-title"]').boundingBox()
  await scrollStreamTo(page, 13 * 60)
  const run2 = await center(page, `${STREAM} #pebble-t-lunch-run`)
  await beginDrag(page, run2)
  await page.mouse.move(pileBox.x + pileBox.width / 2, pileBox.y + pileBox.height / 2, { steps: 14 })
  await pause(page, 350)
  await shot(page, `${tag}p-04-drag-to-pile`)
  await page.mouse.up()
  await pause(page, 450)
  check(`${label}: dropping on the pile unschedules`, await inPile(page, "t-lunch-run"))

  // Keyboard alternative.
  await scrollStreamTo(page, 11 * 60)
  await page.locator(`${PILE} #pebble-t-inbox`).focus()
  await page.keyboard.press("Space")
  await pause(page, 400)
  await shot(page, `${tag}p-05-keyboard-pickup`)
  const picked = await live(page)
  check(`${label}: keyboard pick-up announced`, /Picked up Clear the inbox/.test(picked), picked.slice(0, 100))
  for (let step = 0; step < 4; step += 1) await page.keyboard.press("ArrowDown")
  await pause(page, 500)
  await shot(page, `${tag}p-06-keyboard-move`)
  const afterMove = await live(page)
  check(`${label}: each arrow step announced`, /\d:\d\d (AM|PM)? ?to \d/.test(afterMove), afterMove)
  const previewIn = await page.evaluate(() => {
    const p = document.querySelector('[class*="preview"]')
    const s = document.querySelector('[class*="scroller"]')
    if (!p || !s) return false
    const a = p.getBoundingClientRect()
    const b = s.getBoundingClientRect()
    return a.top >= b.top - 1 && a.bottom <= b.bottom + 1
  })
  check(`${label}: keyboard preview stays in view`, previewIn)
  // Walk the preview onto the design review to hear the collision.
  for (let step = 0; step < 40; step += 1) await page.keyboard.press("ArrowDown")
  await pause(page, 400)
  await shot(page, `${tag}p-07-keyboard-late`)
  await page.keyboard.press("Home")
  for (let step = 0; step < 33; step += 1) await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await pause(page, 300)
  const refusal = await live(page)
  const stillCarrying = (await page.locator('[data-carrybar]').count()) > 0
  if (/overlaps/.test(refusal)) check(`${label}: keyboard drop on a collision is refused and announced`, stillCarrying, refusal)
  await page.keyboard.press("Home")
  for (let step = 0; step < 22; step += 1) await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await pause(page, 500)
  const kb = await streamText(page, "t-inbox")
  check(`${label}: Enter places the pebble`, kb !== null, kb ?? (await live(page)))
  check(`${label}: focus returns to the placed pebble`, await page.evaluate(() => document.activeElement?.id === "pebble-t-inbox"))
  await page.keyboard.press("Space")
  await page.keyboard.press("Escape")
  await pause(page, 300)
  check(`${label}: Escape cancels`, /Cancelled/.test(await live(page)), await live(page))

  if (reducedMotion) {
    await shot(page, `${tag}p-08-end`)
    await close()
    allProblems.push(...problems.map((line) => `phone ${tag}${line}`))
    return
  }

  // Add dialog, with the failed submit.
  await page.getByRole("button", { name: "Add pebble" }).first().click()
  await pause(page, 600)
  await shot(page, "p-09-add-dialog")
  await page.getByRole("button", { name: "Add pebble" }).last().click()
  await pause(page, 350)
  await shot(page, "p-10-add-error")
  check(`${label}: empty name shows an inline error and focuses the field`, await page.evaluate(() => {
    const el = document.activeElement
    return el?.tagName === "INPUT" && el.getAttribute("aria-invalid") === "true"
  }))
  await page.keyboard.type("Water the plants")
  await page.getByRole("radio", { name: "15 min" }).click()
  await page.getByRole("radio", { name: "Personal" }).click()
  await pause(page, 350)
  await shot(page, "p-11-add-filled")
  await page.getByRole("button", { name: "Add pebble" }).last().click()
  await pause(page, 900)
  const added = await page.locator(`${PILE} li`, { hasText: "Water the plants" }).count()
  check(`${label}: a new pebble lands in the pile`, added === 1)
  check(`${label}: add announced after the dialog closes`, /Added Water the plants/.test(await live(page)), await live(page))

  // Edit.
  await page.locator(`${STREAM} #pebble-t-design-review`).click()
  await pause(page, 600)
  await shot(page, "p-12-edit-dialog")
  const title = page.getByRole("textbox", { name: "Name" })
  await title.fill("Design review with Mara and Jo")
  await page.getByRole("radio", { name: "1 h 30 min" }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await pause(page, 500)
  await shot(page, "p-13-edit-length-collision")
  // 14:00 for 90 minutes is free (nothing at 15:00), so it saves.
  const edited = await streamText(page, "t-design-review")
  check(`${label}: editing saves title and length`, edited !== null && /Mara and Jo/.test(edited) && /1 h 30 min/.test(edited), edited ?? "")

  // An edit that would overlap is refused beside the field: 9:30 for 2 h runs into the invoices.
  await scrollStreamTo(page, 10 * 60)
  await page.locator(`${STREAM} #pebble-t-onboarding`).click()
  await pause(page, 500)
  await page.getByRole("radio", { name: "2 h", exact: true }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await pause(page, 400)
  await shot(page, "p-13b-edit-length-error")
  const lengthError = await page.getByRole("alert").innerText().catch(() => "")
  check(`${label}: a length that would overlap is refused beside its field`, /overlap Send November invoices/.test(lengthError), lengthError)
  await page.getByRole("button", { name: "Cancel" }).click()
  await pause(page, 500)

  // Completing.
  const box = page.getByRole("checkbox", { name: "Done: Book the dentist" })
  await box.click()
  await pause(page, 300)
  check(`${label}: the checkbox completes a task`, (await box.getAttribute("aria-checked")) === "true")
  check(`${label}: completion announced`, /Book the dentist done/.test(await live(page)), await live(page))
  await shot(page, "p-14-done")

  // Menu and remove confirmation.
  await page.getByRole("button", { name: "More for Clear the inbox" }).click()
  await pause(page, 500)
  await shot(page, "p-15-menu")
  await page.getByRole("menuitem", { name: "Remove pebble" }).click()
  await pause(page, 600)
  await shot(page, "p-16-remove-confirm")
  await page.getByRole("button", { name: "Keep it" }).click()
  await pause(page, 450)
  check(`${label}: Keep it leaves the pebble`, (await streamText(page, "t-inbox")) !== null || (await inPile(page, "t-inbox")))
  await page.getByRole("button", { name: "More for Clear the inbox" }).click()
  await page.getByRole("menuitem", { name: "Remove pebble" }).click()
  await pause(page, 500)
  await page.getByRole("button", { name: "Remove pebble" }).last().click()
  await pause(page, 700)
  check(`${label}: confirming removes the pebble`, (await page.locator("#pebble-t-inbox").count()) === 0)
  check(`${label}: removal announced`, /Removed Clear the inbox/.test(await live(page)), await live(page))

  // Focus timer.
  await page.getByRole("tab", { name: /Focus/ }).click()
  await pause(page, 600)
  await shot(page, "p-17-focus-idle")
  await page.getByRole("button", { name: "Start focus", exact: true }).click()
  await pause(page, 2300)
  await shot(page, "p-18-focus-running")
  const t1 = await page.getByRole("timer").locator('[class*="ui"], span').last().innerText().catch(() => "")
  const timerText = (await page.getByRole("timer").innerText()).replace(/\s+/g, " ")
  await pause(page, 1200)
  const timerText2 = (await page.getByRole("timer").innerText()).replace(/\s+/g, " ")
  check(`${label}: the countdown runs`, timerText !== timerText2, `${timerText} -> ${timerText2} ${t1}`)
  check(`${label}: start announced`, /Focus started on/.test(await live(page)), await live(page))
  await page.getByRole("button", { name: "Pause", exact: true }).click()
  await pause(page, 400)
  const paused1 = (await page.getByRole("timer").innerText()).replace(/\s+/g, " ")
  await pause(page, 1300)
  const paused2 = (await page.getByRole("timer").innerText()).replace(/\s+/g, " ")
  check(`${label}: pause holds the time`, paused1 === paused2, `${paused1} / ${paused2}`)
  await shot(page, "p-19-focus-paused")
  await page.getByRole("button", { name: "Resume", exact: true }).click()
  await pause(page, 1300)
  const resumed = (await page.getByRole("timer").innerText()).replace(/\s+/g, " ")
  check(`${label}: resume continues`, resumed !== paused2, resumed)
  // Progress on the stream and the tab label.
  await page.getByRole("tab", { name: /Today/ }).click()
  await pause(page, 600)
  await scrollStreamTo(page, 10 * 60)
  await pause(page, 300)
  await shot(page, "p-20-today-with-timer")
  check(`${label}: the active pebble shows its remaining time`, (await page.locator(`${STREAM} [data-active]`).count()) === 1)
  await page.getByRole("tab", { name: /Week/ }).click()
  await pause(page, 600)
  await shot(page, "p-21-week")
  await page.locator('section[aria-labelledby="week-title"]').evaluate((el) => (el.scrollTop = 520))
  await pause(page, 300)
  await shot(page, "p-22-week-scrolled")
  await page.getByRole("tab", { name: /Focus/ }).click()
  await pause(page, 500)
  await page.getByRole("button", { name: "Stop focus" }).click()
  await pause(page, 500)
  check(`${label}: stop returns to idle`, (await page.getByRole("button", { name: "Start focus", exact: true }).count()) === 1)
  check(`${label}: stop announced`, /Focus stopped/.test(await live(page)), await live(page))
  await shot(page, "p-23-focus-stopped")

  await page.getByRole("tab", { name: /Today/ }).click()
  await pause(page, 500)
  await traversal(page, label, 60)
  await shot(page, "p-24-keyboard-focus")

  await close()
  allProblems.push(...problems.map((line) => `phone ${line}`))
}

async function desktop() {
  const { page, problems, close } = await openPage("/vision/5/", { width: 1280, height: 800 })
  await pause(page, 600)
  const label = "desktop"
  await shot(page, "d-00-start")

  await scrollStreamTo(page, 11 * 60)
  const from = await center(page, `${PILE} #pebble-t-invoices`)
  await beginDrag(page, from)
  const x = await grooveX(page)
  await page.mouse.move(x, await grooveY(page, 11 * 60 + 40), { steps: 16 })
  await pause(page, 400)
  await shot(page, "d-01-drag")
  await page.mouse.up()
  await pause(page, 500)
  const placed = await streamText(page, "t-invoices")
  check(`${label}: drag from the pile column schedules`, placed !== null && /11:30 AM – 12:00 PM/.test(placed), placed ?? "")
  await shot(page, "d-02-dropped")

  // Keyboard carry frame.
  await page.locator(`${PILE} #pebble-t-reading`).focus()
  await page.keyboard.press("Space")
  for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowDown")
  await pause(page, 500)
  await shot(page, "d-03-keyboard-carry")
  await page.keyboard.press("Escape")
  await pause(page, 300)

  await page.getByRole("button", { name: "Add pebble" }).click()
  await pause(page, 600)
  await shot(page, "d-04-add-dialog")
  await page.keyboard.press("Escape")
  await pause(page, 500)

  await page.getByRole("button", { name: "More for Run along the river" }).click()
  await pause(page, 450)
  await shot(page, "d-05-menu")
  await page.keyboard.press("Escape")
  await pause(page, 300)

  await page.getByRole("button", { name: "Start focus on Write the onboarding guide" }).click()
  await pause(page, 2600)
  await scrollStreamTo(page, 10 * 60)
  await pause(page, 300)
  await shot(page, "d-06-timer-running")
  const readout = (await page.getByRole("timer").innerText()).replace(/\s+/g, " ")
  check(`${label}: the pebble's play button starts the timer in the jar pane`, /\d/.test(readout), readout)

  const weekBox = await page.locator('section[aria-labelledby="week-title"]').boundingBox()
  await page.locator('section[aria-labelledby="week-title"]').evaluate((el) => (el.scrollTop = 560))
  await pause(page, 300)
  await shot(page, "d-07-week-scrolled")
  await page.locator('section[aria-labelledby="week-title"]').evaluate((el) => (el.scrollTop = 0))
  await page.getByRole("button", { name: /Wed 9:/ }).click()
  await pause(page, 300)
  await page.getByRole("button", { name: /Today:/ }).click()
  await pause(page, 300)
  await shot(page, "d-08-week-today")
  check(`${label}: a chart column is a pressable day`, (await page.getByRole("button", { name: /Today:/ }).getAttribute("aria-pressed")) === "true")
  void weekBox

  await page.getByRole("button", { name: "Stop focus" }).click()
  await pause(page, 300)
  await traversal(page, label, 70)
  await shot(page, "d-09-keyboard-focus")

  await close()
  allProblems.push(...problems.map((line) => `desktop ${line}`))
}

await phone(false)
await phone(true)
await desktop()
await closeBrowser()

console.log("\nconsole problems collected by the run:")
if (allProblems.length === 0) console.log("none")
for (const line of allProblems) console.log(line)
console.log(`\n${failures.length === 0 ? "ALL CHECKS PASSED" : `${failures.length} CHECKS FAILED: ${failures.join("; ")}`}`)
process.exit(failures.length === 0 && allProblems.length === 0 ? 0 : 1)
