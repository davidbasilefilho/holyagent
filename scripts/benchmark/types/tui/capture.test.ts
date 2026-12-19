import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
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
import { capture, DRIVER_FOLDER, renderVisions } from "./capture.ts"
import { Frame, INTERACTION_STEPS, tuiGates, type VisionRun } from "./frames.ts"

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

/**
 * Whether a process is still there (a zombie does not count: its parent is gone and nothing waits
 * for it).
 */
const alive = async (pid: number) => {
  try {
    process.kill(pid, 0)
  } catch {
    return false
  }
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => undefined)
  return stat === undefined || !/^\d+ \(.*\) [ZX]/.test(stat)
}

/**
 * Whether a process is gone within a short while: a SIGKILL is delivered asynchronously, so the
 * child can still be running for a moment after the renderer's group was killed.
 */
const goneSoon = async (pid: number) => {
  const deadline = performance.now() + 2000
  while (await alive(pid)) {
    if (performance.now() > deadline) return false
    await Bun.sleep(50)
  }
  return true
}

/** The source of a vision that starts a child holding the capture's pipes, then `body`. */
const withBackgroundChild = (body: string) => `import { spawn } from "node:child_process"
import { writeFileSync } from "node:fs"
import { Tide } from "../../tide.tsx"

const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 300000)"], { stdio: "inherit" })
writeFileSync(\`\${process.cwd()}/child.pid\`, String(child.pid))
${body}
export default function Vision() {
  return <Tide number={1} />
}
`

/** The source of a vision whose module runs `body` as it loads. */
const onLoad = (body: string) => `${body}
import { Tide } from "../../tide.tsx"
export default function Vision() {
  return <Tide number={1} />
}
`

const FOREVER = "for (;;);"

/** Renders vision 1 of a fixture whose vision 1 is `source`, under a render limit. */
const renderOne = async (source: string, renderTimeoutMs: number) => {
  const { dir, workspace, cleanup } = await fixture()
  try {
    await writeFile(join(workspace, "src", "vision", "1", "index.tsx"), source)
    const logs = join(dir, "logs")
    await mkdir(logs, { recursive: true })
    const started = performance.now()
    const [run] = await Effect.runPromise(
      renderVisions(workspace, logs, { renderTimeoutMs, visions: [1] }),
    )
    const elapsedMs = performance.now() - started
    const pid = await readFile(join(workspace, "child.pid"), "utf8").then(Number, () => undefined)
    return { run: run as VisionRun, elapsedMs, pid, left: () => cleanup() }
  } catch (error) {
    await cleanup()
    throw error
  }
}

describe("the terminal renderer's process", () => {
  test("a background child a vision starts neither holds the capture up nor outlives the renderer", async () => {
    const { run, elapsedMs, pid, left } = await renderOne(withBackgroundChild(""), 60_000)
    try {
      // The renderer finishes in about 10 s; the child would sleep for 300 s.
      expect(elapsedMs).toBeLessThan(40_000)
      expect(typeof run.result).toBe("object")
      expect(pid).toBeGreaterThan(0)
      expect(await goneSoon(pid ?? 0)).toBe(true)
    } finally {
      await left()
    }
  }, 60_000)

  test("a renderer that runs past its limit is stopped with its background child, at once", async () => {
    // The limit leaves a loaded runner time to reach the vision, which writes the child's pid before
    // it loops: with no pid the renderer was stopped before the case began, and `alive(0)` would
    // probe this test's own process group.
    const { run, elapsedMs, pid, left } = await renderOne(withBackgroundChild(FOREVER), 10_000)
    try {
      expect(run.result).toMatch(/^the renderer was stopped after 10 s before it wrote its frames/)
      expect(elapsedMs).toBeLessThan(25_000)
      expect(pid).toBeGreaterThan(0)
      expect(await goneSoon(pid ?? 0)).toBe(true)
    } finally {
      await left()
    }
  }, 60_000)

  test("a hang in the interaction keeps the three stills and fails the runtime gate", async () => {
    // The fourth mount is the interaction's (the stills come first, one mount per size).
    const hang = `import { appendFileSync, readFileSync } from "node:fs"
import { Tide } from "../../tide.tsx"

export default function Vision() {
  const mounts = \`\${process.cwd()}/mounts\`
  appendFileSync(mounts, "x")
  if (readFileSync(mounts, "utf8").length === 4) for (;;);
  return <Tide number={1} />
}
`
    const { run, elapsedMs, left } = await renderOne(hang, 14_000)
    try {
      expect(typeof run.result).toBe("object")
      const result = run.result as Exclude<VisionRun["result"], string>
      expect(result.stills.map((still) => still.frame !== null)).toEqual([true, true, true])
      expect(result.interaction).toBeNull()
      expect(result.errors.join("\n")).toContain("the renderer was stopped after 14 s")
      expect(elapsedMs).toBeLessThan(30_000)
      const gates = tuiGates([run], 1)
      expect(gates.runtime.findings.join("\n")).toContain("vision 1 the renderer was stopped")
      expect(gates.visions.findings.join("\n")).not.toContain("vision 1 at")
    } finally {
      await left()
    }
  }, 60_000)

  test("a renderer that exits before it wrote its frames says so with its exit code", async () => {
    const { run, left } = await renderOne(onLoad("process.exit(3)"), 30_000)
    try {
      expect(run.result).toMatch(/^the renderer exited with code 3 before it wrote its frames/)
    } finally {
      await left()
    }
  }, 60_000)

  test("a renderer a signal ended is a crash, not a timeout", async () => {
    const { run, left } = await renderOne(onLoad('process.kill(process.pid, "SIGKILL")'), 30_000)
    try {
      expect(run.result).toMatch(/^the renderer crashed with signal SIGKILL before it wrote/)
      expect(run.result).not.toContain("stopped after")
    } finally {
      await left()
    }
  }, 60_000)

  test("a result file that does not decode is reported as such", async () => {
    const { run, left } = await renderOne(
      onLoad('await Bun.write(process.argv[3] ?? "", \'{"vision":1}\')\nprocess.exit(0)'),
      30_000,
    )
    try {
      expect(run.result).toMatch(/result-1\.json does not decode/)
    } finally {
      await left()
    }
  }, 60_000)
})
