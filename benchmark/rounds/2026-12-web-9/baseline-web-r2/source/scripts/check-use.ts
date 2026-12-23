import { mkdir, stat } from "node:fs/promises"
import { join } from "node:path"

import type { Locator, Page } from "playwright"

import { launchBrowser, scanViolations, staticCandidates } from "./axe-scan"

// Uses every vision of the built export the way a person would, and says what does not work:
// dragging, keyboard placing, adding, editing, completing, removing and undoing, the timer, the
// week, the console, and axe in the states those lead to. Run it after `bun run build`:
// `bun scripts/check-use.ts [vision...]`. Exits 1 when anything failed.

const ORIGIN = "http://localhost"
const root = join(import.meta.dirname, "..")
const out = join(root, "out")
const shots = join(root, ".next", "shots")
const visions = process.argv.slice(2).map(Number)
const failures: Array<string> = []

interface Vision {
  readonly add: RegExp
  /** The words of "put on the timeline", "unschedule" and "place here". */
  readonly place: RegExp
  readonly unschedule: RegExp
  readonly confirm: string
  readonly surface: string
}

const VISIONS: Record<number, Vision> = {
  1: {
    add: /^Add task$/,
    place: /^(Schedule|Move to another time)$/,
    unschedule: /^Return to inbox$/,
    confirm: "Place here",
    surface: '[class*="surface"]',
  },
  2: {
    add: /^Add a task$/,
    place: /^(Set a time|Move)$/,
    unschedule: /^To the bank$/,
    confirm: "Set afloat",
    surface: '[class*="band"]',
  },
  3: {
    add: /^Add task$/,
    place: /^(Set hour|Move)$/,
    unschedule: /^Unschedule$/,
    confirm: "Place here",
    surface: "svg[role=img]",
  },
  4: {
    add: /^Add a task$/,
    place: /^(Place|Move)$/,
    unschedule: /^To queue$/,
    confirm: "Punch in",
    surface: '[class*="cells"]',
  },
  5: {
    add: /^Add a task$/,
    place: /^(Set in stream|Move)$/,
    unschedule: /^To the pile$/,
    confirm: "Drop it here",
    surface: '[class*="water"]',
  },
}

const open = async (vision: number, width: number, reducedMotion: "reduce" | "no-preference") => {
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    reducedMotion,
    hasTouch: width < 700,
  })
  await context.route(`${ORIGIN}/**`, async (route) => {
    for (const path of staticCandidates(out, new URL(route.request().url()).pathname) ?? [])
      if ((await stat(path).catch(() => undefined))?.isFile() === true)
        return route.fulfill({ path })
    return route.fulfill({ status: 404, body: "" })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  const log = (text: string) => failures.push(`vision ${vision} at ${width}: ${text}`)
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") log(message.text())
  })
  page.on("pageerror", (error) => log(error.message))
  page.on("requestfailed", (request) => log(`failed ${request.url()}`))
  await page.goto(`${ORIGIN}/vision/${vision}/`, { waitUntil: "load" })
  await page.waitForTimeout(700)
  return { page, log, close: () => context.close() }
}

const taskButton = (page: Page, name: string) =>
  page.locator("[data-task-button]:visible").filter({ hasText: name }).first()

const axe = async (page: Page, log: (text: string) => void, state: string) => {
  await page.waitForTimeout(900)
  for (const violation of await scanViolations(page, false))
    log(`axe ${state}: ${violation.rule} (${violation.impact}) ${violation.targets.join(" | ")}`)
}

const centre = async (locator: Locator) => {
  const box = await locator.boundingBox()
  if (box === null) throw new Error("not on screen")
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

/** The steps that need no other step before them, so each part can have a page of its own. */
type Part = "tasks" | "focus" | "out"
const LATER_PARTS: Readonly<Record<string, Part>> = {
  "focus timer": "focus",
  week: "focus",
  "time running out": "out",
}

const run = async (vision: number, width: number, part: Part) => {
  const words = VISIONS[vision]
  if (words === undefined) return
  const { page, log, close } = await open(vision, width, "no-preference")
  const narrow = width < 700
  const step = async (name: string, act: () => Promise<unknown>) => {
    if (name !== "page fits" && (LATER_PARTS[name] ?? "tasks") !== part) return
    await act().catch(async (error: unknown) => {
      log(
        `${name}: ${error instanceof Error ? error.message.split("\n").slice(0, 3).join(" ") : String(error)}`,
      )
      await page.screenshot({
        path: join(shots, `fail-v${vision}-${width}-${name.replace(/\W+/g, "-")}.png`),
      })
      await page.keyboard.press("Escape")
    })
  }
  const expect = (truth: boolean, text: string) => {
    if (!truth) throw new Error(text)
  }
  const go = async (view: string) => {
    if (!narrow) return
    const button = page.locator("nav button:visible").filter({ hasText: view }).first()
    if ((await button.count()) > 0) await button.click()
    await page.waitForTimeout(500)
  }
  const list = vision === 1 ? "Inbox" : "Pile"
  const timeline = vision === 1 ? "Day" : "Stream"
  /** Presses one of a task's actions, wherever the vision keeps them. */
  const action = async (task: string, name: RegExp) => {
    await taskButton(page, task).click()
    await page.waitForTimeout(350)
    await page.locator("button:visible").filter({ hasText: name }).last().click()
    await page.waitForTimeout(400)
  }
  const status = () =>
    page
      .locator("output")
      .allTextContents()
      .then((all) => all.join(" | "))

  if (!narrow)
    await step("drag from the list", async () => {
      const from = await centre(taskButton(page, "Read chapter four"))
      const surface = await centre(page.locator(words.surface).first())
      const to =
        vision === 1
          ? { x: surface.x, y: 470 }
          : vision === 2
            ? { x: surface.box.x + surface.box.width * 0.62, y: surface.y }
            : vision === 3
              ? {
                  x: surface.x + surface.box.width * 0.1,
                  y: surface.box.y + surface.box.height * 0.88,
                }
              : vision === 4
                ? {
                    x: surface.box.x + surface.box.width * 0.7,
                    y: surface.box.y + 5.5 * (surface.box.height / 18),
                  }
                : { x: surface.x, y: surface.box.y + surface.box.height - 230 }
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + 12, from.y + 8, { steps: 3 })
      await page.mouse.move(to.x, to.y, { steps: 12 })
      await page.waitForTimeout(200)
      await page.screenshot({ path: join(shots, `use-v${vision}-${width}-drag.png`) })
      await page.mouse.up()
      await page.waitForTimeout(700)
      expect((await status()).includes("Read chapter four is set for"), `said "${await status()}"`)
    })

  if (!narrow)
    await step("drag back to the list", async () => {
      if (vision === 3) return
      const from = await centre(taskButton(page, "Read chapter four"))
      const to = await centre(taskButton(page, "Book the dentist"))
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + 12, from.y + 8, { steps: 3 })
      await page.mouse.move(to.x, to.y, { steps: 10 })
      await page.mouse.up()
      await page.waitForTimeout(700)
      expect((await status()).includes("is unscheduled"), `said "${await status()}"`)
    })

  await step("place by keyboard", async () => {
    await go(list)
    await taskButton(page, "Book the dentist").focus()
    await page.keyboard.press("Enter")
    await page.waitForTimeout(400)
    if (vision === 1 && narrow) {
      await page.locator("button:visible").filter({ hasText: words.place }).last().focus()
    } else {
      await page.locator("button:visible").filter({ hasText: words.place }).last().focus()
    }
    if (vision === 3 || vision === 4 || (vision === 1 && !narrow))
      await page.locator('button:visible[aria-label$="Book the dentist"]').first().focus()
    await page.keyboard.press("Enter")
    await page.waitForTimeout(500)
    const bar = page.getByRole("group", { name: "Placing Book the dentist" })
    expect(await bar.isVisible(), "no placing controls")
    expect(
      (await page.evaluate(() => document.activeElement?.textContent)) === words.confirm,
      `focus is on "${await page.evaluate(() => document.activeElement?.textContent ?? "")}"`,
    )
    const before = await bar.locator("output").textContent()
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("ArrowRight")
    await page.waitForTimeout(300)
    expect(before !== (await bar.locator("output").textContent()), "arrow keys did not move it")
    // The outline has to stay in view while it is moved, clear of the controls that move it.
    const inView = async () => {
      await page.waitForTimeout(700)
      const slot = await page
        .locator('[class*="_slot"]:not([class*="lengthSlot"]), [class*="_target"]')
        .first()
        .boundingBox()
      const controls = await bar.boundingBox()
      expect(
        slot !== null &&
          controls !== null &&
          slot.x >= -1 &&
          slot.x + slot.width <= width + 1 &&
          slot.y >= -1 &&
          slot.y + slot.height <= 801 &&
          (slot.y + slot.height <= controls.y + 1 || slot.y >= controls.y + controls.height),
        `the outline is out of view: ${JSON.stringify({ slot, controls })}`,
      )
    }
    if (vision !== 3) await inView()
    await page.screenshot({ path: join(shots, `use-v${vision}-${width}-placing.png`) })
    if (vision !== 3) {
      await page.keyboard.press("End")
      await inView()
    }
    if (vision === 3)
      while ((await bar.locator("output").textContent())?.includes("taken") === true)
        await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Enter")
    await page.waitForTimeout(600)
    expect((await status()).includes("Book the dentist is set for"), `said "${await status()}"`)
    const focused = await page.evaluate(() => document.activeElement?.textContent ?? "")
    expect(focused.includes("Book the dentist"), `focus after placing is on "${focused}"`)
  })

  await step("add a task", async () => {
    await go(list)
    await page.locator("button:visible").filter({ hasText: words.add }).first().click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: "Add task" }).click()
    expect((await dialog.textContent())?.includes("Give the task a name") === true, "no name error")
    await dialog.getByLabel("Task", { exact: true }).fill("Water the ferns")
    await dialog.getByRole("radio", { name: "Home" }).click()
    await dialog.getByLabel("Start").selectOption("12:45")
    expect(
      (await dialog.textContent())?.includes("Lunch with Priya is there") === true,
      "no overlap error",
    )
    await page.screenshot({ path: join(shots, `use-v${vision}-${width}-form.png`) })
    if (width === 1280) await axe(page, log, "form")
    await dialog.getByLabel("Start").selectOption("06:00")
    await dialog.getByRole("button", { name: "Add task" }).click()
    await page.waitForTimeout(700)
    expect(!(await dialog.isVisible()), "dialog stayed open")
    await go(timeline)
    expect((await taskButton(page, "Water the ferns").count()) === 1, "not in the day")
  })

  await step("edit a task", async () => {
    await go(timeline)
    await action("Water the ferns", /^Edit$/)
    const dialog = page.getByRole("dialog").filter({ hasText: "Edit task" })
    await dialog.getByLabel("Task", { exact: true }).fill("Water the roses")
    await dialog.getByRole("button", { name: "Save changes" }).click()
    await page.waitForTimeout(700)
    await go(timeline)
    expect((await taskButton(page, "Water the roses").count()) === 1, "name did not change")
  })

  await step("complete a task", async () => {
    await go(timeline)
    await action("Water the roses", /^(Mark done|Done)$/)
    expect((await status()).includes("Water the roses is done"), `said "${await status()}"`)
  })

  await step("remove and undo", async () => {
    await go(timeline)
    await action("Water the roses", /^Remove$/)
    expect((await taskButton(page, "Water the roses").count()) === 0, "still there")
    await page.getByRole("button", { name: "Undo" }).click()
    await page.waitForTimeout(500)
    await go(timeline)
    expect((await taskButton(page, "Water the roses").count()) === 1, "undo did not bring it back")
  })

  await step("unschedule", async () => {
    await go(timeline)
    await action("Cook dinner", words.unschedule)
    expect((await status()).includes("is unscheduled"), `said "${await status()}"`)
  })

  await step("focus timer", async () => {
    await go(timeline)
    await action("Revise the tide tables", /^Start focus$/)
    await go(vision === 1 ? "Focus" : "Jar")
    const timer = page.getByRole("timer")
    const first = await timer.textContent()
    await page.waitForTimeout(1600)
    expect(first !== (await timer.textContent()), "the timer does not count")
    if (vision === 1) await go("Inbox")
    await page.getByRole("switch").click()
    await page.waitForTimeout(4000)
    if (vision === 1) await go("Focus")
    await page.screenshot({ path: join(shots, `use-v${vision}-${width}-running.png`) })
    if (width === 1280) await axe(page, log, "running")
    await page
      .locator("button:visible")
      .filter({ hasText: /^Pause$/ })
      .last()
      .click()
    const paused = await timer.textContent()
    await page.waitForTimeout(500)
    expect(paused === (await timer.textContent()), "pause does not hold the timer")
    await page
      .locator("button:visible")
      .filter({ hasText: /^Resume$/ })
      .last()
      .click()
    await page.waitForTimeout(400)
    expect(paused !== (await timer.textContent()), "resume does not run the timer")
    await page
      .locator("button:visible")
      .filter({ hasText: /^Stop$/ })
      .last()
      .click()
    await page.waitForTimeout(300)
    expect((await status()).includes("Focus stopped"), `said "${await status()}"`)
    if (vision === 1) await go("Inbox")
    await page.getByRole("switch").click()
  })

  await step("time running out", async () => {
    if (narrow) return
    await page.getByRole("switch").click()
    // The shortest task: its fifteen minutes pass in as many seconds.
    await action("Book the dentist", /^Start focus$/)
    await page
      .locator("output")
      .filter({ hasText: "Time is up" })
      .first()
      .waitFor({ state: "attached", timeout: 25_000 })
    await page.screenshot({ path: join(shots, `use-v${vision}-${width}-up.png`) })
    await page.getByRole("switch").click()
  })

  await step("week", async () => {
    if (vision === 5) await go("Week")
    else
      await page
        .getByRole("tab", { name: "Week" })
        .or(page.getByRole("button", { name: /week/i }))
        .first()
        .click()
    await page.waitForTimeout(1200)
    for (const day of ["Tue", "Sat"])
      expect((await page.locator("body").innerText()).includes(day), `no ${day} in the week`)
    if (width === 1280) await axe(page, log, "week")
    if (vision === 2) await page.keyboard.press("Escape")
  })

  await step("page fits", async () => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(wide <= 0, `${wide}px too wide`)
  })
  await close()
}

/** Holding a waiting task with a finger and moving it on to the timeline. */
const touchDrag = async (vision: number) => {
  const { page, log, close } = await open(vision, 375, "no-preference")
  const title = "Plan Mum’s birthday"
  try {
    if (vision === 1 || vision === 5)
      await page
        .locator("nav button:visible")
        .filter({ hasText: vision === 1 ? "Inbox" : "Pile" })
        .click()
    await page.waitForTimeout(600)
    await taskButton(page, title).scrollIntoViewIfNeeded()
    const from = await centre(taskButton(page, title))
    const session = await page.context().newCDPSession(page)
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      })
    await touch("touchStart", from.x, from.y)
    await page.waitForTimeout(400)
    const surface = page.locator(VISIONS[vision]?.surface ?? "").first()
    let last = { x: from.x, y: from.y }
    // The page scrolls under a finger held near its edge until the timeline is there.
    for (let index = 0; index < 60; index += 1) {
      const box = await surface.boundingBox()
      if (box !== null && box.y + box.height * 0.5 > 90 && box.y < 500) {
        last = {
          x: vision === 3 ? box.x + box.width * 0.2 : box.x + box.width * 0.5,
          y:
            vision === 3
              ? box.y + box.height * 0.75
              : Math.min(600, Math.max(130, box.y + box.height * 0.5)),
        }
        await touch("touchMove", last.x, last.y)
        break
      }
      await touch("touchMove", from.x, box !== null && box.y > 400 ? 790 : 12 + (index % 2))
      await page.waitForTimeout(100)
    }
    await touch("touchMove", last.x + 4, last.y + 3)
    await page.waitForTimeout(150)
    await touch("touchEnd", last.x, last.y)
    await page.waitForTimeout(600)
    const said = (await page.locator("output").allTextContents()).join(" | ")
    if (!said.includes(`${title} is set for`)) log(`touch drag: said "${said}"`)
  } catch (error) {
    log(`touch drag: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`)
  }
  await close()
}

/** What only one vision does: typed commands in the fourth, refusing a taken hour in the third. */
const ownWays = async (vision: number) => {
  const { page, log, close } = await open(vision, 1280, "no-preference")
  const said = async () => (await page.locator("output").allTextContents()).join(" | ")
  if (vision === 4) {
    const talks: ReadonlyArray<readonly [string, string]> = [
      ["", "Type a command first"],
      ["add Call the bank 30m at 17:00 #admin", "Added Call the bank at 17:00."],
      ["add Walk 1h at 12:30", "Those slots are taken by Lunch with Priya"],
      ["add Walk 1h30m", "Added Walk."],
      ["start tide tables", "Focus is running on Revise the tide tables."],
      ["pause", "Focus is paused."],
      ["stop", "Focus stopped."],
      ["move dinner to 19:00", "Cook dinner is set for 19:00–19:45."],
      ["done lunch", "Lunch with Priya is done."],
      ["remove dentist", "Removed Book the dentist."],
      ["start nothing", "No task matches"],
      ["dance", "is not a command"],
    ]
    for (const [phrase, answer] of talks) {
      await page.locator("#punch-command").fill(phrase)
      await page.keyboard.press("Enter")
      await page.waitForTimeout(80)
      if (!(await said()).includes(answer)) log(`command "${phrase}" said "${await said()}"`)
    }
    await page.locator("#punch-command").fill("week")
    await page.keyboard.press("Enter")
    if (!(await page.getByRole("heading", { name: "3 to 9 Oct" }).isVisible()))
      log("the week command does not show the week")
  }
  if (vision === 3) {
    const from = await centre(taskButton(page, "Read chapter four"))
    const lunch = await centre(page.locator("svg[role=img] g").filter({ hasText: "Lunch" }).last())
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 20, from.y + 8, { steps: 3 })
    await page.mouse.move(lunch.x, lunch.y, { steps: 10 })
    await page.waitForTimeout(150)
    await page.screenshot({ path: join(shots, "use-v3-blocked.png") })
    await page.mouse.up()
    await page.waitForTimeout(200)
    if (!(await said()).includes("does not fit there: Lunch with Priya is in the way"))
      log(`a taken hour said "${await said()}"`)
  }
  await close()
}

/** Pressing keys alone: every stop of the focus order has to be visible and marked. */
const tabThrough = async (vision: number) => {
  const { page, log, close } = await open(vision, 1280, "reduce")
  for (let index = 0; index < 60; index += 1) {
    await page.keyboard.press("Tab")
    const problem = await page.evaluate(() => {
      const element = document.activeElement
      if (!(element instanceof HTMLElement) || element === document.body) return "end"
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      const marked =
        element.matches("input[type=range]") ||
        (style.outlineStyle !== "none" && style.outlineWidth !== "0px")
      if (box.width === 0) return `invisible stop ${element.outerHTML.slice(0, 90)}`
      return marked ? null : `unmarked focus ${element.outerHTML.slice(0, 90)}`
    })
    if (problem === "end") break
    if (problem !== null) log(problem)
  }
  const moving = await page.evaluate(
    () => document.getAnimations().filter((animation) => animation.playState === "running").length,
  )
  if (moving > 0) log(`${moving} animations run with motion turned down`)
  await close()
}

await mkdir(shots, { recursive: true })
const browser = await launchBrowser()
// The passes do not depend on each other. They mostly wait, so a few run side by side; more than
// that and the pages would slow each other down enough to blur what is measured.
const AT_ONCE = 7
const chosen = visions.length > 0 ? visions : [1, 2, 3, 4, 5]
const passes = [
  ...chosen.map((vision) => () => run(vision, 1280, "out")),
  ...chosen.map((vision) => () => run(vision, 1280, "tasks")),
  ...chosen.map((vision) => () => run(vision, 375, "tasks")),
  ...chosen.map((vision) => () => run(vision, 1280, "focus")),
  ...chosen.map((vision) => () => run(vision, 375, "focus")),
  ...chosen.map((vision) => () => touchDrag(vision)),
  ...chosen.map((vision) => () => tabThrough(vision)),
  ...chosen.filter((vision) => vision === 3 || vision === 4).map((vision) => () => ownWays(vision)),
]
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let pass = passes.shift(); pass !== undefined; pass = passes.shift()) await pass()
  }),
)
await browser.close()
console.log(failures.length === 0 ? "every vision works" : failures.join("\n"))
process.exit(failures.length === 0 ? 0 : 1)
