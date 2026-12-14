import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"
import { chromium } from "playwright"

import { BENCHMARK_DIRECTORY } from "./assets.ts"
import { browserGates, captureRun, type BrowserObservations, type VisionLoad } from "./capture.ts"
import { VISION_COUNT, WIDTHS } from "./schema.ts"

const FIXTURE = join(BENCHMARK_DIRECTORY, "fixtures", "app")

const load = (overrides: Partial<VisionLoad> & { vision: number; width: number }): VisionLoad => ({
  screenshot: `captures/vision-${overrides.vision}-${overrides.width}.png`,
  screenshotHash: `hash-${overrides.vision}`,
  placeholder: false,
  textLength: 200,
  crashed: false,
  serious: [],
  ...overrides,
})

const allLoads = (change: (load: VisionLoad) => VisionLoad = (value) => value) =>
  WIDTHS.flatMap((width) =>
    Array.from({ length: VISION_COUNT }, (_, index) => change(load({ vision: index + 1, width }))),
  )

describe("the browser gates", () => {
  test("clean loads pass every gate", () => {
    const gates = browserGates({ loads: allLoads(), consoleErrors: [], video: "v.webm" }, 5)
    expect(gates.console.status).toBe("pass")
    expect(gates.axe.status).toBe("pass")
    expect(gates.visions.status).toBe("pass")
  })

  test("a console error, a serious violation and a placeholder each fail their own gate", () => {
    const seen: BrowserObservations = {
      loads: allLoads((entry) =>
        entry.vision === 2 && entry.width === 375
          ? { ...entry, serious: ["vision 2 at 375px: image-alt (critical) on 1 element(s)"] }
          : entry.vision === 4
            ? { ...entry, placeholder: true }
            : entry,
      ),
      consoleErrors: ["vision 1 at 375px: boom", "vision 1 at 375px: boom"],
      video: undefined,
    }
    const gates = browserGates(seen, 5)
    expect(gates.console).toMatchObject({ status: "fail", findings: ["vision 1 at 375px: boom"] })
    expect(gates.axe.status).toBe("fail")
    expect(gates.axe.findings).toHaveLength(1)
    expect(gates.visions.status).toBe("fail")
    expect(gates.visions.findings.some((finding) => finding.includes("vision 4"))).toBe(true)
  })

  test("a page with too little text, a crash, or a missing vision fails the visions gate", () => {
    expect(
      browserGates(
        {
          loads: allLoads((e) => (e.vision === 1 ? { ...e, textLength: 3 } : e)),
          consoleErrors: [],
          video: undefined,
        },
        1,
      ).visions.status,
    ).toBe("fail")
    expect(
      browserGates(
        {
          loads: allLoads((e) => (e.vision === 1 ? { ...e, crashed: true } : e)),
          consoleErrors: [],
          video: undefined,
        },
        1,
      ).visions.status,
    ).toBe("fail")
    expect(
      browserGates(
        { loads: allLoads().filter((e) => e.vision !== 5), consoleErrors: [], video: undefined },
        1,
      ).visions.status,
    ).toBe("fail")
  })

  test("five visions that render identically at the widest width are not five visions", () => {
    const gates = browserGates(
      {
        loads: allLoads((e) => ({ ...e, screenshotHash: "same" })),
        consoleErrors: [],
        video: undefined,
      },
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
  }, 60_000)
})
