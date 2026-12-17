/**
 * The terminal capture's records and gates: what the driver (`driver.ts`) returns for one vision,
 * decoded strictly, the scripted interaction it plays, and the runtime, frames and visions gates
 * worked out from what it saw. Nothing here starts a process or a browser, so the gates are tested
 * on hand-made frames.
 */
import { Effect, Schema } from "effect"

import { CaptureFailed } from "../../errors.ts"
import type { Gate } from "../../schema.ts"
import { VISION_COUNT } from "../../schema.ts"
import { TUI_SIZES } from "./spec.ts"

const Int = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
const Colour = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{8}$/))

/**
 * A run of cells of one style: its text, how many cells it takes (a wide glyph takes two), the
 * foreground and background as `#rrggbbaa` (alpha 0 is the terminal's default colour) and OpenTUI's
 * attribute bits (bold 1, dim 2, italic 4, underline 8, blink 16, inverse 32, hidden 64,
 * strikethrough 128).
 */
export const Span = Schema.Struct({
  text: Schema.String,
  width: Int,
  fg: Colour,
  bg: Colour,
  attributes: Int,
})
/** A run of cells of one style. */
export type Span = typeof Span.Type

/**
 * One terminal frame as OpenTUI's test renderer drew it: its size in cells, the cursor, the plain
 * text and each row's spans. Every cell's colours and attributes are in the spans, so the results
 * site can replay the frame cell for cell.
 */
export const Frame = Schema.Struct({
  cols: Int,
  rows: Int,
  cursor: Schema.Tuple([Int, Int]),
  text: Schema.String,
  lines: Schema.Array(Schema.Struct({ spans: Schema.Array(Span) })),
})
/** One terminal frame. */
export type Frame = typeof Frame.Type

/** A vision rendered at one size: its settled frame (null when it threw) and the errors there. */
export const Still = Schema.Struct({
  width: Int,
  height: Int,
  frame: Schema.NullOr(Frame),
  errors: Schema.Array(Schema.String),
})
/** A vision rendered at one size. */
export type Still = typeof Still.Type

/** A frame of the interaction, kept when the screen changed: its time from the start and its step. */
export const InteractionFrame = Schema.Struct({ atMs: Int, step: Int, frame: Frame })
/** A frame of the interaction. */
export type InteractionFrame = typeof InteractionFrame.Type

/** The scripted interaction of a vision: its size, the frames it showed and the errors in it. */
export const Interaction = Schema.Struct({
  width: Int,
  height: Int,
  frames: Schema.Array(InteractionFrame),
  errors: Schema.Array(Schema.String),
})
/** The scripted interaction of a vision. */
export type Interaction = typeof Interaction.Type

/** What the driver wrote for one vision. */
export const DriverResult = Schema.Struct({
  vision: Int,
  loaded: Schema.Boolean,
  stills: Schema.Array(Still),
  interaction: Schema.NullOr(Interaction),
  errors: Schema.Array(Schema.String),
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

/** One step of the scripted interaction: the keys pressed, then how long the screen is watched. */
export interface InteractionStep {
  readonly label: string
  readonly keys: ReadonlyArray<string>
  readonly holdMs: number
  /** Whether the step's last frame is also kept as a picture. */
  readonly keyframe: boolean
}

/** The size, in cells, the interaction is played at. */
export const INTERACTION_SIZE = { width: 120, height: 40 } as const

/**
 * The scripted interaction every vision is played with, on the shared keys the prompt names
 * (`prompts/tide-tui-v1.md`): move through the unscheduled tasks, pick one up and drop it on the
 * timeline, start and pause the focus timer on it, and open the weekly review and leave it.
 */
export const INTERACTION_STEPS: ReadonlyArray<InteractionStep> = [
  { label: "open", keys: [], holdMs: 800, keyframe: true },
  {
    label: "move down the unscheduled tasks",
    keys: ["down", "down"],
    holdMs: 400,
    keyframe: false,
  },
  { label: "pick the task up", keys: ["enter"], holdMs: 300, keyframe: false },
  { label: "move it along the timeline", keys: ["right", "right"], holdMs: 400, keyframe: false },
  { label: "drop it on the timeline", keys: ["enter"], holdMs: 600, keyframe: true },
  { label: "start the focus timer", keys: ["space"], holdMs: 2000, keyframe: true },
  { label: "pause the timer", keys: ["space"], holdMs: 600, keyframe: true },
  { label: "open the weekly review", keys: ["w"], holdMs: 1000, keyframe: true },
  { label: "back to today", keys: ["w"], holdMs: 600, keyframe: false },
]

/** How long each size is let settle before its frame is kept, and how often frames are sampled. */
export const SETTLE_MS = 600
/** How often the driver samples the screen while it watches. */
export const SAMPLE_MS = 100

/** The sentence of the starter's placeholder screen (`starters/tui/src/placeholder.tsx`). */
export const PLACEHOLDER_TEXT = "This vision has not been designed yet."

const MIN_TEXT = 40
const FINDING_LIMIT = 20

// Control characters (escape included) never belong in a cell; a leaked SGR, a private mode or an OSC
// code means an escape sequence was printed as text; U+FFFD means a byte sequence did not decode.
// oxlint-disable-next-line no-control-regex -- Finding control characters in a cell is the point.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
const LEAKED = /\[(?:\d{1,3};){2,}\d{1,3}m|\[\?\d{1,5}[hl]|\]\d{1,4};/
const REPLACEMENT = "\uFFFD"

/**
 * What is wrong with a frame that was asked for at `width` x `height`: a size that is not the
 * terminal's, a row whose cells do not add up to its width, and garbage in a cell (a control
 * character, a printed escape sequence or a replacement character). Empty for a sound frame.
 */
export const frameProblems = (frame: Frame, width: number, height: number) => {
  const problems: Array<string> = []
  if (frame.cols !== width || frame.rows !== height || frame.lines.length !== height)
    problems.push(
      `is ${frame.cols}x${frame.rows} with ${frame.lines.length} rows, not ${width}x${height}`,
    )
  frame.lines.forEach((line, row) => {
    const cells = line.spans.reduce((sum, span) => sum + span.width, 0)
    if (cells !== width) problems.push(`row ${row + 1} spans ${cells} cells, not ${width}`)
    const text = line.spans.map((span) => span.text).join("")
    if (CONTROL.test(text)) problems.push(`row ${row + 1} holds a control character`)
    if (LEAKED.test(text)) problems.push(`row ${row + 1} holds a printed escape sequence`)
    if (text.includes(REPLACEMENT)) problems.push(`row ${row + 1} holds a replacement character`)
  })
  return problems
}

/** The non-blank characters of a frame. */
const textLength = (frame: Frame) => frame.text.replace(/\s/g, "").length

/** A key that is equal for two frames exactly when they draw the same cells in the same styles. */
const frameKey = (frame: Frame) => JSON.stringify(frame.lines)

/** What a vision's renderer process did, when it did not write a result. */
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

/**
 * The runtime, frames and visions gates from what the five renderer processes saw. Runtime fails on
 * any error a vision threw or logged at any size or in the interaction, and on a process that wrote
 * nothing. Frames fails on a frame of the wrong size or with garbage in a cell. Visions asks for
 * every vision to render at every size, be no placeholder, show some text, and the five to draw
 * differently at the largest size.
 */
export const tuiGates = (runs: ReadonlyArray<VisionRun>, durationMs: number) => {
  const runtime: Array<string> = []
  const frames: Array<string> = []
  const visions: Array<string> = []
  const largest = TUI_SIZES.at(-1) ?? INTERACTION_SIZE
  const byKey = new Map<string, number>()
  for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
    const run = runs.find((entry) => entry.vision === vision)
    const result = run?.result ?? "was not rendered"
    if (typeof result === "string") {
      runtime.push(`vision ${vision}: ${result}`)
      visions.push(`vision ${vision}: no frames`)
      continue
    }
    runtime.push(...result.errors.map((error) => `vision ${vision} ${error}`))
    if (!result.loaded) {
      visions.push(`vision ${vision}: did not load`)
      continue
    }
    for (const size of TUI_SIZES) {
      const label = `${size.width}x${size.height}`
      const still = result.stills.find(
        (entry) => entry.width === size.width && entry.height === size.height,
      )
      runtime.push(...(still?.errors ?? []).map((error) => `vision ${vision} ${error}`))
      if (still?.frame === null || still === undefined) {
        visions.push(`vision ${vision} at ${label}: did not render`)
        continue
      }
      const frame = still.frame
      frames.push(
        ...frameProblems(frame, size.width, size.height).map(
          (problem) => `vision ${vision} at ${label}: ${problem}`,
        ),
      )
      if (frame.text.includes(PLACEHOLDER_TEXT))
        visions.push(`vision ${vision} at ${label}: still the starter placeholder`)
      else if (textLength(frame) < MIN_TEXT)
        visions.push(`vision ${vision} at ${label}: only ${textLength(frame)} characters of text`)
      else if (size === largest) {
        const earlier = byKey.get(frameKey(frame))
        if (earlier !== undefined)
          visions.push(`visions ${earlier} and ${vision} render identically at ${label}`)
        else byKey.set(frameKey(frame), vision)
      }
    }
    const interaction = result.interaction
    if (interaction === null) runtime.push(`vision ${vision}: the interaction did not run`)
    else {
      runtime.push(...interaction.errors.map((error) => `vision ${vision} ${error}`))
      const seen = new Set<string>()
      for (const entry of interaction.frames)
        for (const problem of frameProblems(entry.frame, interaction.width, interaction.height)) {
          const finding = `vision ${vision} in the interaction: ${problem}`
          if (!seen.has(finding)) frames.push(finding)
          seen.add(finding)
        }
    }
  }
  const sizes = TUI_SIZES.map((size) => `${size.width}x${size.height}`).join(", ")
  return {
    runtime: make(
      runtime,
      "no crash, uncaught error or console error at any size or in the interaction",
      `${runtime.length} crash(es) or error(s)`,
      durationMs,
    ),
    frames: make(
      frames,
      "every frame is its terminal's size, with no garbage in a cell",
      `${frames.length} problem(s) with the frames`,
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
