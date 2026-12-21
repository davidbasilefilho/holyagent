import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"
import { chromium } from "playwright"

import { hasA11yCheck, playwrightBrowser, sessionBrowser } from "./a11y.ts"
import { BENCHMARK_DIRECTORY, starterDirectory } from "./assets.ts"
import { MOBILE_WIDTH, TARGET_SIZE_RULE, VISION_COUNT, WIDTHS } from "./schema.ts"
import {
  failsAxeGate,
  INTERACTION_SIZE,
  launchBrowser,
  MOBILE_WIDTH as SCAN_MOBILE_WIDTH,
  NO_BROWSER,
  staticCandidates,
  TARGET_SIZE_RULE as SCAN_TARGET_SIZE_RULE,
  VISION_COUNT as SCAN_VISION_COUNT,
  WIDTHS as SCAN_WIDTHS,
  type Violation,
} from "./starters/web/scripts/axe-scan.ts"

const SCRIPT = join(BENCHMARK_DIRECTORY, "starters", "web", "scripts", "check-a11y.ts")

const violation = (rule: string, impact: Violation["impact"]): Violation => ({
  rule,
  ...(impact === undefined ? {} : { impact }),
  help: "x",
  elements: 1,
  targets: ["button"],
})

describe("the scan the starter's script shares with the capture", () => {
  test("covers the widths, the visions and the touch-target rule the capture records", () => {
    expect(SCAN_WIDTHS).toEqual(WIDTHS)
    expect(SCAN_MOBILE_WIDTH).toBe(MOBILE_WIDTH)
    expect(SCAN_VISION_COUNT).toBe(VISION_COUNT)
    expect(SCAN_TARGET_SIZE_RULE).toBe(TARGET_SIZE_RULE)
    expect<number>(INTERACTION_SIZE.width).toBe(Math.max(...WIDTHS))
  })

  test("the axe gate fails on a serious or critical violation of a page as loaded, not on touch targets or after the interaction", () => {
    expect(failsAxeGate("loaded", violation("label-content-name-mismatch", "serious"))).toBe(true)
    expect(failsAxeGate("loaded", violation("image-alt", "critical"))).toBe(true)
    expect(failsAxeGate("loaded", violation("color-contrast", "moderate"))).toBe(false)
    expect(failsAxeGate("loaded", violation("region", undefined))).toBe(false)
    expect(failsAxeGate("loaded", violation(TARGET_SIZE_RULE, "serious"))).toBe(false)
    expect(failsAxeGate("interacted", violation("image-alt", "critical"))).toBe(false)
  })

  test("a request path is a file of the export, never one outside it", () => {
    const root = join(tmpdir(), "export")
    expect(staticCandidates(root, "/vision/1/")).toEqual([join(root, "vision", "1", "index.html")])
    expect(staticCandidates(root, "/vision/1")).toEqual([
      join(root, "vision", "1.html"),
      join(root, "vision", "1", "index.html"),
    ])
    expect(staticCandidates(root, "/_next/app.js")).toEqual([join(root, "_next", "app.js")])
    expect(staticCandidates(root, "/../secret.txt")).toBeUndefined()
  })
})

describe("what a sandboxed session needs to run the check", () => {
  test("only the starter that defines the script has it", async () => {
    const has = (version: string) => Effect.runPromise(hasA11yCheck(starterDirectory(version)))
    expect(await has("web-v2")).toBe(true)
    for (const version of ["web-v1", "tui-v1", "desktop-v1"]) expect(await has(version)).toBe(false)
    expect(await Effect.runPromise(hasA11yCheck(join(tmpdir(), "no-such-starter")))).toBe(false)
  })

  test("the browser is named and its real folder opened for reading, the whole bundle on macOS, and none that is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-browser-"))
    try {
      await mkdir(join(dir, "store", "chromium-1"), { recursive: true })
      const real = join(dir, "store", "chromium-1", "chrome")
      await writeFile(real, "")
      const link = join(dir, "chromium")
      await symlink(real, link)
      expect(sessionBrowser({ BENCHMARK_BROWSER: link })).toEqual({
        env: { BENCHMARK_BROWSER: link },
        readable: [await realpath(join(dir, "store", "chromium-1"))],
      })
      await mkdir(join(dir, "Chromium.app", "Contents", "MacOS"), { recursive: true })
      const bundled = join(dir, "Chromium.app", "Contents", "MacOS", "Chromium")
      await writeFile(bundled, "")
      expect(sessionBrowser({ BENCHMARK_BROWSER: bundled })?.readable).toEqual([
        await realpath(join(dir, "Chromium.app")),
      ])
      expect(sessionBrowser({ BENCHMARK_BROWSER: join(dir, "missing") })).toBeUndefined()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  const HEADLESS_SHELL =
    process.platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell"

  /** A Playwright browsers folder with a full Chromium and, when asked, its headless shell. */
  const installed = async (shell: boolean) => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-browser-"))
    const full = join(dir, "chromium-1243", "chrome-linux64", "chrome")
    await mkdir(join(dir, "chromium-1243", "chrome-linux64"), { recursive: true })
    await writeFile(full, "")
    const headless = join(
      dir,
      "chromium_headless_shell-1243",
      "chrome-headless-shell-linux64",
      HEADLESS_SHELL,
    )
    if (shell) {
      await mkdir(join(dir, "chromium_headless_shell-1243", "chrome-headless-shell-linux64"), {
        recursive: true,
      })
      await writeFile(headless, "")
    }
    return { dir, full, headless }
  }

  test("the session gets Playwright's headless shell when it is installed", async () => {
    const { dir, full, headless } = await installed(true)
    try {
      const found = sessionBrowser({}, () => playwrightBrowser(full))
      expect(found?.env).toEqual({ BENCHMARK_BROWSER: headless })
      expect(found?.readable).toEqual([await realpath(dirname(headless))])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("the session falls back to the full Chromium when there is no headless shell", async () => {
    const { dir, full } = await installed(false)
    try {
      expect(sessionBrowser({}, () => playwrightBrowser(full))?.env).toEqual({
        BENCHMARK_BROWSER: full,
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("BENCHMARK_BROWSER wins over an installed headless shell", async () => {
    const { dir, full } = await installed(true)
    try {
      expect(
        sessionBrowser({ BENCHMARK_BROWSER: full }, () => playwrightBrowser(full))?.env,
      ).toEqual({ BENCHMARK_BROWSER: full })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe("launching the browser", () => {
  test("fails with the first line of why the browser did not start", async () => {
    const executable = join(tmpdir(), "benchmark-no-such-browser", "chrome")
    const failure = await launchBrowser({ BENCHMARK_BROWSER: executable }).then(
      () => undefined,
      (error: unknown) => error,
    )
    expect(failure).toBeInstanceOf(Error)
    const message = (failure as Error).message
    expect(message.startsWith(NO_BROWSER)).toBe(true)
    expect(message).toContain(executable)
    expect(message).not.toContain("\n")
  })
})

const browserAvailable = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "chrome" }))
  .then(async (browser) => {
    await browser.close()
    return true
  })
  .catch(() => false)

const page = (body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tide</title></head><body><main><h1>Tide</h1>${body}</main></body></html>`

const NAMED = '<button type="button" style="min-width:44px;min-height:44px">Start timer</button>'

/** Writes a static export whose vision `n` has `bodies[n]`, and the other visions are clean. */
const exportOf = async (bodies: Record<number, string>) => {
  const dir = await mkdtemp(join(tmpdir(), "benchmark-a11y-"))
  await writeFile(join(dir, "index.html"), page(NAMED))
  for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
    await mkdir(join(dir, "vision", String(vision)), { recursive: true })
    await writeFile(
      join(dir, "vision", String(vision), "index.html"),
      page(bodies[vision] ?? NAMED),
    )
  }
  return dir
}

/** Runs the script on an export and gives how it ended. */
const check = async (directory: string) => {
  const result = await $`${process.execPath} ${SCRIPT} ${directory}`.quiet().nothrow()
  return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() }
}

/** A button whose accessible name leaves out its visible text, which axe rates serious. */
const MISNAMED = '<button type="button" aria-label="Begin">Start timer</button>'
/** Two 12 px buttons with no room around them: a touch-target violation at the mobile width. */
const TINY =
  '<button type="button" style="width:12px;height:12px;padding:0" aria-label="Add">+</button>' +
  '<button type="button" style="width:12px;height:12px;padding:0;margin-left:2px" aria-label="Remove">-</button>'
/** A button that adds an image with no alternative text once it is pressed. */
const GROWS =
  "<button type=\"button\" style=\"min-width:44px;min-height:44px\" onclick=\"document.querySelector('main').insertAdjacentHTML('beforeend', '<img src=&quot;data:image/gif;base64,R0lGODlhAQABAAAAACw=&quot;>')\">Add</button>"

describe.skipIf(!browserAvailable)("bun run check:a11y on an export", () => {
  test.concurrent("lists each violation the axe gate fails on with its rule, vision, width and targets, and the serious ones it only records, and exits 1", async () => {
    const dir = await exportOf({ 2: MISNAMED, 3: TINY, 4: GROWS })
    try {
      const { code, out } = await check(dir)
      expect(code).toBe(1)
      const [gate = "", recorded = ""] = out.split("Recorded for the judge")
      for (const width of WIDTHS)
        expect(gate).toContain(
          `vision 2 at ${width}px, as loaded: label-content-name-mismatch (serious)`,
        )
      expect(gate).toContain("1 element(s): button")
      expect(gate).not.toContain("target-size")
      expect(gate).not.toContain("image-alt")
      expect(recorded).toContain("vision 3 at 375px, as loaded: target-size (serious)")
      expect(recorded).toContain(
        "vision 4 at 1280px, after pressing its controls: image-alt (critical)",
      )
      expect(out).toContain(
        "a11y check failed: 3 serious or critical violation(s) in the axe gate over 20 scans; 3 more serious or critical outside it",
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 180_000)

  test.concurrent("passes a clean export after scanning each vision at each width and once after the interaction", async () => {
    const dir = await exportOf({})
    try {
      const { code, out } = await check(dir)
      expect(out.trim()).toBe(
        "a11y check passed: 20 scans, no serious or critical violation in the axe gate",
      )
      expect(code).toBe(0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 180_000)
})

describe("bun run check:a11y with nothing to scan", () => {
  test("exits 2 and says to build first when the folder has no index.html", async () => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-a11y-"))
    try {
      const { code, err } = await check(dir)
      expect(code).toBe(2)
      expect(err).toContain("has no index.html, so build first")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
