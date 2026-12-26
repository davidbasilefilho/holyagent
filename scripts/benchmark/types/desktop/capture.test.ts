import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"
import { chromium } from "playwright"

import { BENCHMARK_DIRECTORY } from "../../assets.ts"
import {
  decodeCapture,
  encodeCapture,
  screenshotsOf,
  type TypedCaptureReport,
} from "../../schema.ts"
import { capture, captureWith, concatEntry, startDisplay } from "./capture.ts"
import { INTERACTION_STEPS } from "./observations.ts"

const FIXTURE = join(BENCHMARK_DIRECTORY, "fixtures", "desktop")

/** The starter's install, which holds Electron; a fixture links it as an installed workspace has it. */
const INSTALLED = join(BENCHMARK_DIRECTORY, "starters", "desktop", "node_modules")

// The pictures need Electron (installed with `bun install` in the starter), a display (Xvfb on
// Linux) and Playwright's ffmpeg for the recordings; probe each, so a machine without them skips.
const electronInstalled = await Bun.file(join(INSTALLED, "electron", "path.txt")).exists()
const displayAvailable = process.platform !== "linux" || Bun.which("Xvfb") !== null
const recorderAvailable = await chromium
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
const canLaunch = electronInstalled && displayAvailable && recorderAvailable

/**
 * Copies the fixture app, edits its knobs (`src/config.ts`) and, unless told not to, links the
 * starter's `node_modules`, which hold Electron, so the copy runs as an installed workspace does.
 */
const fixture = async (edits: ReadonlyArray<readonly [string, string]> = [], link = true) => {
  const dir = await mkdtemp(join(tmpdir(), "benchmark-desktop-capture-"))
  const workspace = join(dir, "workspace")
  await cp(FIXTURE, workspace, { recursive: true })
  if (link) await symlink(INSTALLED, join(workspace, "node_modules"))
  const config = join(workspace, "src", "config.ts")
  let source = await readFile(config, "utf8")
  for (const [from, to] of edits) source = source.replace(from, to)
  await writeFile(config, source)
  return { dir, workspace, cleanup: () => rm(dir, { recursive: true, force: true }) }
}

const run = (dir: string, workspace: string) =>
  Effect.runPromise(capture({ runId: "fixture", runDirectory: dir, workspace })).then(
    (report) => report as TypedCaptureReport,
  )

const statuses = (report: TypedCaptureReport) =>
  Object.fromEntries(Object.entries(report.gates).map(([name, gate]) => [name, gate.status]))

describe.skipIf(!canLaunch)("the desktop capture against the fixture app", () => {
  test("a sound app passes all six gates and stores a picture per vision and size, the interaction and a video", async () => {
    const { dir, workspace, cleanup } = await fixture()
    try {
      const report = await run(dir, workspace)
      expect(statuses(report)).toEqual({
        build: "pass",
        typecheck: "pass",
        lint: "pass",
        runtime: "pass",
        frames: "pass",
        visions: "pass",
      })
      // The record decodes as a desktop report, as the store reads it back.
      const decoded = await Effect.runPromise(
        encodeCapture(report).pipe(Effect.flatMap((text) => decodeCapture("capture.json", text))),
      )
      expect(decoded.type).toBe("desktop")
      expect(screenshotsOf(report).map((shot) => shot.label)).toEqual(
        [1, 2, 3, 4, 5].flatMap(() => ["800x600px", "1280x800px", "1680x1050px"]),
      )
      for (const shot of report.screenshots) {
        const bytes = await readFile(join(dir, shot.file))
        expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])
      }
      // The scripted keys reached the app: the timer ran and the weekly review opened.
      const steps = report.files.filter((file) => file.kind === "interaction-step")
      expect(steps.filter((file) => file.vision === 1).map((file) => file.label)).toEqual(
        INTERACTION_STEPS.filter((step) => step.keyframe).map((step) => step.label),
      )
      for (const file of steps)
        expect((await stat(join(dir, file.file))).size).toBeGreaterThan(1000)
      // Every vision's recording is kept; one joined video needs an `ffmpeg` on the path.
      const recordings = report.files.filter((file) => file.kind === "video")
      expect(recordings.map((file) => file.vision)).toEqual([1, 2, 3, 4, 5])
      for (const file of recordings)
        expect((await stat(join(dir, file.file))).size).toBeGreaterThan(1000)
      if (Bun.which("ffmpeg") !== null) {
        expect(report.video).toBe("captures/interaction.webm")
        expect((await stat(join(dir, report.video ?? "missing"))).size).toBeGreaterThan(1000)
      }
      expect(await Bun.file(join(dir, "logs", "drive-vision-1.log")).exists()).toBe(true)
    } finally {
      await cleanup()
    }
  }, 300_000)

  test("a placeholder, a crash, console and main-process errors, a flat window, copies and a failing lint fail their own gates", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["PLACEHOLDERS: Array<number> = []", "PLACEHOLDERS: Array<number> = [3]"],
      ["CRASHING: Array<number> = []", "CRASHING: Array<number> = [2]"],
      ["INVISIBLE: Array<number> = []", "INVISIBLE: Array<number> = [4]"],
      ["NOISY = false", "NOISY = true"],
      ["MAIN_ERROR = false", "MAIN_ERROR = true"],
      ["SAME = false", "SAME = true"],
    ])
    try {
      await writeFile(join(workspace, "FAIL"), "")
      const report = await run(dir, workspace)
      expect(statuses(report)).toEqual({
        build: "pass",
        typecheck: "fail",
        lint: "fail",
        runtime: "fail",
        frames: "fail",
        visions: "fail",
      })
      const runtime = report.gates["runtime"]?.findings.join("\n") ?? ""
      expect(runtime).toContain("vision 2 cannot start")
      expect(runtime).toContain("failed to load its data")
      expect(runtime).toContain("main process console.error: main: cannot read the settings file")
      const frames = report.gates["frames"]?.findings.join("\n") ?? ""
      expect(frames).toContain(
        "vision 4 at 1280x800: the window is blank (0 pixel(s) differ from its background)",
      )
      const visions = report.gates["visions"]?.findings.join("\n") ?? ""
      expect(visions).toContain("vision 3 at 800x600: still the starter placeholder")
      expect(visions).toContain("vision 2 at 800x600: only 0 characters of text")
      expect(visions).toContain("visions 1 and 5 render identically at 1680x1050")
    } finally {
      await cleanup()
    }
  }, 300_000)
})

/**
 * The processes of one test left running: those whose command line names its folder `dir`, which
 * holds the workspace (the app and what it started), the capture's scratch folder (the profiles,
 * and the Xvfb whose frame buffer lives there). Another capture on the machine has its own folder.
 */
const leftover = async (dir: string) => {
  const found = await $`pgrep -af ${dir}`.quiet().nothrow().text()
  return found.trim().split("\n").filter(Boolean)
}

/** The capture with its limits and its scratch folder inside the test's own `dir`. */
const limited = (dir: string, workspace: string, budgetMs: number, timeoutMs: number) =>
  Effect.runPromise(
    captureWith({ budgetMs, timeoutMs, scratchRoot: dir })({
      runId: "fixture",
      runDirectory: dir,
      workspace,
    }),
  ).then((result) => result as TypedCaptureReport)

describe.skipIf(!canLaunch)("the desktop capture of an app that hangs or crashes", () => {
  test("a main process that stops answering fails the runtime gate with what the driver saw", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["HANGING: Array<number> = []", "HANGING: Array<number> = [2]"],
    ])
    try {
      const report = await limited(dir, workspace, 25_000, 120_000)
      expect(report.gates["runtime"]?.status).toBe("fail")
      expect(report.gates["runtime"]?.findings.join("\n")).toContain("vision 2:")
      expect(report.gates["visions"]?.status).toBe("fail")
      expect(await leftover(dir)).toEqual([])
    } finally {
      await cleanup()
    }
  }, 300_000)

  test("an Electron that crashes fails the runtime and visions gates and leaves no process behind", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["ABORTING: Array<number> = []", "ABORTING: Array<number> = [5]"],
    ])
    try {
      const report = await limited(dir, workspace, 120_000, 135_000)
      expect(report.gates["runtime"]?.status).toBe("fail")
      expect(report.gates["runtime"]?.findings.join("\n")).toContain("vision 5:")
      expect(report.gates["visions"]?.status).toBe("fail")
      expect(screenshotsOf(report).filter((shot) => shot.vision === 4)).toHaveLength(3)
      expect(await leftover(dir)).toEqual([])
    } finally {
      await cleanup()
    }
  }, 300_000)

  test("a driver that outlives its limit is killed with its process group, Electron too, and reported as stopped", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["HANGING: Array<number> = []", "HANGING: Array<number> = [3]"],
    ])
    try {
      const report = await limited(dir, workspace, 120_000, 30_000)
      expect(report.gates["runtime"]?.status).toBe("fail")
      expect(report.gates["runtime"]?.findings.join("\n")).toContain(
        "vision 3: the driver was stopped with its process group after 30 s before it wrote its result",
      )
      // The other four visions still ran.
      expect(screenshotsOf(report).filter((shot) => shot.vision === 1)).toHaveLength(3)
      expect(await leftover(dir)).toEqual([])
    } finally {
      await cleanup()
    }
  }, 400_000)

  test("an app that will not close is killed with its whole process group, and no helper it started is left", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["UNCLOSABLE: Array<number> = []", "UNCLOSABLE: Array<number> = [2]"],
    ])
    try {
      const report = await limited(dir, workspace, 120_000, 135_000)
      // The close timed out, but the vision still gave its pictures.
      expect(screenshotsOf(report).filter((shot) => shot.vision === 2)).toHaveLength(3)
      expect(await leftover(dir)).toEqual([])
    } finally {
      await cleanup()
    }
  }, 400_000)
})

describe.skipIf(process.platform !== "linux" || !displayAvailable)("the virtual display", () => {
  test("each capture gets an Xvfb of its own, even at once, and it is gone when the capture ends", async () => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-desktop-display-"))
    try {
      const { displays, running } = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const started = yield* Effect.all([startDisplay(dir), startDisplay(dir)])
            const found = yield* Effect.promise(() => leftover(dir))
            return { displays: started, running: found }
          }),
        ),
      )
      expect(displays[0].env["DISPLAY"]).toBeDefined()
      expect(displays[0].env["DISPLAY"]).not.toBe(displays[1].env["DISPLAY"])
      // Two servers, one per display, each started by this test's own call.
      expect(running.filter((line) => line.includes("Xvfb"))).toHaveLength(2)
      expect(await leftover(dir)).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 60_000)
})

describe("the list of recordings handed to ffmpeg", () => {
  test("a quote in a path is closed and escaped, so the entry still names the file", () => {
    expect(concatEntry("/runs/it's here/a.webm")).toBe("file '/runs/it'\\''s here/a.webm'\n")
    expect(concatEntry("/runs/plain/a.webm")).toBe("file '/runs/plain/a.webm'\n")
  })
})

describe("the desktop capture without an app", () => {
  test("a failing build skips the rendered gates and stores no pictures", async () => {
    const { dir, workspace, cleanup } = await fixture()
    try {
      await rm(join(workspace, "src"), { recursive: true })
      const report = await run(dir, workspace)
      expect(report.gates["build"]?.status).toBe("fail")
      for (const gate of ["runtime", "frames", "visions"])
        expect(report.gates[gate]?.status).toBe("skipped")
      expect(report.screenshots).toEqual([])
      expect(report.files).toEqual([])
      expect(report.video).toBeUndefined()
    } finally {
      await cleanup()
    }
  }, 60_000)

  test("a workspace without Electron is a capture that cannot run, not a failed gate", async () => {
    const { dir, workspace, cleanup } = await fixture([], false)
    try {
      const error = await Effect.runPromise(
        Effect.flip(capture({ runId: "fixture", runDirectory: dir, workspace })),
      )
      expect(error._tag).toBe("CaptureFailed")
      expect(error.message).toContain("Electron is not installed in the workspace")
    } finally {
      await cleanup()
    }
  }, 60_000)
})
