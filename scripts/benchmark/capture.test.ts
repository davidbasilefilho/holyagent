import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"
import { type Browser, chromium } from "playwright"

import { BENCHMARK_DIRECTORY } from "./assets.ts"
import {
  browserGates,
  captureRun,
  commandGate,
  scanPage,
  type BrowserObservations,
  type VisionLoad,
} from "./capture.ts"
import { type AccessibilityScan, MOBILE_WIDTH, VISION_COUNT, WIDTHS } from "./schema.ts"
import { aScan, aViolation, cleanScans } from "./testing.ts"

const FIXTURE = join(BENCHMARK_DIRECTORY, "fixtures", "app")

const load = (overrides: Partial<VisionLoad> & { vision: number; width: number }): VisionLoad => ({
  screenshot: `captures/vision-${overrides.vision}-${overrides.width}.png`,
  screenshotHash: `hash-${overrides.vision}`,
  placeholder: false,
  textLength: 200,
  crashed: false,
  ...overrides,
})

const allLoads = (change: (load: VisionLoad) => VisionLoad = (value) => value) =>
  WIDTHS.flatMap((width) =>
    Array.from({ length: VISION_COUNT }, (_, index) => change(load({ vision: index + 1, width }))),
  )

/** What the browser phase saw: clean pages and no console error unless `overrides` say otherwise. */
const seeing = (
  scans: ReadonlyArray<AccessibilityScan> = cleanScans(),
  overrides: Partial<BrowserObservations> = {},
): BrowserObservations => ({
  loads: allLoads(),
  scans,
  consoleErrors: [],
  video: "v.webm",
  ...overrides,
})

describe("the browser gates", () => {
  test("clean loads pass every gate", () => {
    const gates = browserGates(seeing(), 5)
    expect(gates.console.status).toBe("pass")
    expect(gates.axe.status).toBe("pass")
    expect(gates.visions.status).toBe("pass")
  })

  test("a console error, a serious violation and a placeholder each fail their own gate", () => {
    const seen = seeing(
      cleanScans().map((scan) =>
        scan.vision === 2 && scan.width === 375
          ? { ...scan, violations: [aViolation("image-alt", "critical")] }
          : scan,
      ),
      {
        loads: allLoads((entry) => (entry.vision === 4 ? { ...entry, placeholder: true } : entry)),
        consoleErrors: ["vision 1 at 375px: boom", "vision 1 at 375px: boom"],
        video: undefined,
      },
    )
    const gates = browserGates(seen, 5)
    expect(gates.console).toMatchObject({ status: "fail", findings: ["vision 1 at 375px: boom"] })
    expect(gates.axe).toMatchObject({
      status: "fail",
      findings: ["vision 2 at 375px: image-alt (critical) on 1 element(s)"],
    })
    expect(gates.visions.status).toBe("fail")
    expect(gates.visions.findings.some((finding) => finding.includes("vision 4"))).toBe(true)
  })

  test("the axe gate fails on a serious violation of a loaded page and not on a minor one", () => {
    expect(
      browserGates(seeing([aScan(3, 768, [aViolation("button-name", "critical", 2)])]), 1).axe,
    ).toMatchObject({
      status: "fail",
      findings: ["vision 3 at 768px: button-name (critical) on 2 element(s)"],
    })
    const minor = [aViolation("region", "minor"), aViolation("heading-order", "moderate")]
    expect(browserGates(seeing([aScan(1, 768, minor)]), 1).axe.status).toBe("pass")
  })

  test("a serious touch-target finding or one after the interaction is recorded but leaves the axe gate passing", () => {
    const seen = seeing([
      aScan(1, 375, [aViolation("target-size", "serious", 3)]),
      aScan(3, 1280, [aViolation("button-name", "critical")], "interacted"),
    ])
    expect(browserGates(seen, 1).axe).toMatchObject({ status: "pass", findings: [] })
    // The same page failing the default rules still fails it, whatever else it was found with.
    const both = seeing([
      aScan(1, 375, [aViolation("target-size", "serious"), aViolation("image-alt", "critical")]),
    ])
    expect(browserGates(both, 1).axe.findings).toEqual([
      "vision 1 at 375px: image-alt (critical) on 1 element(s)",
    ])
  })

  test("a page with too little text, a crash, or a missing vision fails the visions gate", () => {
    expect(
      browserGates(
        seeing([], { loads: allLoads((e) => (e.vision === 1 ? { ...e, textLength: 3 } : e)) }),
        1,
      ).visions.status,
    ).toBe("fail")
    expect(
      browserGates(
        seeing([], { loads: allLoads((e) => (e.vision === 1 ? { ...e, crashed: true } : e)) }),
        1,
      ).visions.status,
    ).toBe("fail")
    expect(
      browserGates(seeing([], { loads: allLoads().filter((e) => e.vision !== 5) }), 1).visions
        .status,
    ).toBe("fail")
  })

  test("five visions that render identically at the widest width are not five visions", () => {
    const gates = browserGates(
      seeing([], { loads: allLoads((e) => ({ ...e, screenshotHash: "same" })) }),
      1,
    )
    expect(gates.visions.status).toBe("fail")
    expect(gates.visions.findings.join(" ")).toContain("render identically")
  })
})

// Capture needs a browser and Playwright's ffmpeg, which records the video: probe both, by opening
// a recording page, so a machine with Chrome but no ffmpeg (a CI runner) skips instead of failing.
const browserAvailable = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "chrome" }))
  .then(async (browser) => {
    const videos = await mkdtemp(join(tmpdir(), "benchmark-probe-"))
    try {
      const context = await browser.newContext({ recordVideo: { dir: videos } })
      await context.newPage()
      await context.close()
      return true
    } finally {
      await browser.close()
      await rm(videos, { recursive: true, force: true })
    }
  })
  .catch(() => false)

const page = (body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tide</title></head><body><main><h1>Tide</h1>${body}</main></body></html>`

/** Names every control, so axe has nothing to report at any width. */
const CLEAN_PAGE = page(
  '<button type="button" style="min-width:44px;min-height:44px">Switch units</button>',
)

/** An image with no text alternative, and two 12 px buttons side by side with no room around them. */
const BROKEN_PAGE = page(
  '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' +
    '<button type="button" style="width:12px;height:12px;padding:0">+</button>' +
    '<button type="button" style="width:12px;height:12px;padding:0;margin-left:2px">-</button>',
)

describe.skipIf(!browserAvailable)("the axe scan of a page", () => {
  let browser: Browser
  beforeAll(async () => {
    browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }))
  })
  afterAll(() => browser.close())

  /** Serves `html` on a port the system picks and scans it in a window `width` px wide. */
  const scan = async (html: string, width: number) => {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: () => new Response(html, { headers: { "content-type": "text/html" } }),
    })
    const context = await browser.newContext({ viewport: { width, height: 900 } })
    try {
      const tab = await context.newPage()
      await tab.goto(`http://127.0.0.1:${server.port}/`)
      return await scanPage(tab, { vision: 1, width, state: "loaded" })
    } finally {
      await context.close()
      await server.stop(true)
    }
  }

  test("a page with an image without alternative text and two tiny buttons reports both at the mobile width", async () => {
    const found = await scan(BROKEN_PAGE, MOBILE_WIDTH)
    expect(found.targetSize).toBe(true)
    expect(found.violations.map((violation) => violation.rule).toSorted()).toEqual([
      "image-alt",
      "target-size",
    ])
    expect(found.violations.find((violation) => violation.rule === "image-alt")).toMatchObject({
      impact: "critical",
      elements: 1,
    })
    const size = found.violations.find((violation) => violation.rule === "target-size")
    expect(size).toMatchObject({ impact: "serious", elements: 2 })
    expect(size?.targets.join(" ")).toContain("button")
  })

  test("the touch-target rule stays off at a desktop width, where the image is still reported", async () => {
    const found = await scan(BROKEN_PAGE, 1280)
    expect(found.targetSize).toBe(false)
    expect(found.violations.map((violation) => violation.rule)).toEqual(["image-alt"])
  })

  test("a clean page reports no violation at the mobile and the desktop width", async () => {
    for (const width of [MOBILE_WIDTH, 1280])
      expect(await scan(CLEAN_PAGE, width)).toMatchObject({ violations: [] })
  })
})

/** Copies the fixture app and edits its constants, so one test can break one thing. */
const fixture = async (edits: ReadonlyArray<readonly [string, string]> = []) => {
  const dir = await mkdtemp(join(tmpdir(), "benchmark-capture-"))
  const workspace = join(dir, "workspace")
  await cp(FIXTURE, workspace, { recursive: true })
  const appFile = join(workspace, "public", "app.js")
  let source = await readFile(appFile, "utf8")
  for (const [from, to] of edits) source = source.replace(from, to)
  await writeFile(appFile, source)
  return { dir, workspace, cleanup: () => rm(dir, { recursive: true, force: true }) }
}

const capture = (dir: string, workspace: string) =>
  Effect.runPromise(captureRun({ runId: "fixture", runDirectory: dir, workspace }))

describe.skipIf(!browserAvailable)("capture against the fixture app", () => {
  test("a sound app passes all six gates and stores PNG screenshots at three widths and a video", async () => {
    const { dir, workspace, cleanup } = await fixture()
    try {
      const report = await capture(dir, workspace)
      expect(
        Object.fromEntries(Object.entries(report.gates).map(([name, gate]) => [name, gate.status])),
      ).toEqual({
        build: "pass",
        typecheck: "pass",
        lint: "pass",
        console: "pass",
        axe: "pass",
        visions: "pass",
      })
      expect(report.screenshots).toHaveLength(VISION_COUNT * WIDTHS.length)
      expect([...new Set(report.screenshots.map((shot) => shot.width))]).toEqual([...WIDTHS])
      for (const shot of report.screenshots) {
        const bytes = await readFile(join(dir, shot.file))
        expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])
      }
      const narrow = report.screenshots.find((s) => s.vision === 1 && s.width === 375)
      const wide = report.screenshots.find((s) => s.vision === 1 && s.width === 1280)
      expect((await stat(join(dir, narrow?.file ?? "missing"))).size).not.toBe(
        (await stat(join(dir, wide?.file ?? "missing"))).size,
      )
      expect(report.video).toBe("captures/interaction.webm")
      expect((await stat(join(dir, report.video ?? "missing"))).size).toBeGreaterThan(1000)
      expect(await Bun.file(join(dir, "logs", "build.log")).exists()).toBe(true)
      const scans = report.accessibility ?? []
      expect(scans).toHaveLength(VISION_COUNT * WIDTHS.length + VISION_COUNT)
      expect(scans.filter((scan) => scan.violations.length > 0)).toEqual([])
      expect(scans.filter((scan) => scan.targetSize).map((scan) => scan.width)).toEqual(
        Array.from({ length: VISION_COUNT }, () => MOBILE_WIDTH),
      )
      expect(
        scans.filter((scan) => scan.state === "interacted").map((scan) => scan.vision),
      ).toEqual([1, 2, 3, 4, 5])
    } finally {
      await cleanup()
    }
  }, 120_000)

  test("a placeholder vision, a console error, a serious axe violation and a failing lint fail their own gates", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["const PLACEHOLDERS = []", "const PLACEHOLDERS = [3]"],
      ["const NOISY = false", "const NOISY = true"],
      ["const INACCESSIBLE = false", "const INACCESSIBLE = true"],
    ])
    await writeFile(join(workspace, "FAIL"), "")
    const report = await capture(dir, workspace)
    await cleanup()
    expect(report.gates.build.status).toBe("pass")
    expect(report.gates.lint.status).toBe("fail")
    expect(report.gates.lint.findings.join("\n")).toContain("check failed")
    expect(report.gates.console.status).toBe("fail")
    expect(report.gates.console.findings.join("\n")).toContain("failed to load its data")
    expect(report.gates.axe.status).toBe("fail")
    expect(report.gates.axe.findings.join("\n")).toContain("image-alt")
    const noAlt = (report.accessibility ?? []).filter((scan) =>
      scan.violations.some((violation) => violation.rule === "image-alt"),
    )
    // Every vision but the placeholder, at every width as loaded and once after the interaction.
    expect(noAlt).toHaveLength((VISION_COUNT - 1) * (WIDTHS.length + 1))
    expect(noAlt.some((scan) => scan.vision === 3)).toBe(false)
    expect(report.gates.visions.status).toBe("fail")
    expect(report.gates.visions.findings.join("\n")).toContain("vision 3")
  }, 120_000)

  test("identical visions fail the visions gate", async () => {
    const { dir, workspace, cleanup } = await fixture([["const SAME = false", "const SAME = true"]])
    const report = await capture(dir, workspace)
    await cleanup()
    expect(report.gates.visions.status).toBe("fail")
    expect(report.gates.visions.findings.join("\n")).toContain("render identically")
    expect(report.gates.console.status).toBe("pass")
  }, 120_000)
})

describe("capture without an app", () => {
  test("a failing build skips the browser gates and stores no screenshots", async () => {
    const { dir, workspace, cleanup } = await fixture()
    await rm(join(workspace, "public"), { recursive: true })
    const report = await capture(dir, workspace)
    await cleanup()
    expect(report.gates.build.status).toBe("fail")
    expect(report.gates.console.status).toBe("skipped")
    expect(report.gates.axe.status).toBe("skipped")
    expect(report.gates.visions.status).toBe("skipped")
    expect(report.screenshots).toEqual([])
    expect(report.video).toBeUndefined()
    expect(report.accessibility).toBeUndefined()
  }, 60_000)
})

describe("a project script as a gate", () => {
  /** A workspace whose scripts are `scripts`, with its logs folder. */
  const project = async (scripts: Record<string, string>, files: Record<string, string> = {}) => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-gate-"))
    const workspace = join(dir, "workspace")
    const logs = join(dir, "logs")
    await mkdir(workspace, { recursive: true })
    await mkdir(logs, { recursive: true })
    await writeFile(join(workspace, "package.json"), JSON.stringify({ scripts }))
    for (const [name, text] of Object.entries(files)) await writeFile(join(workspace, name), text)
    return { workspace, logs, cleanup: () => rm(dir, { recursive: true, force: true }) }
  }
  const gate = (workspace: string, logs: string, script: string, timeoutMs?: number) =>
    Effect.runPromise(commandGate(workspace, logs, script, script, timeoutMs))

  test("a script that exits 0 passes and one that fails keeps the tail of its output", async () => {
    const { workspace, logs, cleanup } = await project({
      good: "bun -e \"console.log('fine')\"",
      bad: "bun -e \"console.log('broken'); process.exit(2)\"",
    })
    try {
      expect(await gate(workspace, logs, "good")).toMatchObject({ status: "pass", findings: [] })
      expect(await gate(workspace, logs, "bad")).toMatchObject({
        status: "fail",
        summary: "bun run bad exited 2",
        findings: expect.arrayContaining(["broken"]),
      })
      expect(await readFile(join(logs, "bad.log"), "utf8")).toContain("broken")
    } finally {
      await cleanup()
    }
  })

  test.skipIf(process.platform === "win32")(
    "a script that never ends fails its gate when the limit runs out, and its background child is killed",
    async () => {
      const { workspace, logs, cleanup } = await project(
        { hang: "bun hang.ts" },
        {
          "hang.ts": `import { spawn } from "node:child_process"
import { writeFileSync } from "node:fs"
const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 300000)"], { stdio: "inherit" })
writeFileSync("child.pid", String(child.pid))
console.log("started")
setInterval(() => {}, 1000)
`,
        },
      )
      try {
        const started = performance.now()
        const result = await gate(workspace, logs, "hang", 3000)
        expect(performance.now() - started).toBeLessThan(15_000)
        expect(result.status).toBe("fail")
        expect(result.summary).toBe(
          "bun run hang was stopped after 3 s, the time limit for a command",
        )
        expect(result.findings).toContain("started")
        const pid = Number(await readFile(join(workspace, "child.pid"), "utf8"))
        // Gone, or a zombie nothing has reaped yet. A killed process closes its files (which ends
        // the reads the gate waits for) a moment before it becomes a zombie, so it may still be
        // exiting when the gate returns.
        const ended = async () => {
          const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => "")
          return stat === "" || /^\d+ \(.*\) [ZX]/.test(stat)
        }
        for (let waited = 0; waited < 40 && !(await ended()); waited++) await Bun.sleep(25)
        expect(await ended()).toBe(true)
      } finally {
        await cleanup()
      }
    },
    60_000,
  )
})
