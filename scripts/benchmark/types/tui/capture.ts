import { readFile, rename } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"
import type { Browser } from "playwright"

import {
  commandGate,
  iso,
  launchBrowser,
  LOG_DIRECTORY,
  runLimited,
  seconds,
  skipped,
} from "../../capture.ts"
import { BenchmarkFile, CaptureFailed } from "../../errors.ts"
import {
  type CaptureFile,
  type Screenshot,
  type TypedCaptureReport,
  VISION_COUNT,
} from "../../schema.ts"
import { CAPTURES_DIR, ensureDirectory, removePath, writeText } from "../../store.ts"
import type { CaptureFunction } from "../contract.ts"
import {
  decodeDriverResult,
  type Frame,
  INTERACTION_SIZE,
  INTERACTION_STEPS,
  SAMPLE_MS,
  SETTLE_MS,
  tuiGates,
  type VisionRun,
} from "./frames.ts"
import {
  charactersOf,
  drawFrame,
  geistMonoFaces,
  loadGeistMono,
  replayPage,
  STILL_FONT,
  TERMINAL_THEME,
  VIDEO_FONT,
} from "./replay.ts"
import { TUI_SIZES } from "./spec.ts"

/** The driver the capture copies into the workspace for each vision (`driver.ts`). */
const DRIVER = join(import.meta.dir, "driver.ts")

/** The folder, inside the workspace, the driver is copied to while capture runs; removed after. */
export const DRIVER_FOLDER = ".benchmark-capture"

/** The module of vision `n` in the workspace: its default export is the vision's component. */
export const visionEntry = (vision: number) => `src/vision/${vision}/index.tsx`

/** How long one vision's renderer process may run before it counts as a crash. */
export const RENDER_TIMEOUT_MS = 90_000

const cellSize = (width: number, height: number) => ({ width, height, unit: "cell" as const })
const sizeName = (width: number, height: number) => `${width}x${height}`

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

/** The limits a capture works under; tests lower them. */
export interface RenderLimits {
  /** How long one vision's renderer process may run before it counts as a crash. */
  readonly renderTimeoutMs: number
  /** The visions to render, every one by default. */
  readonly visions?: ReadonlyArray<number>
}

/**
 * Why a renderer process that did not end cleanly did not: the time limit killed it, a signal ended
 * it (a crash), or it exited with a code. Undefined for a clean exit.
 */
const abnormalEnd = (ended: Awaited<ReturnType<typeof runLimited>>, limits: RenderLimits) =>
  ended.timedOut
    ? `the renderer was stopped after ${seconds(limits.renderTimeoutMs)}`
    : ended.signal !== null
      ? `the renderer crashed with signal ${ended.signal}`
      : ended.code === 0
        ? undefined
        : `the renderer exited with code ${ended.code}`

/**
 * Runs the driver for one vision in the workspace, keeping its output in the run's logs, and gives
 * its decoded result, or why there is none (it crashed, timed out or wrote nothing that decodes).
 * The driver writes its result as it goes, so a renderer that hangs or crashes late still gives
 * what it saw before: the result then carries why the process ended among its errors, which fails
 * the runtime gate. The process runs under {@link runLimited}, which kills it and anything it
 * started when it ends or runs out of time, as neither the Bun Shell nor a plain spawn does.
 */
const renderVision = (
  workspace: string,
  folder: string,
  logs: string,
  vision: number,
  limits: RenderLimits,
) =>
  Effect.gen(function* () {
    const requestFile = join(folder, `request-${vision}.json`)
    const resultFile = join(folder, `result-${vision}.json`)
    yield* writeText(
      requestFile,
      JSON.stringify({
        vision,
        entry: visionEntry(vision),
        sizes: TUI_SIZES.map((size) => ({ width: size.width, height: size.height })),
        settleMs: SETTLE_MS,
        sampleMs: SAMPLE_MS,
        interaction: {
          ...INTERACTION_SIZE,
          steps: INTERACTION_STEPS.map(({ label, keys, holdMs }) => ({ label, keys, holdMs })),
        },
      }),
    )
    const ended = yield* Effect.tryPromise({
      try: () =>
        runLimited(
          [process.execPath, join(folder, "driver.ts"), requestFile, resultFile],
          workspace,
          limits.renderTimeoutMs,
        ),
      catch: (cause) =>
        new CaptureFailed({ detail: `cannot start the terminal renderer: ${String(cause)}` }),
    })
    yield* writeText(join(logs, `render-vision-${vision}.log`), ended.output)
    const text = yield* io(resultFile, () => readFile(resultFile, "utf8")).pipe(
      Effect.orElseSucceed(() => undefined),
    )
    const tail = ended.output.trim().split("\n").slice(-3).join(" / ")
    const abnormal = abnormalEnd(ended, limits)
    if (text === undefined)
      return {
        vision,
        result: `${abnormal ?? "the renderer exited with code 0"} before it wrote its frames${tail === "" ? "" : `: ${tail}`}`,
      } satisfies VisionRun
    return yield* decodeDriverResult(resultFile, text).pipe(
      Effect.map(
        (result) =>
          ({
            vision,
            result:
              abnormal === undefined
                ? result
                : {
                    ...result,
                    errors: [...result.errors, `${abnormal}${tail === "" ? "" : `: ${tail}`}`],
                  },
          }) satisfies VisionRun,
      ),
      Effect.catchTag("CaptureFailed", (error) =>
        Effect.succeed({ vision, result: error.detail } satisfies VisionRun),
      ),
    )
  })

/**
 * Renders the five visions, each in a process of its own, with the driver copied into the workspace
 * for as long as it runs and removed after, so the workspace holds only what the agent made.
 */
export const renderVisions = (
  workspace: string,
  logs: string,
  limits: RenderLimits = { renderTimeoutMs: RENDER_TIMEOUT_MS },
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const folder = join(workspace, DRIVER_FOLDER)
      yield* Effect.acquireRelease(
        removePath(folder).pipe(
          Effect.andThen(ensureDirectory(folder)),
          Effect.andThen(io(DRIVER, () => Bun.write(join(folder, "driver.ts"), Bun.file(DRIVER)))),
        ),
        () => removePath(folder).pipe(Effect.ignore),
      )
      const runs: Array<VisionRun> = []
      const visions =
        limits.visions ?? Array.from({ length: VISION_COUNT }, (_, index) => index + 1)
      for (const vision of visions)
        runs.push(yield* renderVision(workspace, folder, logs, vision, limits))
      return runs
    }),
  )

/** A picture to take of a frame, and where. */
interface Picture {
  readonly frame: Frame
  readonly file: string
}

/** A vision's interaction, as the video plays it. */
interface Clip {
  readonly vision: number
  readonly frames: ReadonlyArray<{
    readonly atMs: number
    readonly step: number
    readonly frame: Frame
  }>
}

const fontsReady = () => document.fonts.ready.then(() => undefined)

/** Draws each frame in the replay page and keeps a PNG of the terminal. */
const takePictures = async (
  browser: Browser,
  faces: string,
  runDirectory: string,
  pictures: ReadonlyArray<Picture>,
) => {
  const context = await browser.newContext({ viewport: { width: 1800, height: 1200 } })
  const page = await context.newPage()
  await page.setContent(replayPage(faces))
  for (const picture of pictures) {
    await page.evaluate(drawFrame, {
      frame: picture.frame,
      caption: "",
      ...STILL_FONT,
      theme: TERMINAL_THEME,
    })
    await page.evaluate(fontsReady)
    await page.locator("#term").screenshot({ path: join(runDirectory, picture.file) })
  }
  await context.close()
}

/**
 * Records the replay of every vision's interaction at the speed it ran, with a caption naming the
 * vision and the step, and gives the video's path in the run, or undefined when nothing played.
 */
const recordVideo = async (
  browser: Browser,
  faces: string,
  captures: string,
  clips: ReadonlyArray<Clip>,
) => {
  if (clips.every((clip) => clip.frames.length === 0)) return undefined
  const size = { width: 1280, height: 800 }
  const context = await browser.newContext({
    viewport: size,
    recordVideo: { dir: join(captures, "video"), size },
  })
  const page = await context.newPage()
  await page.setContent(replayPage(faces))
  // The video starts drawing at once, so the faces its frames use are loaded before the first one.
  await page.evaluate(
    loadGeistMono,
    charactersOf(clips.flatMap((clip) => clip.frames.map((entry) => entry.frame))),
  )
  for (const clip of clips) {
    const started = performance.now()
    for (const entry of clip.frames) {
      await Bun.sleep(Math.max(0, entry.atMs - (performance.now() - started)))
      await page.evaluate(drawFrame, {
        frame: entry.frame,
        caption: `Vision ${clip.vision} · ${INTERACTION_STEPS[entry.step]?.label ?? ""}`,
        ...VIDEO_FONT,
        theme: TERMINAL_THEME,
      })
    }
    await Bun.sleep(700)
  }
  const video = page.video()
  await page.close()
  const source = video === null ? undefined : await video.path()
  await context.close()
  if (source === undefined) return undefined
  await rename(source, join(captures, "interaction.webm"))
  return `${CAPTURES_DIR}/interaction.webm`
}

/**
 * Captures a finished terminal run: the build, type-check and lint gates on the agent's folder;
 * then each vision rendered headless by OpenTUI's own test renderer at 80x24, 120x40 and 160x50 and
 * played through the scripted interaction at 120x40 (`frames.ts`), each frame stored as text with
 * every span's colours and attributes; a PNG of each size and of the interaction's key steps drawn
 * from that JSON in Chromium with Geist Mono; and a video of the interaction's replay. The runtime,
 * frames and visions gates come from what the renderer saw. A failed build leaves them skipped, as
 * the web capture does, since there is no app to judge.
 */
export const capture: CaptureFunction = (input) =>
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
      type: "tui",
      startedAt,
    } as const
    if (build.status !== "pass") {
      const notRun = skipped("the build failed, so the visions were not rendered")
      return {
        ...base,
        endedAt: iso(now),
        gates: { build, typecheck, lint, runtime: notRun, frames: notRun, visions: notRun },
        screenshots: [],
        files: [],
      } satisfies TypedCaptureReport
    }
    const started = performance.now()
    const runs = yield* renderVisions(input.workspace, logs)
    const gates = tuiGates(runs, Math.round(performance.now() - started))
    const screenshots: Array<Screenshot> = []
    const files: Array<CaptureFile> = []
    const pictures: Array<Picture> = []
    const clips: Array<Clip> = []
    yield* ensureDirectory(join(captures, "frames"))
    yield* ensureDirectory(join(captures, "interaction"))
    for (const { vision, result } of runs) {
      if (typeof result === "string") continue
      for (const still of result.stills) {
        if (still.frame === null) continue
        const name = `vision-${vision}-${sizeName(still.width, still.height)}`
        const size = cellSize(still.width, still.height)
        const json = `${CAPTURES_DIR}/frames/${name}.json`
        yield* writeText(join(input.runDirectory, json), JSON.stringify(still.frame))
        files.push({ kind: "frame", vision, size, file: json })
        const png = `${CAPTURES_DIR}/${name}.png`
        pictures.push({ frame: still.frame, file: png })
        screenshots.push({ vision, ...size, file: png })
      }
      const interaction = result.interaction
      if (interaction === null) continue
      const size = cellSize(interaction.width, interaction.height)
      const json = `${CAPTURES_DIR}/interaction/vision-${vision}.json`
      yield* writeText(
        join(input.runDirectory, json),
        JSON.stringify({
          width: interaction.width,
          height: interaction.height,
          steps: INTERACTION_STEPS.map(({ label, keys }) => ({ label, keys })),
          frames: interaction.frames,
        }),
      )
      files.push({ kind: "interaction", vision, size, file: json })
      INTERACTION_STEPS.forEach((step, index) => {
        const last = interaction.frames.findLast((entry) => entry.step === index)
        if (!step.keyframe || last === undefined) return
        const png = `${CAPTURES_DIR}/interaction/vision-${vision}-step-${index + 1}.png`
        pictures.push({ frame: last.frame, file: png })
        files.push({ kind: "interaction-step", vision, size, label: step.label, file: png })
      })
      clips.push({ vision, frames: interaction.frames })
    }
    const video = yield* Effect.scoped(
      Effect.gen(function* () {
        const browser = yield* launchBrowser()
        const faces = yield* geistMonoFaces
        yield* Effect.tryPromise({
          try: () => takePictures(browser, faces, input.runDirectory, pictures),
          catch: (cause) =>
            new CaptureFailed({ detail: `terminal pictures failed: ${String(cause)}` }),
        })
        return yield* Effect.tryPromise({
          try: () => recordVideo(browser, faces, captures, clips),
          catch: (cause) =>
            new CaptureFailed({ detail: `terminal replay video failed: ${String(cause)}` }),
        })
      }),
    ).pipe(Effect.ensuring(removePath(join(captures, "video")).pipe(Effect.ignore)))
    return {
      ...base,
      endedAt: iso(now),
      gates: { build, typecheck, lint, ...gates },
      screenshots,
      files,
      ...(video === undefined ? {} : { video }),
    } satisfies TypedCaptureReport
  })
