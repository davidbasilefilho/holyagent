import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"
import { chromium } from "playwright"

import { BENCHMARK_DIRECTORY } from "./assets.ts"
import {
  browserGates,
  captureRun,
  commandGate,
  type BrowserObservations,
  type VisionLoad,
} from "./capture.ts"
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
