/**
 * The desktop capture's records and gates: what the driver (`driver.ts`) returns for one vision,
 * decoded strictly, the scripted interaction it plays, and the runtime, frames and visions gates
 * worked out from what it saw. Nothing here starts a process, so the gates are tested on hand-made
 * observations.
 */
import { Effect, Schema } from "effect"

import { CaptureFailed } from "../../errors.ts"
import type { Gate } from "../../schema.ts"
import { VISION_COUNT } from "../../schema.ts"
import { DESKTOP_SIZES } from "./spec.ts"

const Int = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))

/** A vision's window at one size: what was asked, what the window measured and what it showed. */
export const Load = Schema.Struct({
  /** The content size the capture asked for. */
  width: Int,
  height: Int,
  /** The content size the window had when its picture was taken. */
  actualWidth: Int,
  actualHeight: Int,
  /** The picture, relative to the run's folder. */
  screenshot: Schema.String,
  /** The SHA-256 of the picture's bytes. */
  screenshotHash: Schema.String,
  /** Whether the page still shows the starter's placeholder (`data-starter-placeholder`). */
  placeholder: Schema.Boolean,
  /** The characters of the page's visible text. */
  textLength: Int,
  /** The pixels of the window's frame that differ visibly from its commonest colour. */
  ink: Int,
})
/** A vision's window at one size. */
export type Load = typeof Load.Type

/** One step of the scripted interaction as it ran, with its picture when it has one. */
export const StepResult = Schema.Struct({
  label: Schema.String,
  screenshot: Schema.optionalKey(Schema.String),
})
/** One step of the scripted interaction as it ran. */
export type StepResult = typeof StepResult.Type

/** What the driver wrote for one vision. */
export const DriverResult = Schema.Struct({
  vision: Int,
  /** Whether the app opened a window. */
  opened: Schema.Boolean,
  /** Every console error, uncaught exception, failed request, crash and main-process error. */
  errors: Schema.Array(Schema.String),
  loads: Schema.Array(Load),
  steps: Schema.Array(StepResult),
  /** The recording of the whole session, relative to the run's folder, when there is one. */
  video: Schema.optionalKey(Schema.String),
})
/** What the driver wrote for one vision. */
export type DriverResult = typeof DriverResult.Type

/** Decodes the driver's result file, refusing an unknown field. */
export const decodeDriverResult = (path: string, text: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(DriverResult), {
    onExcessProperty: "error",
  })(text).pipe(
    Effect.mapError(
      (error) => new CaptureFailed({ detail: `${path} does not decode: ${error.message}` }),
    ),
  )

/** What a request to the driver names; the capture writes it and the driver reads it. */
export const DriverRequest = Schema.Struct({
  vision: Int,
  /** The Electron executable. */
  executable: Schema.String,
  /** The app folder, the one whose `package.json` names the main script. */
  app: Schema.String,
  /** Switches for Electron before the app: the user data folder, the Linux flags. */
  flags: Schema.Array(Schema.String),
  /** The run's folder and, inside it, where the pictures go. */
  runDirectory: Schema.String,
  picturesDirectory: Schema.String,
  /** The hook preloaded into the main process, and the file it writes the main process's errors to. */
  mainHook: Schema.String,
  mainLog: Schema.String,
  /** The file the driver writes the app's process id to while the app runs. */
  pidFile: Schema.String,
  /** A scratch folder the video is recorded to. */
  scratch: Schema.String,
  sizes: Schema.Array(Schema.Struct({ width: Int, height: Int })),
  interactionSize: Schema.Struct({ width: Int, height: Int }),
  settleMs: Int,
  /** How long the driver may take in all before it stops itself. */
  budgetMs: Int,
  /** The variables that point the app at the virtual display. */
  display: Schema.Record(Schema.String, Schema.String),
})
/** What a request to the driver names. */
export type DriverRequest = typeof DriverRequest.Type

/** One step of the scripted interaction. */
export type InteractionStep = {
  readonly label: string
  /** Whether the step's end is also kept as a picture. */
  readonly keyframe: boolean
  /** How long the window is watched after the step. */
} & (
  | { readonly kind: "keys"; readonly keys: ReadonlyArray<string>; readonly holdMs: number }
  | { readonly kind: "drag"; readonly holdMs: number }
  | { readonly kind: "hover"; readonly holdMs: number }
  | {
      readonly kind: "resize"
      readonly width: number
      readonly height: number
      readonly holdMs: number
    }
  | { readonly kind: "wait"; readonly holdMs: number }
)

/** The size, in pixels of content, the interaction is played at. */
export const INTERACTION_SIZE = { width: 1280, height: 800 } as const

/** The narrower size the interaction resizes the window to, and back. */
export const NARROW_SIZE = { width: 800, height: 600 } as const

/**
 * The scripted interaction every vision is played with, on the shared keys and markers the prompt
 * names (`prompts/tide-desktop-v1.md`): move through the unscheduled tasks, pick one up and drop it
 * on the timeline, start and pause the focus timer, open the weekly review and the list of
 * shortcuts, drag a task with the pointer, hover a control and resize the window. A step with
 * nothing to act on (no marked task to drag) does nothing, and the vision's own gates say whether
 * it works.
 */
export const INTERACTION_STEPS: ReadonlyArray<InteractionStep> = [
  { label: "open", kind: "wait", holdMs: 800, keyframe: true },
  {
    label: "move down the unscheduled tasks",
    kind: "keys",
    keys: ["ArrowDown", "ArrowDown"],
    holdMs: 400,
    keyframe: false,
  },
  { label: "pick the task up", kind: "keys", keys: ["Enter"], holdMs: 300, keyframe: false },
  {
    label: "move it along the timeline",
    kind: "keys",
    keys: ["ArrowRight", "ArrowRight"],
    holdMs: 400,
    keyframe: true,
  },
  { label: "drop it on the timeline", kind: "keys", keys: ["Enter"], holdMs: 600, keyframe: true },
  { label: "start the focus timer", kind: "keys", keys: ["Space"], holdMs: 2000, keyframe: true },
  { label: "pause the timer", kind: "keys", keys: ["Space"], holdMs: 600, keyframe: false },
  { label: "open the weekly review", kind: "keys", keys: ["w"], holdMs: 1000, keyframe: true },
  { label: "back to today", kind: "keys", keys: ["w"], holdMs: 600, keyframe: false },
  { label: "show the shortcuts", kind: "keys", keys: ["?"], holdMs: 800, keyframe: true },
  { label: "close the shortcuts", kind: "keys", keys: ["Escape"], holdMs: 500, keyframe: false },
  { label: "drag a task onto the timeline", kind: "drag", holdMs: 800, keyframe: true },
  { label: "hover a control", kind: "hover", holdMs: 500, keyframe: true },
  { label: "narrow the window", kind: "resize", ...NARROW_SIZE, holdMs: 900, keyframe: true },
  { label: "widen the window", kind: "resize", ...INTERACTION_SIZE, holdMs: 900, keyframe: false },
]

/** How long each size is let settle before its picture is taken. */
export const SETTLE_MS = 700

/** The marker the starter's placeholder carries. */
export const PLACEHOLDER_SELECTOR = "[data-starter-placeholder]"

/** The marker on each task of the unscheduled list and on the timeline, for the drag step. */
export const TASK_SELECTOR = '[data-tide="task"]'
/** The marker on the timeline's drop area. */
export const TIMELINE_SELECTOR = '[data-tide="timeline"]'

/** How far a channel may differ from the background and still count as the background. */
export const INK_TOLERANCE = 16

/** How many pixels must differ from the background for a window to count as drawn. */
export const MIN_INK = 100

const MIN_TEXT = 40
const FINDING_LIMIT = 20

/** What a vision's driver process did, when it did not write a result. */
export interface VisionRun {
  readonly vision: number
  /** The decoded result, or why there is none (the process crashed or timed out). */
  readonly result: DriverResult | string
}

const make = (findings: ReadonlyArray<string>, ok: string, bad: string, durationMs: number) =>
  ({
    status: findings.length === 0 ? "pass" : "fail",
    summary: findings.length === 0 ? ok : bad,
    findings: findings.slice(0, FINDING_LIMIT),
    durationMs,
  }) satisfies Gate

const sizeName = (width: number, height: number) => `${width}x${height}`

/**
 * The runtime, frames and visions gates from what the five driver processes saw. Runtime fails on
 * any error a vision logged or threw and on a process that wrote nothing. Frames fails on a window
 * that is not the size asked for or paints nothing but its background. Visions asks for every
 * vision to open at every size, be no placeholder, show some text, and the five to render
 * differently at the largest size.
 */
export const desktopGates = (runs: ReadonlyArray<VisionRun>, durationMs: number) => {
  const runtime: Array<string> = []
  const frames: Array<string> = []
  const visions: Array<string> = []
  const largest = DESKTOP_SIZES.at(-1) ?? INTERACTION_SIZE
  const byHash = new Map<string, number>()
  for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
    const run = runs.find((entry) => entry.vision === vision)
    const result = run?.result ?? "was not run"
    if (typeof result === "string") {
      runtime.push(`vision ${vision}: ${result}`)
      visions.push(`vision ${vision}: no window`)
      continue
    }
    runtime.push(...result.errors.map((error) => `vision ${vision}: ${error}`))
    if (!result.opened) {
      visions.push(`vision ${vision}: opened no window`)
      continue
    }
    for (const size of DESKTOP_SIZES) {
      const label = sizeName(size.width, size.height)
      const load = result.loads.find(
        (entry) => entry.width === size.width && entry.height === size.height,
      )
      if (load === undefined) {
        visions.push(`vision ${vision} at ${label}: did not render`)
        continue
      }
      if (load.actualWidth !== size.width || load.actualHeight !== size.height)
        frames.push(
          `vision ${vision} at ${label}: the window is ${sizeName(load.actualWidth, load.actualHeight)}`,
        )
      if (load.ink < MIN_INK)
        frames.push(
          `vision ${vision} at ${label}: the window is blank (${load.ink} pixel(s) differ from its background)`,
        )
      if (load.placeholder)
        visions.push(`vision ${vision} at ${label}: still the starter placeholder`)
      else if (load.textLength < MIN_TEXT)
        visions.push(`vision ${vision} at ${label}: only ${load.textLength} characters of text`)
      else if (size === largest) {
        const earlier = byHash.get(load.screenshotHash)
        if (earlier !== undefined)
          visions.push(`visions ${earlier} and ${vision} render identically at ${label}`)
        else byHash.set(load.screenshotHash, vision)
      }
    }
  }
  const sizes = DESKTOP_SIZES.map((size) => sizeName(size.width, size.height)).join(", ")
  return {
    runtime: make(
      [...new Set(runtime)],
      "every vision stays up with no console, main-process or crash error at any size or in the interaction",
      `${new Set(runtime).size} crash(es) or error(s)`,
      durationMs,
    ),
    frames: make(
      frames,
      "every window is the size asked for and shows something",
      `${frames.length} problem(s) with the windows`,
      durationMs,
    ),
    visions: make(
      visions,
      `${VISION_COUNT} visions present, each rendering at ${sizes}, and distinct`,
      `${visions.length} problem(s) with the visions`,
      durationMs,
    ),
  }
}
