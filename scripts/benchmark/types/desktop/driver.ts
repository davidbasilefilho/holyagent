/**
 * Runs one vision of a desktop run: `bun driver.ts <request.json> <result.json>`, started by the
 * desktop capture (`capture.ts`) on a display of its own. It launches the workspace's Electron app
 * on that vision with Playwright's Electron support, with the session recorded as video, and:
 *
 * 1. Watches the renderer's console, uncaught exceptions, failed requests and crashes, and the main
 *    process's console and error output, from before the page loads (the page is reloaded once the
 *    listeners are on, so a start-up error is seen);
 * 2. Sets the window's content to each size in turn and keeps a picture of it, with the page's text,
 *    whether it is still the starter placeholder, and how much ink the window painted;
 * 3. Plays the scripted interaction at 1280x800 (`INTERACTION_STEPS`), keeping a picture of each key
 *    step.
 *
 * What it saw goes to the result file (`observations.ts` decodes it). A launch that fails because
 * the machine lacks something (Playwright's ffmpeg) leaves no result, so the capture reports it as
 * a capture that could not run; any other failure is the app's and goes into the result.
 */
import { rm } from "node:fs/promises"
import { join } from "node:path"

import { Schema } from "effect"
import { _electron as electron, type ElectronApplication, type Page } from "playwright"

import {
  DriverRequest,
  type DriverResult,
  INK_TOLERANCE,
  INTERACTION_SIZE,
  INTERACTION_STEPS,
  type Load,
  PLACEHOLDER_SELECTOR,
  type StepResult,
  TASK_SELECTOR,
  TIMELINE_SELECTOR,
} from "./observations.ts"

const [requestPath = "", resultPath = ""] = process.argv.slice(2)
const request = Schema.decodeUnknownSync(Schema.fromJsonString(DriverRequest), {
  onExcessProperty: "error",
})(await Bun.file(requestPath).text())

const ERROR_LIMIT = 30
const KEY_PAUSE_MS = 120
const RELOAD_PAUSE_MS = 400
const CLOSE_MS = 8000

const errors: Array<string> = []
let closing = false
let where = "start"
const note = (message: string) => {
  const line = `${where}: ${message.replace(/\s+/g, " ").trim().slice(0, 300)}`
  if (!closing && errors.length < ERROR_LIMIT && !errors.includes(line)) errors.push(line)
}

const describe = (value: unknown) =>
  value instanceof Error ? `${value.name}: ${value.message}` : String(value)

// The main process's errors come from the hook preloaded into it (`main-hook.cjs`), which sees them
// from the app's first line; they are read once the app has closed.
const mainErrors = async () => {
  const text = await Bun.file(request.mainLog)
    .text()
    .catch(() => "")
  const lines = text.split("\n").filter((line) => line.trim() !== "")
  return lines.flatMap((line) => {
    const entry: unknown = JSON.parse(line)
    return typeof entry === "object" &&
      entry !== null &&
      "kind" in entry &&
      "text" in entry &&
      typeof entry.kind === "string" &&
      typeof entry.text === "string"
      ? [`main process ${entry.kind}: ${entry.text.replace(/\s+/g, " ").trim().slice(0, 300)}`]
      : []
  })
}

const watched = new WeakSet<Page>()
const watchPage = (page: Page) => {
  if (watched.has(page)) return
  watched.add(page)
  page.on("console", (message) => {
    if (message.type() === "error") note(`console.error: ${message.text()}`)
  })
  page.on("pageerror", (error) => note(`uncaught ${error.message}`))
  page.on("crash", () => note("the renderer crashed"))
  page.on("requestfailed", (failed) =>
    note(`request failed: ${failed.url().replace(/^file:\/\/.*\/dist\//, "")}`),
  )
}

const withDeadline = async <A>(promise: Promise<A>, ms: number, what: string): Promise<A> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms / 1000} s`)), ms)
  })
  try {
    return await Promise.race([promise, deadline])
  } finally {
    clearTimeout(timer)
  }
}

const setContentSize = (app: ElectronApplication, size: { width: number; height: number }) =>
  app.evaluate(({ BrowserWindow }, wanted) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(wanted.width, wanted.height)
  }, size)

/**
 * The window's content size and its ink: how many pixels of its painted frame differ visibly from
 * the frame's commonest colour. Text over a background has thousands; a window that paints one
 * colour (or text in the background's own colour) has none. Anti-aliasing leaves near-identical
 * colours on the edge of such text, so they do not count.
 */
const measure = (app: ElectronApplication) =>
  app.evaluate(async ({ BrowserWindow }, tolerance) => {
    const window = BrowserWindow.getAllWindows()[0]
    if (window === undefined) return { width: 0, height: 0, ink: 0 }
    const [width = 0, height = 0] = window.getContentSize()
    const image = await window.webContents.capturePage()
    const bytes = new Uint8Array(image.toBitmap())
    const pixels = new Uint32Array(bytes.buffer, 0, bytes.length >> 2)
    const counts = new Map<number, number>()
    for (let index = 0; index < pixels.length; index += 97) {
      const pixel = pixels[index] ?? 0
      counts.set(pixel, (counts.get(pixel) ?? 0) + 1)
    }
    let background = 0
    let most = 0
    for (const [pixel, count] of counts)
      if (count > most) {
        background = pixel
        most = count
      }
    let ink = 0
    for (const pixel of pixels) {
      const far =
        Math.abs((pixel & 0xff) - (background & 0xff)) > tolerance ||
        Math.abs(((pixel >> 8) & 0xff) - ((background >> 8) & 0xff)) > tolerance ||
        Math.abs(((pixel >> 16) & 0xff) - ((background >> 16) & 0xff)) > tolerance
      if (far) ink += 1
    }
    return { width, height, ink }
  }, INK_TOLERANCE)

const settle = async (page: Page, ms: number) => {
  await page.waitForLoadState("load").catch(() => undefined)
  await page.waitForTimeout(ms)
}

const picture = async (page: Page, relative: string) => {
  const bytes = await page.screenshot({ path: join(request.runDirectory, relative) })
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update(bytes)
  return hasher.digest("hex")
}

const loadAt = async (
  app: ElectronApplication,
  page: Page,
  size: { width: number; height: number },
): Promise<Load> => {
  where = `at ${size.width}x${size.height}`
  await setContentSize(app, size)
  await settle(page, request.settleMs)
  const facts = await page.evaluate(
    (selector) => ({
      placeholder: document.querySelector(selector) !== null,
      textLength: (document.body.innerText ?? "").trim().length,
    }),
    PLACEHOLDER_SELECTOR,
  )
  const painted = await measure(app)
  const screenshot = `${request.picturesDirectory}/vision-${request.vision}-${size.width}x${size.height}.png`
  return {
    width: size.width,
    height: size.height,
    actualWidth: painted.width,
    actualHeight: painted.height,
    screenshot,
    screenshotHash: await picture(page, screenshot),
    placeholder: facts.placeholder,
    textLength: facts.textLength,
    ink: painted.ink,
  }
}

const play = async (app: ElectronApplication, page: Page): Promise<Array<StepResult>> => {
  const results: Array<StepResult> = []
  await setContentSize(app, INTERACTION_SIZE)
  await settle(page, request.settleMs)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.focus())
  for (const [index, step] of INTERACTION_STEPS.entries()) {
    where = `in the interaction (${step.label})`
    if (step.kind === "keys")
      for (const key of step.keys) {
        await page.keyboard.press(key)
        await page.waitForTimeout(KEY_PAUSE_MS)
      }
    else if (step.kind === "resize") {
      await setContentSize(app, step)
    } else if (step.kind === "hover")
      await page
        .locator("button:visible, [role=button]:visible, a[href]:visible")
        .first()
        .hover({ timeout: 1500 })
        .catch(() => undefined)
    else if (step.kind === "drag") {
      const source = page.locator(TASK_SELECTOR).first()
      const target = page.locator(TIMELINE_SELECTOR).first()
      if ((await source.count()) > 0 && (await target.count()) > 0)
        await source.dragTo(target, { timeout: 2500 }).catch(() => undefined)
    }
    await page.waitForTimeout(step.holdMs)
    if (!step.keyframe) {
      results.push({ label: step.label })
      continue
    }
    const file = `${request.picturesDirectory}/interaction/vision-${request.vision}-step-${index + 1}.png`
    await page.screenshot({ path: join(request.runDirectory, file) })
    results.push({ label: step.label, screenshot: file })
  }
  return results
}

/**
 * Kills Electron's whole process group (Playwright starts it in one of its own), so its renderer,
 * GPU and helper processes go with the main process. Where there are no groups (Windows), only the
 * main process is killed.
 */
const killApp = (app: ElectronApplication) => {
  const { pid } = app.process()
  try {
    if (pid === undefined) app.process().kill("SIGKILL")
    else process.kill(process.platform === "win32" ? pid : -pid, "SIGKILL")
  } catch {
    // The app is gone already.
  }
}

/** Closes the app; when it does not close in time, kills its group. Whether it closed cleanly. */
const closeApp = async (app: ElectronApplication) => {
  closing = true
  return await withDeadline(app.close(), CLOSE_MS, "closing the app").then(
    () => true,
    () => {
      killApp(app)
      return false
    },
  )
}

let opened = false
const loads: Array<Load> = []
let steps: Array<StepResult> = []
let video: string | undefined
let unavailable: string | undefined
let launched: ElectronApplication | undefined

const run = async () => {
  const app = await electron
    .launch({
      executablePath: request.executable,
      args: [
        ...request.flags,
        "--require",
        request.mainHook,
        request.app,
        `--vision=${request.vision}`,
      ],
      cwd: request.app,
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(
            (entry): entry is [string, string] =>
              entry[1] !== undefined &&
              entry[0] !== "ELECTRON_RUN_AS_NODE" &&
              entry[0] !== "WAYLAND_DISPLAY",
          ),
        ),
        ...request.display,
        BENCHMARK_MAIN_LOG: request.mainLog,
      },
      recordVideo: { dir: request.scratch, size: INTERACTION_SIZE },
      timeout: 30_000,
    })
    .catch((error: unknown) => {
      const message = describe(error)
      // The machine lacks Playwright's ffmpeg: nothing of the app's making.
      if (/ffmpeg/i.test(message)) unavailable = message
      throw error
    })
  launched = app
  // Playwright starts Electron in a process group of its own, which the capture's kill of this
  // driver's group does not reach: its id is kept so the capture can stop the app too.
  await Bun.write(request.pidFile, String(app.process().pid))
  let page: Page | undefined
  try {
    app.on("window", watchPage)
    for (const existing of app.windows()) watchPage(existing)
    app.on("close", () => note("the app exited before the capture ended"))
    where = "start"
    page = await app.firstWindow({ timeout: 20_000 })
    watchPage(page)
    opened = true
    // The listeners are on now: load the page again so an error at start-up is seen. The first load
    // finishes first, as an app's own `loadFile` is still waiting on it and would fail if cut off.
    where = "load"
    await page.waitForLoadState("load", { timeout: 15_000 }).catch(() => undefined)
    await page.waitForTimeout(RELOAD_PAUSE_MS)
    await page.reload({ timeout: 20_000 }).catch((error: unknown) => note(describe(error)))
    for (const size of request.sizes) loads.push(await loadAt(app, page, size))
    steps = await play(app, page)
  } catch (error) {
    note(describe(error))
  } finally {
    const recording = page?.video() ?? null
    // The pid file stays after a close that had to be forced, so the capture can kill the group again.
    if (await closeApp(app)) await rm(request.pidFile, { force: true })
    for (const error of await mainErrors()) if (errors.length < ERROR_LIMIT) errors.push(error)
    if (recording !== null) {
      const relative = `${request.picturesDirectory}/interaction/vision-${request.vision}.webm`
      await recording
        .saveAs(join(request.runDirectory, relative))
        .then(() => {
          video = relative
        })
        .catch(() => undefined)
    }
  }
}

await withDeadline(run(), request.budgetMs, "the vision").catch((error: unknown) => {
  errors.push(describe(error))
  if (launched !== undefined) killApp(launched)
})

if (unavailable !== undefined) {
  console.error(unavailable)
  process.exit(3)
}

const result: DriverResult = {
  vision: request.vision,
  opened,
  errors,
  loads,
  steps,
  ...(video === undefined ? {} : { video }),
}
await Bun.write(resultPath, JSON.stringify(result))
// Playwright can leave handles open after a forced close; the result is written.
process.exit(0)
