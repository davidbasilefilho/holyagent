import { stat } from "node:fs/promises"
import { join } from "node:path"

import type { BrowserContext } from "playwright"

import {
  exercise,
  failsAxeGate,
  INTERACTION_SIZE,
  isSerious,
  launchBrowser,
  MOBILE_WIDTH,
  type ScanState,
  scanViolations,
  settle,
  staticCandidates,
  VIEWPORT_HEIGHT,
  type Violation,
  VISION_COUNT,
  visionPath,
  WIDTHS,
} from "./axe-scan"

// Scans the built static export with axe the way the benchmark's capture does, so what the capture
// would fail is found before the work is finished: each vision as it loads at 375, 768 and 1280
// px, and each vision at 1280 px once more after its controls were pressed. Run it with
// `bun run check:a11y`, which builds first. It exits 0 when the capture's axe gate would pass, 1
// when it would not, and 2 when it could not run.

interface Finding {
  readonly vision: number
  readonly width: number
  readonly state: ScanState
  readonly violation: Violation
}

/**
 * The address the pages are opened at. A name Chromium treats as a secure context, as the
 * capture's 127.0.0.1 is, so a page behaves the same in both.
 */
const ORIGIN = "http://localhost"

/**
 * Answers every request of `context` to {@link ORIGIN} from the files of the export, so no server
 * and no port are needed: the check runs where a command may not listen.
 */
const serveFiles = (context: BrowserContext, directory: string) =>
  context.route(`${ORIGIN}/**`, async (route) => {
    const candidates = staticCandidates(directory, new URL(route.request().url()).pathname) ?? []
    for (const path of candidates) {
      const entry = await stat(path).catch(() => undefined)
      if (entry?.isFile() === true && entry.size > 0) return route.fulfill({ path })
    }
    return route.fulfill({ status: 404, body: "not found" })
  })

/** Scans the export in `directory` and gives every violation with where it was found. */
const scan = async (directory: string) => {
  const findings: Array<Finding> = []
  let scans = 0
  const browser = await launchBrowser()
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: VIEWPORT_HEIGHT } })
      await serveFiles(context, directory)
      const page = await context.newPage()
      for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
        await page.goto(`${ORIGIN}${visionPath(vision)}`, { waitUntil: "load" })
        await settle(page)
        for (const violation of await scanViolations(page, width === MOBILE_WIDTH))
          findings.push({ vision, width, state: "loaded", violation })
        scans += 1
      }
      await context.close()
    }
    const context = await browser.newContext({ viewport: INTERACTION_SIZE })
    await serveFiles(context, directory)
    const page = await context.newPage()
    for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
      await page.goto(`${ORIGIN}${visionPath(vision)}`, { waitUntil: "load" })
      await settle(page)
      await exercise(page)
      for (const violation of await scanViolations(page, false))
        findings.push({ vision, width: INTERACTION_SIZE.width, state: "interacted", violation })
      scans += 1
    }
    await context.close()
  } finally {
    await browser.close()
  }
  return { findings, scans }
}

const describe = ({ vision, width, state, violation }: Finding) =>
  [
    `vision ${vision} at ${width}px, ${state === "loaded" ? "as loaded" : "after pressing its controls"}: ${violation.rule} (${violation.impact}), ${violation.help}`,
    `  ${violation.elements} element(s): ${violation.targets.join(" | ")}`,
  ].join("\n")

const directory = process.argv[2] ?? join(import.meta.dirname, "..", "out")

if (!(await stat(join(directory, "index.html")).catch(() => undefined))) {
  console.error(`a11y check could not run: ${directory} has no index.html, so build first`)
  process.exit(2)
}

const result = await scan(directory).catch((error: unknown) => {
  console.error(
    `a11y check could not run: ${error instanceof Error ? error.message : String(error)}`,
  )
  return process.exit(2)
})

const serious = result.findings.filter(({ violation }) => isSerious(violation))
const gate = serious.filter(({ state, violation }) => failsAxeGate(state, violation))
const recorded = serious.filter((finding) => !gate.includes(finding))

if (gate.length > 0) console.log(`Fails the axe gate:\n${gate.map(describe).join("\n")}`)
if (recorded.length > 0)
  console.log(
    `${gate.length > 0 ? "\n" : ""}Recorded for the judge, not in the gate (touch targets at ${MOBILE_WIDTH}px, and anything found after pressing the controls):\n${recorded.map(describe).join("\n")}`,
  )
const outside =
  recorded.length === 0 ? "" : `; ${recorded.length} more serious or critical outside it`
console.log(
  gate.length === 0
    ? `a11y check passed: ${result.scans} scans, no serious or critical violation in the axe gate${outside}`
    : `a11y check failed: ${gate.length} serious or critical violation(s) in the axe gate over ${result.scans} scans${outside}`,
)
process.exit(gate.length === 0 ? 0 : 1)
