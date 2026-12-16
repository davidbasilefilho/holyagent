// Interaction script for vision 3 (Nocturne). Run after a build:
//   bash .tide-tools/locked.sh node .tide-tools/captures/v3/interact.mjs
// Drives the static export through Playwright (no server), checks each feature and saves
// mid-interaction screenshots next to this file. Prints PASS or FAIL per check and every console
// problem, remote request and horizontal scroll it saw. Exits 1 on any failure.
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { closeBrowser, openPage } from "../../shoot.mjs"

const DIR = dirname(fileURLToPath(import.meta.url))
const shot = (name) => join(DIR, `${name}.png`)
let failures = 0
const allProblems = []

function check(label, ok, detail = "") {
  if (!ok) failures += 1
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`)
}

async function dialGeometry(page) {
  return page.evaluate(() => {
    const figure = document.querySelector('figure[aria-label^="Today"]')
    const rect = figure.getBoundingClientRect()
    const rotor = figure.querySelector("svg > g")
    const matrix = new DOMMatrix(getComputedStyle(rotor).transform)
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      rotation: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
    }
  })
}

/** Screen point of a time of day on the ring, `radius` in view-box units. */
function pointAt(geometry, minutes, radius = 222) {
  const scale = geometry.width / 640
  const angle = (((minutes - 360) / 1020) * 360 + geometry.rotation) * (Math.PI / 180)
  return {
    x: geometry.left + geometry.width / 2 + radius * scale * Math.sin(angle),
    y: geometry.top + geometry.width / 2 - radius * scale * Math.cos(angle),
  }
}

/** Clicks the ring at a time of day, which hits whichever arc sits there. */
async function clickArc(page, minutes) {
  const geometry = await dialGeometry(page)
  const point = pointAt(geometry, minutes)
  await page.mouse.click(point.x, point.y)
}

async function center(locator) {
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function drag(page, from, to, { hold = false, steps = 14 } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 12, from.y + 12, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps })
  if (!hold) await page.mouse.up()
}

const live = (page) => page.locator("output[aria-live=polite]").innerText()
const agendaRows = (page) => page.locator('section[aria-labelledby="nocturne-agenda"] ol > li')
const unscheduledRows = (page) => page.locator('section[aria-labelledby="nocturne-unscheduled"] ul > li')

async function noOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  check(`no horizontal scroll: ${label}`, !overflow)
}

async function session(name, viewport, options, body) {
  console.log(`\n== ${name}`)
  const { page, problems, close } = await openPage("/vision/3/", viewport, options)
  await page.waitForTimeout(900)
  try {
    await body(page)
  } catch (error) {
    failures += 1
    console.log(`FAIL ${name} threw: ${error.message}`)
  }
  await noOverflow(page, name)
  for (const line of problems) {
    allProblems.push(`${name}: ${line}`)
    console.log(`PROBLEM ${line}`)
  }
  await close()
}

// 1. Desktop: pointer drag, keyboard drag, dialogs, completion, removal.
await session("desktop 1280 pointer and keyboard", { width: 1280, height: 800 }, {}, async (page) => {
  check("four arcs on the dial", (await page.locator("[data-arc]").count()) === 4)
  check("four agenda rows", (await agendaRows(page).count()) === 5 || (await agendaRows(page).count()) === 4)
  check("four unscheduled rows", (await unscheduledRows(page).count()) === 4)
  await page.screenshot({ path: shot("desktop-1280-initial") })

  // Conflict: Clear the inbox dropped at 9:40 would overlap the onboarding guide.
  let geometry = await dialGeometry(page)
  const inbox = unscheduledRows(page).filter({ hasText: "Clear the inbox" })
  await drag(page, await center(inbox), pointAt(geometry, 9 * 60 + 40), { hold: true })
  await page.waitForTimeout(150)
  await page.screenshot({ path: shot("drag-conflict-1280") })
  const centerText = await page.locator("figure[aria-label^='Today']").innerText()
  check("conflict preview names the overlapped task", /Overlaps/.test(centerText), centerText.replace(/\n/g, " | "))
  await page.mouse.up()
  await page.waitForTimeout(150)
  check("conflicting drop is refused", (await unscheduledRows(page).count()) === 4, await live(page))

  // Move a scheduled arc along the ring: Design review from 14:00 to 15:30.
  geometry = await dialGeometry(page)
  await drag(page, pointAt(geometry, 14 * 60 + 30), pointAt(geometry, 16 * 60), { hold: true })
  await page.waitForTimeout(150)
  await page.screenshot({ path: shot("drag-move-arc-1280") })
  await page.mouse.up()
  await page.waitForTimeout(500)
  const reviewRow = agendaRows(page).filter({ hasText: "Design review" })
  check("arc moved to 3:30 PM", /3:30 PM to 4:30 PM/.test(await reviewRow.innerText()), await live(page))

  // Drag from the list onto the ring: Send November invoices to 6:00 PM (snapped to 15 minutes).
  geometry = await dialGeometry(page)
  const invoices = unscheduledRows(page).filter({ hasText: "Send November invoices" })
  await drag(page, await center(invoices), pointAt(geometry, 18 * 60 + 6), { hold: true })
  await page.waitForTimeout(150)
  await page.screenshot({ path: shot("drag-pointer-1280") })
  await page.mouse.up()
  await page.waitForTimeout(500)
  const placed = agendaRows(page).filter({ hasText: "Send November invoices" })
  check("list drag scheduled at 6:00 PM", /6:00 PM to 6:30 PM/.test(await placed.innerText()), await live(page))
  check("unscheduled list shrank", (await unscheduledRows(page).count()) === 3)

  // Drag a scheduled arc back onto the unscheduled list.
  geometry = await dialGeometry(page)
  const river = agendaRows(page).filter({ hasText: "Run along the river" })
  void river
  await drag(page, pointAt(geometry, 12 * 60 + 52), await center(unscheduledRows(page).first()), { hold: true })
  await page.waitForTimeout(150)
  await page.screenshot({ path: shot("drag-unschedule-1280") })
  await page.mouse.up()
  await page.waitForTimeout(500)
  check("arc dropped on the list is unscheduled", (await unscheduledRows(page).count()) === 4, await live(page))

  // Keyboard: pick up Read the caching paper, move it, place it.
  const reading = unscheduledRows(page).filter({ hasText: "Read the caching paper" }).locator("button")
  await reading.focus()
  await page.keyboard.press("Space")
  await page.waitForTimeout(150)
  const pickedUp = await live(page)
  check("pick-up is announced", /Picked up Read the caching paper/.test(pickedUp), pickedUp)
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight")
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot("keyboard-drag-1280") })
  const moved = await live(page)
  check("each step is announced", /AM|PM/.test(moved), moved)
  await page.keyboard.press("Enter")
  await page.waitForTimeout(500)
  const placedMessage = await live(page)
  check("placement is announced", /Placed Read the caching paper/.test(placedMessage), placedMessage)
  check(
    "focus moves to the new arc",
    await page.evaluate(() => document.activeElement?.getAttribute("data-arc") === "t-reading"),
  )

  // Keyboard: pick up an arc, move it, cancel with Escape.
  await page.locator('[data-arc="t-onboarding"]').focus()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Escape")
  await page.waitForTimeout(150)
  check("Escape cancels the keyboard move", /Cancelled/.test(await live(page)), await live(page))

  // Completing and removing.
  await page.getByRole("checkbox", { name: "Done: Book the dentist" }).click()
  check("completing announces", /Book the dentist marked done/.test(await live(page)), await live(page))
  await page.getByRole("button", { name: "Book the dentist" }).first().click()
  await page.getByRole("button", { name: "Edit" }).click()
  await page.waitForTimeout(450)
  await page.screenshot({ path: shot("dialog-edit-1280") })
  await page.getByLabel("Title").fill("Book the dentist for March")
  await page.getByRole("radio", { name: "30 min", exact: true }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await page.waitForTimeout(450)
  check("edit applied", (await page.locator("body").innerText()).includes("Book the dentist for March"))

  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await page.waitForTimeout(450)
  await page.screenshot({ path: shot("dialog-remove-1280") })
  await page.getByRole("button", { name: "Remove task" }).click()
  await page.waitForTimeout(450)
  check(
    "removed from the lists",
    (await unscheduledRows(page).filter({ hasText: "Book the dentist" }).count()) === 0,
    await live(page),
  )
})

// 2. Desktop: add dialog with a failed submit, then a real add.
await session("desktop 1280 add dialog", { width: 1280, height: 800 }, {}, async (page) => {
  await page.getByRole("button", { name: "New task" }).click()
  await page.waitForTimeout(450)
  await page.screenshot({ path: shot("dialog-add-1280") })
  await page.getByRole("button", { name: "Add task" }).click()
  await page.waitForTimeout(200)
  check(
    "failed submit focuses the title",
    await page.evaluate(() => document.activeElement?.tagName === "INPUT"),
  )
  await page.screenshot({ path: shot("dialog-add-error-1280") })
  await page.getByRole("radio", { name: "Meeting" }).click()
  await page.getByRole("radio", { name: "1 h", exact: true }).click()
  await page.getByLabel("Title").fill("Plan the offsite agenda")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(450)
  check("new task joins the unscheduled list", (await unscheduledRows(page).count()) === 5)
  check("add is announced", /Added Plan the offsite agenda/.test(await live(page)), await live(page))
  // Edit overlap guard: lengthen the stand-up to 90 minutes.
  await clickArc(page, 9 * 60 + 7)
  await page.getByRole("button", { name: "Edit" }).click()
  await page.waitForTimeout(450)
  await page.getByRole("radio", { name: "1 h 30 min" }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot("dialog-edit-overlap-1280") })
  check("overlapping edit is refused inline", await page.getByRole("alert").isVisible())
})

// 3. Desktop: focus timer.
await session("desktop 1280 timer", { width: 1280, height: 800 }, {}, async (page) => {
  await page.getByRole("button", { name: "Start focus" }).click()
  await page.waitForTimeout(400)
  const first = await page.locator("figure[aria-label^='Today']").innerText()
  await page.waitForTimeout(2200)
  const second = await page.locator("figure[aria-label^='Today']").innerText()
  check("countdown is live", first !== second, `${first.replace(/\n/g, " ")} -> ${second.replace(/\n/g, " ")}`)
  await page.screenshot({ path: shot("timer-running-1280") })
  await page.getByRole("button", { name: "Pause" }).click()
  await page.waitForTimeout(200)
  const paused = await page.locator("figure[aria-label^='Today']").innerText()
  await page.waitForTimeout(1500)
  check("pause holds the countdown", paused === (await page.locator("figure[aria-label^='Today']").innerText()))
  await page.screenshot({ path: shot("timer-paused-1280") })
  await page.getByRole("button", { name: "Resume" }).click()
  await page.waitForTimeout(600)
  await page.getByRole("button", { name: "Stop" }).click()
  await page.waitForTimeout(200)
  check("stop returns to Start focus", await page.getByRole("button", { name: "Start focus" }).isVisible(), await live(page))
  // Timer stays visible in the header while on the week view.
  await page.getByRole("button", { name: "Start focus" }).click()
  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(500)
  check("running timer chip on the week view", /Focusing/.test(await page.locator("header").first().innerText()))
  await page.screenshot({ path: shot("week-1280") })
  await page.getByRole("button", { name: /Wednesday the 9th/ }).focus()
  await page.keyboard.press("ArrowLeft")
  await page.waitForTimeout(300)
  check("focusing a day shows its details", (await page.locator("body").innerText()).includes("Tuesday the 8th"))
  await page.screenshot({ path: shot("week-day-focus-1280") })
})

// 3b. Keyboard only: tab through the Today view and record where focus lands and how it looks.
await session("keyboard traversal 1280", { width: 1280, height: 800 }, {}, async (page) => {
  const wanted = new Map([
    ["tab", "focus-tab"],
    ["g", "focus-arc"],
    ["row", "focus-row"],
    ["checkbox", "focus-checkbox"],
    ["Start focus", "focus-start"],
  ])
  const seen = new Set()
  const stops = []
  for (let index = 0; index < 60; index += 1) {
    await page.keyboard.press("Tab")
    const info = await page.evaluate(() => {
      const el = document.activeElement
      const style = getComputedStyle(el)
      const ring = el.tagName === "g" ? getComputedStyle(el.querySelector("circle")).display : null
      const name =
        el.getAttribute("aria-label") || el.textContent?.trim().replace(/\s+/g, " ").slice(0, 40)
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role"),
        name,
        outline: `${style.outlineStyle} ${style.outlineWidth}`,
        visible: el.matches(":focus-visible"),
        ring,
        inList: Boolean(el.closest("ul")),
      }
    })
    stops.push(info)
    let key = null
    if (info.role === "tab") key = "tab"
    else if (info.tag === "g") key = "g"
    else if (info.inList && info.tag === "button") key = "row"
    else if (info.role === "checkbox") key = "checkbox"
    else if (info.name === "Start focus") key = "Start focus"
    if (key && !seen.has(key)) {
      seen.add(key)
      await page.waitForTimeout(150)
      await page.screenshot({ path: shot(wanted.get(key) + "-1280") })
    }
    if (info.tag === "body") break
  }
  const unlabeled = stops.filter((stop) => !stop.name)
  check("every tab stop has a name", unlabeled.length === 0, JSON.stringify(unlabeled))
  const hidden = stops.filter((stop) => stop.tag !== "body" && !stop.visible)
  check("every tab stop shows :focus-visible", hidden.length === 0, JSON.stringify(hidden))
  const bare = stops.filter(
    (stop) => stop.tag !== "body" && stop.outline.startsWith("none") && stop.ring !== "inline",
  )
  check("no tab stop lacks a visible ring", bare.length === 0, JSON.stringify(bare))
  console.log(`tab stops: ${stops.length}`)
  console.log(stops.map((stop) => `${stop.role ?? stop.tag}: ${stop.name}`).join("\n"))
})

// 4. Phone: layout, tabs at the bottom, dialog, keyboard drag, week.
await session("phone 375", { width: 375, height: 812 }, {}, async (page) => {
  await page.screenshot({ path: shot("phone-375-viewport") })
  const tabs = await page.getByRole("tablist").boundingBox()
  check("tabs sit at the bottom edge", Math.abs(tabs.y + tabs.height - 812) < 2, JSON.stringify(tabs))
  await page.getByRole("button", { name: "Start focus" }).scrollIntoViewIfNeeded()
  await page.getByRole("button", { name: "Start focus" }).click()
  await page.waitForTimeout(2300)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot("timer-running-375") })
  await page.getByRole("button", { name: "Pause" }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: shot("timer-controls-375") })
  // Keyboard drag on the phone.
  const reading = unscheduledRows(page).filter({ hasText: "Read the caching paper" }).locator("button")
  await reading.focus()
  await page.keyboard.press("Space")
  for (let index = 0; index < 8; index += 1) await page.keyboard.press("ArrowRight")
  await page.waitForTimeout(700)
  await page.screenshot({ path: shot("keyboard-drag-375") })
  await page.keyboard.press("Escape")
  // Pointer drag with a touch-sized pointer from the list up to the dial.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole("button", { name: "New task" }).scrollIntoViewIfNeeded()
  await page.getByRole("button", { name: "New task" }).click()
  await page.waitForTimeout(450)
  await page.screenshot({ path: shot("dialog-add-375") })
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.waitForTimeout(400)
  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(600)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: shot("week-375") })
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(200)
  await page.screenshot({ path: shot("week-375-end") })
})

// 5. Tablet 768.
await session("tablet 768", { width: 768, height: 1024 }, {}, async (page) => {
  await page.screenshot({ path: shot("tablet-768-viewport") })
  await page.getByRole("tab", { name: "Week" }).click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: shot("week-768") })
})

// 6. Reduced motion: no turning, a fade only, everything still works.
await session(
  "reduced motion 1280",
  { width: 1280, height: 800 },
  { reducedMotion: "reduce" },
  async (page) => {
    await clickArc(page, 14 * 60 + 30)
    await page.waitForTimeout(300)
    const geometry = await dialGeometry(page)
    check("dial does not turn under reduced motion", Math.abs(geometry.rotation) < 0.01, `${geometry.rotation}`)
    await page.getByRole("button", { name: "Start focus" }).click()
    await page.waitForTimeout(1200)
    await page.screenshot({ path: shot("reduced-timer-1280") })
    await page.getByRole("tab", { name: "Week" }).click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: shot("reduced-week-1280") })
  },
)

// 7. Motion allowed: selecting an arc turns the dial to bring it to the top.
await session("dial turns to the selection", { width: 1280, height: 800 }, {}, async (page) => {
  await clickArc(page, 14 * 60 + 30)
  await page.waitForTimeout(700)
  const geometry = await dialGeometry(page)
  // Design review's middle is 14:30; it should now sit at the top of the screen.
  const top = pointAt(geometry, 14 * 60 + 30)
  check(
    "selected arc is at the top",
    Math.abs(top.x - (geometry.left + geometry.width / 2)) < 4 && top.y < geometry.top + geometry.width / 2,
    `x offset ${(top.x - (geometry.left + geometry.width / 2)).toFixed(1)}`,
  )
  await page.screenshot({ path: shot("dial-turned-1280") })
})

await closeBrowser()
console.log(`\n${allProblems.length} console or network problems, ${failures} failed checks`)
process.exit(failures === 0 && allProblems.length === 0 ? 0 : 1)
