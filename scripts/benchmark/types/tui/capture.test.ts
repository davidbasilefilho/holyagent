import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Schema } from "effect"
import { chromium } from "playwright"

import { BENCHMARK_DIRECTORY, REPOSITORY_ROOT } from "../../assets.ts"
import {
  decodeCapture,
  encodeCapture,
  screenshotsOf,
  type TypedCaptureReport,
} from "../../schema.ts"
import { capture, DRIVER_FOLDER } from "./capture.ts"
import { Frame, INTERACTION_STEPS } from "./frames.ts"

const FIXTURE = join(BENCHMARK_DIRECTORY, "fixtures", "tui")

// The pictures and the video need a browser and Playwright's ffmpeg: probe both by opening a
// recording page, so a machine without them skips instead of failing.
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

/**
 * Copies the fixture app, edits its knobs (`src/config.ts`) and links the repository's own
 * `node_modules`, which hold OpenTUI and Solid, so the copy runs as an installed workspace does.
 */
const fixture = async (edits: ReadonlyArray<readonly [string, string]> = []) => {
  const dir = await mkdtemp(join(tmpdir(), "benchmark-tui-capture-"))
  const workspace = join(dir, "workspace")
  await cp(FIXTURE, workspace, { recursive: true })
  await symlink(join(REPOSITORY_ROOT, "node_modules"), join(workspace, "node_modules"))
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

/** Reads a stored frame back through its schema, as the results app would. */
const decodeFrame = (text: string) =>
  Effect.runPromise(
    Schema.decodeUnknownEffect(Schema.fromJsonString(Frame))(text, { onExcessProperty: "error" }),
  )

describe.skipIf(!browserAvailable)("the terminal capture against the fixture app", () => {
  test("a sound app passes all six gates and stores frames, pictures, the interaction and a video", async () => {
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
      // The record decodes as a terminal report, as the store reads it back.
      const decoded = await Effect.runPromise(
        encodeCapture(report).pipe(Effect.flatMap((text) => decodeCapture("capture.json", text))),
      )
      expect(decoded.type).toBe("tui")
      expect(screenshotsOf(report).map((shot) => shot.label)).toEqual(
        [1, 2, 3, 4, 5].flatMap(() => ["80x24", "120x40", "160x50"]),
      )
      for (const shot of report.screenshots) {
        const bytes = await readFile(join(dir, shot.file))
        expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])
      }
      const frames = report.files.filter((file) => file.kind === "frame")
      expect(frames).toHaveLength(15)
      const wide = frames.find((file) => file.vision === 2 && file.size?.width === 160)
      const frame = await decodeFrame(await readFile(join(dir, wide?.file ?? "missing"), "utf8"))
      expect(frame).toMatchObject({ cols: 160, rows: 50 })
      expect(JSON.stringify(frame)).toContain("Tide · Ledger")
      // The colours of each cell are kept: vision 2's accent is amber.
      expect(JSON.stringify(frame)).toContain("#fbbf24ff")
      const interaction = report.files.find(
        (file) => file.kind === "interaction" && file.vision === 1,
      )
      const recorded = JSON.parse(
        await readFile(join(dir, interaction?.file ?? "missing"), "utf8"),
      ) as {
        steps: Array<{ label: string }>
        frames: Array<{ atMs: number; step: number; frame: { text: string } }>
      }
      expect(recorded.steps.map((step) => step.label)).toEqual(
        INTERACTION_STEPS.map((step) => step.label),
      )
      const times = recorded.frames.map((entry) => entry.atMs)
      expect(times).toEqual(times.toSorted((a, b) => a - b))
      const texts = recorded.frames.map((entry) => entry.frame.text).join("\n")
      expect(texts).toContain("Moving to 11:00")
      expect(texts).toContain("Focus running")
      expect(texts).toContain("Weekly review")
      expect(
        report.files
          .filter((file) => file.kind === "interaction-step" && file.vision === 1)
          .map((file) => file.label),
      ).toEqual(INTERACTION_STEPS.filter((step) => step.keyframe).map((step) => step.label))
      expect(report.video).toBe("captures/interaction.webm")
      expect((await stat(join(dir, report.video ?? "missing"))).size).toBeGreaterThan(1000)
      expect(await Bun.file(join(dir, "logs", "render-vision-1.log")).exists()).toBe(true)
      expect(await Bun.file(join(workspace, DRIVER_FOLDER, "driver.ts")).exists()).toBe(false)
    } finally {
      await cleanup()
    }
  }, 300_000)

  test("a placeholder, a crash, a console error, stray escape codes, copies and a failing lint fail their own gates", async () => {
    const { dir, workspace, cleanup } = await fixture([
      ["PLACEHOLDERS: Array<number> = []", "PLACEHOLDERS: Array<number> = [3]"],
      ["CRASHING: Array<number> = []", "CRASHING: Array<number> = [2]"],
      ["NOISY = false", "NOISY = true"],
      ["GARBAGE = false", "GARBAGE = true"],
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
      expect(runtime).toContain("vision 2 80x24: Error: vision 2 cannot start")
      expect(runtime).toContain("failed to load its data")
      expect(report.gates["frames"]?.findings.join("\n")).toMatch(
        /vision 1 at 80x24: row 1 holds a (control character|printed escape sequence)/,
      )
      const visions = report.gates["visions"]?.findings.join("\n") ?? ""
      expect(visions).toContain("vision 2 at 80x24: did not render")
      expect(visions).toContain("vision 3 at 80x24: still the starter placeholder")
      expect(visions).toContain("visions 1 and 4 render identically at 160x50")
    } finally {
      await cleanup()
    }
  }, 300_000)
})

describe("the terminal capture without an app", () => {
  test("a failing build skips the rendered gates and stores no frames", async () => {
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
})
