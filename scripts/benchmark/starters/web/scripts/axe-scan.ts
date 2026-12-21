import { join, resolve, sep } from "node:path"

import AxeBuilder from "@axe-core/playwright"
import { type Browser, chromium, type Page } from "playwright"

// The scan the benchmark's capture runs on a finished run, kept here so the script a session runs
// (`bun run check:a11y`) and the capture are the same code: the capture imports this file.

/** How many visions the app has, `/vision/1` to `/vision/5`. */
export const VISION_COUNT = 5

/** The widths, in pixels, each vision is scanned at as it loads. */
export const WIDTHS = [375, 768, 1280] as const

/** The viewport height of a scan of a page as it loads. */
export const VIEWPORT_HEIGHT = 900

/** The mobile width: the one where axe checks touch targets too. */
export const MOBILE_WIDTH = WIDTHS[0]

/** The desktop viewport the interaction runs in, and each vision is scanned again after it. */
export const INTERACTION_SIZE = { width: 1280, height: 800 } as const

/** The axe rule that checks touch targets (WCAG 2.5.8); axe keeps it off unless it is asked for. */
export const TARGET_SIZE_RULE = "target-size"

/** The address of a vision's page: a route of the static export, `/vision/<n>/`. */
export const visionPath = (vision: number) => `/vision/${vision}/`

/** How serious axe rates a violation. */
export type Impact = "minor" | "moderate" | "serious" | "critical"

/** Whether a page was scanned as it loaded, or after the interaction pressed its controls. */
export type ScanState = "loaded" | "interacted"

/** One rule axe found broken on a page: what it asks, how many elements break it and the first few. */
export interface Violation {
  readonly rule: string
  readonly impact?: Impact
  readonly help: string
  readonly elements: number
  readonly targets: ReadonlyArray<string>
}

/** Whether axe rates a violation serious or critical, the two ratings the axe gate fails on. */
export const isSerious = (violation: Violation) =>
  violation.impact === "serious" || violation.impact === "critical"

/**
 * Whether a violation fails the capture's axe gate: a serious or critical one of a page as it
 * loaded, found by axe's default rules. The touch-target rule and the scans after the interaction
 * are recorded for the judge but left out, so the gate stays as strict as it was in the rounds
 * captured before them.
 */
export const failsAxeGate = (state: ScanState, violation: Violation) =>
  state === "loaded" && isSerious(violation) && violation.rule !== TARGET_SIZE_RULE

/** A selector as axe gives it: one string, or a path through shadow roots as several. */
const selectorOf = (target: ReadonlyArray<string | ReadonlyArray<string>>) =>
  target.map((part) => (typeof part === "string" ? part : part.join(" "))).join(" ")

/** How many selectors of a violation's elements a scan keeps; the first few find the problem. */
const TARGET_LIMIT = 5

const violationOf = (
  result: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number],
): Violation => ({
  rule: result.id,
  ...(result.impact === undefined || result.impact === null ? {} : { impact: result.impact }),
  help: result.help,
  elements: result.nodes.length,
  targets: result.nodes.slice(0, TARGET_LIMIT).map((node) => selectorOf(node.target)),
})

/**
 * Runs axe on the page as it is and gives each rule it found broken. With `targetSize` the
 * touch-target rule runs too: axe keeps it off by default, and it asks for a 24 px target or the
 * space around one, which a pointer on a desktop does not need, so the scan asks for it at the
 * mobile width only (see {@link MOBILE_WIDTH}). It never clicks anything itself.
 */
export const scanViolations = async (page: Page, targetSize: boolean) => {
  const axe = new AxeBuilder({ page })
  if (targetSize) axe.options({ rules: { [TARGET_SIZE_RULE]: { enabled: true } } })
  const results = await axe.analyze()
  return results.violations.map(violationOf)
}

const SETTLE_MS = 500

/** Waits for a page that was just opened to stop loading and animating in. */
export const settle = (page: Page) =>
  page
    .waitForLoadState("networkidle", { timeout: 4000 })
    .catch(() => undefined)
    .then(() => page.waitForTimeout(SETTLE_MS))

const INTERACTIVE =
  "button, [role=tab], [role=switch], summary, input[type=checkbox], input[type=radio]"
const HOVERABLE = `a[href], ${INTERACTIVE}`
const PAUSE_MS = 350

/**
 * Uses a page the way the capture's video does: scrolls it down and back, moves the keyboard
 * through the first four stops of the focus order, hovers its first three links and controls and
 * presses the first two controls. A control that cannot be pressed is skipped.
 */
export const exercise = async (page: Page) => {
  for (let step = 0; step < 3; step += 1) {
    await page.mouse.wheel(0, 500)
    await page.waitForTimeout(PAUSE_MS)
  }
  await page.mouse.wheel(0, -2000)
  for (let key = 0; key < 4; key += 1) {
    await page.keyboard.press("Tab")
    await page.waitForTimeout(150)
  }
  for (const target of (await page.locator(HOVERABLE).all()).slice(0, 3)) {
    await target.hover({ timeout: 1000 }).catch(() => undefined)
    await page.waitForTimeout(150)
  }
  for (const target of (await page.locator(INTERACTIVE).all()).slice(0, 2)) {
    await target.click({ timeout: 1000 }).catch(() => undefined)
    await page.waitForTimeout(PAUSE_MS)
  }
}

/** What to tell a person when no browser starts. */
export const NO_BROWSER =
  "no browser: run `bunx playwright install chromium`, install Chrome, or set BENCHMARK_BROWSER to a Chromium executable"

/** The first line of a launch error that has text, for a message that says why. */
const firstLine = (cause: unknown) => {
  const text = cause instanceof Error ? cause.message : String(cause)
  return (text.split("\n").find((line) => line.trim() !== "") ?? text).trim()
}

/**
 * Starts headless Chromium: the executable `BENCHMARK_BROWSER` names, else the one Playwright
 * manages (`playwright install chromium`), else the Chrome the machine has installed. Rejects with
 * {@link NO_BROWSER} and the first line of why the launch failed (of each launch, when two were
 * tried) when none starts.
 */
export const launchBrowser = async (
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<Browser> => {
  const executablePath = env["BENCHMARK_BROWSER"]
  const causes: Array<string> = []
  const attempt = (launch: () => Promise<Browser>) =>
    launch().catch((cause: unknown) => {
      causes.push(firstLine(cause))
      return undefined
    })
  const browser =
    executablePath !== undefined && executablePath !== ""
      ? await attempt(() => chromium.launch({ executablePath }))
      : ((await attempt(() => chromium.launch())) ??
        (await attempt(() => chromium.launch({ channel: "chrome" }))))
  if (browser === undefined) throw new Error(`${NO_BROWSER} (${causes.join("; ")})`)
  return browser
}

/**
 * The files a request path of a built static export may be, in the order to try them, or undefined
 * when the path leaves `root`. A static export is files: `/a/` is `a/index.html`, and `/a` may be
 * `a.html` or `a/`.
 */
export const staticCandidates = (root: string, pathname: string) => {
  const base = resolve(root)
  const target = resolve(base, `.${decodeURIComponent(pathname)}`)
  if (target !== base && !target.startsWith(base + sep)) return undefined
  return pathname.endsWith("/")
    ? [join(target, "index.html")]
    : /\.[^/]+$/.test(pathname)
      ? [target]
      : [`${target}.html`, join(target, "index.html")]
}
