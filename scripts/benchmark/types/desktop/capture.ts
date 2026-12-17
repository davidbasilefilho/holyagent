import { access, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { commandGate, iso, LOG_DIRECTORY, runLimited, seconds, skipped } from "../../capture.ts"
import { BenchmarkFile, CaptureFailed } from "../../errors.ts"
import {
  type CaptureFile,
  type Screenshot,
  type TypedCaptureReport,
  VISION_COUNT,
} from "../../schema.ts"
import { CAPTURES_DIR, ensureDirectory, writeText } from "../../store.ts"
import type { CaptureFunction } from "../contract.ts"
import {
  decodeDriverResult,
  desktopGates,
  type DriverRequest,
  INTERACTION_SIZE,
  SETTLE_MS,
  type VisionRun,
} from "./observations.ts"
import { DESKTOP_SIZES } from "./spec.ts"

/** The driver, run for each vision in a process of its own (`driver.ts`). */
const DRIVER = join(import.meta.dir, "driver.ts")

/** The hook the driver preloads into the main process (`main-hook.cjs`). */
const MAIN_HOOK = join(import.meta.dir, "main-hook.cjs")

/** How long a vision's driver may take in all before it stops itself. */
export const DRIVER_BUDGET_MS = 120_000

/** How long past its budget a driver process is left before it is stopped from outside. */
const GRACE_MS = 15_000

/** The limits one vision's driver runs under; tests lower them. */
export interface DriveLimits {
  /** How long the driver may take in all before it stops itself and writes what it saw. */
  readonly budgetMs: number
  /** How long the driver process may run before its whole process group is killed. */
  readonly timeoutMs: number
}

const DEFAULT_LIMITS: DriveLimits = {
  budgetMs: DRIVER_BUDGET_MS,
  timeoutMs: DRIVER_BUDGET_MS + GRACE_MS,
}

/** The size of the virtual screen: larger than the largest window, so no window is clipped. */
const SCREEN = "1920x1200x24"

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

/**
 * The Electron executable the workspace installed (`node_modules/electron`), or why there is none.
 * The starter's own install step downloads it, outside the agent's session.
 */
export const findElectron = (workspace: string) =>
  Effect.gen(function* () {
    const folder = join(workspace, "node_modules", "electron")
    const name = yield* io(folder, () => readFile(join(folder, "path.txt"), "utf8")).pipe(
      Effect.mapError(
        () =>
          new CaptureFailed({
            detail: `Electron is not installed in the workspace (${folder} has no path.txt): run bun install there`,
          }),
      ),
    )
    const executable = join(folder, "dist", name.trim())
    if (!(yield* io(executable, () => Bun.file(executable).exists())))
      return yield* new CaptureFailed({
        detail: `the Electron binary ${executable} is missing: run node node_modules/electron/install.js in the workspace`,
      })
    return executable
  })

/** A display to open windows on, as the environment variables a process needs to use it. */
interface Display {
  readonly env: Readonly<Record<string, string>>
}

// `Bun.file(...).exists()` sees regular files only, and an X server's socket is not one.
const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  )

/** Waits for Xvfb to be ready on `number`, or for it to exit (the number is taken). */
const xvfbReady = async (child: ReturnType<typeof Bun.spawn>, number: number) => {
  let exited = false
  void child.exited.then(() => {
    exited = true
  })
  for (let waited = 0; waited < 5000 && !exited; waited += 50) {
    if (await exists(`/tmp/.X11-unix/X${number}`)) return true
    await Bun.sleep(50)
  }
  return false
}

/**
 * The virtual display the windows open on. On Linux that is an Xvfb of its own (no window manager,
 * so no window chrome), stopped when the capture ends and with it any app left running; the
 * machine's own display is never used. Elsewhere the app opens its window on the desktop.
 */
export const startDisplay = Effect.acquireRelease(
  Effect.tryPromise({
    try: async (): Promise<{ display: Display; stop: () => void }> => {
      if (process.platform !== "linux") return { display: { env: {} }, stop: () => undefined }
      if (Bun.which("Xvfb") === null)
        throw new Error("Xvfb is not installed (on Debian and Ubuntu: apt install xvfb)")
      for (let number = 90; number < 130; number += 1) {
        const child = Bun.spawn({
          cmd: ["Xvfb", `:${number}`, "-screen", "0", SCREEN, "-nolisten", "tcp"],
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
        })
        if (await xvfbReady(child, number))
          return {
            display: { env: { DISPLAY: `:${number}`, XDG_SESSION_TYPE: "x11" } },
            stop: () => child.kill("SIGTERM"),
          }
        child.kill("SIGKILL")
      }
      throw new Error("no free display number from :90 to :129")
    },
    catch: (cause) =>
      new CaptureFailed({ detail: `cannot start a virtual display: ${String(cause)}` }),
  }),
  ({ stop }) => Effect.sync(stop),
).pipe(Effect.map(({ display }) => display))

/** The switches every launch gets: its own profile, and on Linux what a container needs. */
const electronFlags = (profile: string) => [
  `--user-data-dir=${profile}`,
  ...(process.platform === "linux"
    ? ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"]
    : []),
]

const tail = (text: string) => text.trim().split("\n").slice(-3).join(" / ")

/**
 * Stops the app a driver left running (its process id is still in `pidFile`): Playwright starts
 * Electron in a process group of its own, so killing the driver's group does not reach it. The
 * driver removes the file once it has closed the app, so a file left is a driver that was stopped.
 */
const stopApp = async (pidFile: string) => {
  const text = await readFile(pidFile, "utf8").catch(() => "")
  const pid = Number.parseInt(text, 10)
  if (!Number.isInteger(pid) || pid <= 1) return
  try {
    process.kill(process.platform === "win32" ? pid : -pid, "SIGKILL")
  } catch {
    // The app is gone already.
  }
}

/** Why a driver that wrote no result ended: the limit killed it, a signal ended it, or it exited. */
const abnormalEnd = (ended: Awaited<ReturnType<typeof runLimited>>, limits: DriveLimits) =>
  ended.timedOut
    ? `the driver was stopped with its process group after ${seconds(limits.timeoutMs)}`
    : ended.signal !== null
      ? `the driver crashed with signal ${ended.signal}`
      : `the driver exited with code ${ended.code}`

/**
 * Runs the driver for one vision, keeping its output in the run's logs, and gives its decoded
 * result, or why there is none (it crashed, timed out or wrote nothing that decodes). The process
 * runs under `runLimited`, which kills it and anything it started in its process group when it ends
 * or runs out of time, as neither the Bun Shell nor a plain spawn does. A driver that says the
 * machine cannot record (exit code 3) is a `CaptureFailed`, not a finding.
 */
const driveVision = (
  workspace: string,
  executable: string,
  scratch: string,
  runDirectory: string,
  logs: string,
  display: Display,
  vision: number,
  limits: DriveLimits,
) =>
  Effect.gen(function* () {
    const requestFile = join(scratch, `request-${vision}.json`)
    const resultFile = join(scratch, `result-${vision}.json`)
    const request: DriverRequest = {
      vision,
      executable,
      app: workspace,
      flags: electronFlags(join(scratch, `profile-${vision}`)),
      runDirectory,
      picturesDirectory: CAPTURES_DIR,
      mainHook: MAIN_HOOK,
      mainLog: join(scratch, `main-${vision}.jsonl`),
      pidFile: join(scratch, `app-${vision}.pid`),
      scratch: join(scratch, `video-${vision}`),
      sizes: DESKTOP_SIZES.map((size) => ({ width: size.width, height: size.height })),
      interactionSize: INTERACTION_SIZE,
      settleMs: SETTLE_MS,
      budgetMs: limits.budgetMs,
      display: display.env,
    }
    yield* writeText(requestFile, JSON.stringify(request))
    const ended = yield* Effect.tryPromise({
      try: () =>
        runLimited(
          [process.execPath, DRIVER, requestFile, resultFile],
          workspace,
          limits.timeoutMs,
        ),
      catch: (cause) =>
        new CaptureFailed({ detail: `cannot start the desktop driver: ${String(cause)}` }),
    })
    yield* Effect.promise(() => stopApp(request.pidFile))
    yield* writeText(join(logs, `drive-vision-${vision}.log`), ended.output)
    if (ended.code === 3)
      return yield* new CaptureFailed({
        detail: `the app cannot be recorded on this machine: ${tail(ended.output)}`,
      })
    const text = yield* io(resultFile, () => readFile(resultFile, "utf8")).pipe(
      Effect.orElseSucceed(() => undefined),
    )
    if (text !== undefined) yield* writeText(join(logs, `drive-vision-${vision}.json`), text)
    if (text === undefined)
      return {
        vision,
        result: `${abnormalEnd(ended, limits)} before it wrote its result${tail(ended.output) === "" ? "" : `: ${tail(ended.output)}`}`,
      } satisfies VisionRun
    return yield* decodeDriverResult(resultFile, text).pipe(
      Effect.map((result) => ({ vision, result }) satisfies VisionRun),
      Effect.catchTag("CaptureFailed", (error) =>
        Effect.succeed({ vision, result: error.detail } satisfies VisionRun),
      ),
    )
  })

/**
 * Joins the visions' recordings, in vision order, into one video with a stream copy, and gives its
 * path in the run, or undefined when there is nothing to join or no `ffmpeg` on the path can join
 * it (Playwright's own build cannot: it lacks the concat demuxer). Each vision's recording stays in
 * the run either way.
 */
const joinVideos = (runDirectory: string, scratch: string, files: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async () => {
      const ffmpeg = Bun.which("ffmpeg")
      if (files.length === 0 || ffmpeg === null) return undefined
      const list = join(scratch, "videos.txt")
      await Bun.write(list, files.map((file) => `file '${join(runDirectory, file)}'\n`).join(""))
      const relative = `${CAPTURES_DIR}/interaction.webm`
      const joined =
        await $`${ffmpeg} -y -loglevel error -f concat -safe 0 -i ${list} -c copy ${join(runDirectory, relative)}`
          .quiet()
          .nothrow()
      return joined.exitCode === 0 ? relative : undefined
    },
    catch: (cause) => new CaptureFailed({ detail: `joining the videos failed: ${String(cause)}` }),
  })

/**
 * Captures a finished desktop run: the build, type-check and lint gates on the agent's folder; then
 * each vision launched as an Electron app on a virtual display (`electron <workspace>
 * --vision=<n>`) with Playwright's Electron support (`driver.ts`), its window set to 800x600,
 * 1280x800 and 1680x1050 with a picture of each, and played through the scripted interaction at
 * 1280x800 (`observations.ts`) with the session recorded as video. The runtime, frames and visions
 * gates come from what the driver saw. A failed build leaves them skipped, as the other types do,
 * since there is no app to launch. The pictures are of the window's content: a virtual display has
 * no window manager, so there is no title bar or border to capture.
 */
export const captureWith =
  (limits: DriveLimits): CaptureFunction =>
  (input) =>
    Effect.gen(function* () {
      const now = input.now ?? (() => new Date())
      const startedAt = iso(now)
      const captures = join(input.runDirectory, CAPTURES_DIR)
      const logs = join(input.runDirectory, LOG_DIRECTORY)
      yield* ensureDirectory(captures)
      yield* ensureDirectory(logs)
      const build = yield* commandGate(input.workspace, logs, "build", "build")
      const typecheck = yield* commandGate(input.workspace, logs, "typecheck", "typecheck")
      const lint = yield* commandGate(input.workspace, logs, "lint", "lint")
      const base = {
        schemaVersion: 1,
        runId: input.runId,
        type: "desktop",
        startedAt,
      } as const
      if (build.status !== "pass") {
        const notRun = skipped("the build failed, so the visions were not launched")
        return {
          ...base,
          endedAt: iso(now),
          gates: { build, typecheck, lint, runtime: notRun, frames: notRun, visions: notRun },
          screenshots: [],
          files: [],
        } satisfies TypedCaptureReport
      }
      yield* ensureDirectory(join(captures, "interaction"))
      const executable = yield* findElectron(input.workspace)
      const scratch = yield* io(tmpdir(), () => mkdtemp(join(tmpdir(), "benchmark-desktop-")))
      return yield* Effect.scoped(
        Effect.gen(function* () {
          const display = yield* startDisplay
          const started = performance.now()
          const runs: Array<VisionRun> = []
          for (let vision = 1; vision <= VISION_COUNT; vision += 1)
            runs.push(
              yield* driveVision(
                input.workspace,
                executable,
                scratch,
                input.runDirectory,
                logs,
                display,
                vision,
                limits,
              ),
            )
          const gates = desktopGates(runs, Math.round(performance.now() - started))
          const screenshots: Array<Screenshot> = []
          const files: Array<CaptureFile> = []
          const recordings: Array<string> = []
          for (const { vision, result } of runs) {
            if (typeof result === "string") continue
            for (const load of result.loads)
              screenshots.push({
                vision,
                width: load.width,
                height: load.height,
                unit: "px",
                file: load.screenshot,
              })
            for (const step of result.steps)
              if (step.screenshot !== undefined)
                files.push({
                  kind: "interaction-step",
                  vision,
                  size: { ...INTERACTION_SIZE, unit: "px" },
                  label: step.label,
                  file: step.screenshot,
                })
            if (result.video !== undefined) {
              files.push({ kind: "video", vision, file: result.video })
              recordings.push(result.video)
            }
          }
          const video = yield* joinVideos(input.runDirectory, scratch, recordings)
          return {
            ...base,
            endedAt: iso(now),
            gates: { build, typecheck, lint, ...gates },
            screenshots,
            files,
            ...(video === undefined ? {} : { video }),
          } satisfies TypedCaptureReport
        }),
      ).pipe(
        Effect.ensuring(
          Effect.promise(() => rm(scratch, { recursive: true, force: true })).pipe(Effect.ignore),
        ),
      )
    })

/** The desktop capture under its real time limits. */
export const capture: CaptureFunction = captureWith(DEFAULT_LIMITS)
