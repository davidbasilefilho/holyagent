import { Effect, Schema } from "effect"

import { RecordInvalid } from "./errors.ts"

const Sha256 = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))
const GitSha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/))
const Timestamp = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/),
)
const Count = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const Text = Schema.String.check(Schema.isNonEmpty())

/** The effort levels the Claude Code harness takes. */
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const

/** The kinds of artifact a round asks for; phase 1 builds the web type only. */
export const TYPES = ["web"] as const

/** The two conditions of a round: HolyAgent at a named commit, and the skill-only baseline. */
export const CONDITIONS = ["holyagent", "baseline"] as const

/** One condition of a round. */
export type Condition = (typeof CONDITIONS)[number]

/** How many visions each run asks for, and the widths each is captured at. */
export const VISION_COUNT = 5

/** The widths, in pixels, each vision is captured at. */
export const WIDTHS = [375, 768, 1280] as const

/** HolyAgent as the cell names it: a version at a commit, or `none` for the baseline. */
export const HolyAgentRef = Schema.Union([
  Schema.Literal("none"),
  Schema.Struct({ version: Text, commit: GitSha }),
])

/**
 * The cell a run belongs to: everything that must be equal for two runs to be repeats of each
 * other. A viewer lists runs by cell and compares runs of the same type.
 */
export const Cell = Schema.Struct({
  holyagent: HolyAgentRef,
  harness: Schema.Struct({ name: Schema.Literal("claude-code"), version: Text }),
  model: Text,
  effort: Schema.Literals(EFFORTS),
  type: Schema.Literals(TYPES),
  promptVersion: Name,
  starterVersion: Name,
  repeat: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
})
/** The cell a run belongs to. */
export type Cell = typeof Cell.Type

/** What a run loaded, as the session reported at start: used to prove each condition's isolation. */
export const Loaded = Schema.Struct({
  skills: Schema.Array(Schema.String),
  plugins: Schema.Array(Schema.String),
  agents: Schema.Array(Schema.String),
})
/** What a run loaded. */
export type Loaded = typeof Loaded.Type

/** The token counts of a session. */
export const Tokens = Schema.Struct({
  input: Count,
  output: Count,
  cacheCreation: Count,
  cacheRead: Count,
})
/** The token counts of a session. */
export type Tokens = typeof Tokens.Type

/** How a run ended. */
export const EXIT_STATUSES = ["completed", "failed", "timed-out", "isolation-violation"] as const

/**
 * One try of a run: a rate-limited try is followed by a backoff and another try, and a try that hit
 * the plan limit by a wait for its reset (`backoffMs`) and another try.
 */
export const Attempt = Schema.Struct({
  startedAt: Timestamp,
  endedAt: Timestamp,
  outcome: Schema.Literals(["finished", "rate-limited", "plan-limit"]),
  backoffMs: Schema.optionalKey(Count),
})
/** One try of a run. */
export type Attempt = typeof Attempt.Type

/**
 * The record of one finished run. It is written once, when the session ends, and never rewritten:
 * the viewer, the comparison and any later analysis read it as it was.
 */
export const Manifest = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runId: Name,
  round: Name,
  condition: Schema.Literals(CONDITIONS),
  cell: Cell,
  hashes: Schema.Struct({
    prompt: Sha256,
    starter: Sha256,
    frontendDesign: Schema.optionalKey(Sha256),
  }),
  startedAt: Timestamp,
  endedAt: Timestamp,
  exit: Schema.Struct({
    status: Schema.Literals(EXIT_STATUSES),
    code: Schema.NullOr(Schema.Number.check(Schema.isInt())),
    detail: Schema.optionalKey(Schema.String),
  }),
  /** The time limit one session ran under; absent from runs recorded before it was written. */
  timeoutMs: Schema.optionalKey(
    Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
  ),
  turns: Count,
  tokens: Tokens,
  costUsd: Schema.NullOr(Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))),
  loaded: Schema.optionalKey(Loaded),
  attempts: Schema.Array(Attempt),
  /**
   * Set when the round did not run this session: the run is a stored run of another round whose
   * cell is the same, and this names it. Its times, tokens and cost are that session's.
   */
  reusedFrom: Schema.optionalKey(Schema.Struct({ round: Name, runId: Name })),
}).check(
  Schema.makeFilter((manifest) => {
    if ((manifest.condition === "baseline") !== (manifest.cell.holyagent === "none"))
      return "a baseline run names no HolyAgent and a HolyAgent run names its version and commit"
    if (manifest.condition === "baseline" && manifest.hashes.frontendDesign === undefined)
      return "a baseline run records the hash of the frontend-design skill it loaded"
    if (manifest.condition === "holyagent" && manifest.hashes.frontendDesign !== undefined)
      return "a HolyAgent run loads no frontend-design skill, so it records no hash for one"
    if (Date.parse(manifest.endedAt) < Date.parse(manifest.startedAt))
      return "a run cannot end before it starts"
    if (manifest.reusedFrom !== undefined) {
      if (manifest.condition !== "baseline")
        return "only a baseline run is reused from another round"
      if (manifest.reusedFrom.round === manifest.round)
        return "a run is reused from another round, not from its own"
    }
    return undefined
  }),
)
/** The record of one finished run. */
export type Manifest = typeof Manifest.Type

/** The gates every run is checked against, in the order they are shown. */
export const GATES = ["build", "typecheck", "lint", "console", "axe", "visions"] as const

/** One gate of the capture. */
export type GateName = (typeof GATES)[number]

/** What each gate asks, as the viewer words it. */
export const GATE_LABELS: Readonly<Record<GateName, string>> = {
  build: "Build",
  typecheck: "Type check",
  lint: "Lint",
  console: "No console errors",
  axe: "No serious axe violation",
  visions: "Five visions present, each renders",
}

/** The result of one automatic gate. A gate that could not run says why and counts as not passed. */
export const Gate = Schema.Struct({
  status: Schema.Literals(["pass", "fail", "skipped"]),
  summary: Schema.String,
  findings: Schema.Array(Schema.String),
  durationMs: Count,
})
/** The result of one automatic gate. */
export type Gate = typeof Gate.Type

/** A screenshot of one vision at one width, relative to the run's folder. */
export const Screenshot = Schema.Struct({
  vision: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: VISION_COUNT }),
  ),
  width: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
  file: Text,
})
/** A screenshot of one vision at one width. */
export type Screenshot = typeof Screenshot.Type

/** What capture stored for a run: the gates and the files. Written once, beside the manifest. */
export const CaptureReport = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runId: Name,
  startedAt: Timestamp,
  endedAt: Timestamp,
  gates: Schema.Struct({
    build: Gate,
    typecheck: Gate,
    lint: Gate,
    console: Gate,
    axe: Gate,
    visions: Gate,
  }),
  screenshots: Schema.Array(Screenshot),
  video: Schema.optionalKey(Text),
})
/** What capture stored for a run. */
export type CaptureReport = typeof CaptureReport.Type

const options = { onExcessProperty: "error" } as const

/**
 * Decodes a manifest from JSON text, refusing an unknown field first and then a contradiction of
 * the domain rules (see {@link Manifest}).
 */
export const decodeManifest = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(Manifest),
    options,
  )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

/** Decodes a capture report from JSON text, refusing an unknown field. */
export const decodeCapture = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(CaptureReport),
    options,
  )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

/** Encodes a manifest as the JSON text the store writes. */
export const encodeManifest = (manifest: Manifest) =>
  Schema.encodeUnknownEffect(Schema.fromJsonString(Manifest))(manifest, options).pipe(
    Effect.map((text) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`),
    Effect.mapError((error) => new RecordInvalid({ path: manifest.runId, detail: error.message })),
  )

/** Encodes a capture report as the JSON text the store writes. */
export const encodeCapture = (report: CaptureReport) =>
  Schema.encodeUnknownEffect(Schema.fromJsonString(CaptureReport))(report, options).pipe(
    Effect.map((text) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`),
    Effect.mapError((error) => new RecordInvalid({ path: report.runId, detail: error.message })),
  )
