import { Effect, Schema } from "effect"

import { RecordInvalid } from "./errors.ts"
import { TYPED_TYPES, TYPES, typeSpec } from "./types/registry.ts"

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

/**
 * The kinds of artifact a round asks for, one per round: the registered types
 * (`types/registry.ts`).
 */
export { TYPES }

/**
 * The conditions of a round: HolyAgent at a named commit, the skill-only baseline, and
 * `holyagent-sonnet`, the HolyAgent condition whose subagents (the visual builders among them) all
 * run on Sonnet, the light tier's model, instead of the model of the tier the root picks per launch
 * (Opus for a default or heavy builder). It loads the same plugin and settings as `holyagent`, so
 * the two compare the model alone.
 */
export const CONDITIONS = ["holyagent", "baseline", "holyagent-sonnet"] as const

/** One condition of a round. */
export type Condition = (typeof CONDITIONS)[number]

/** Whether a condition loads HolyAgent: every condition but the skill-only baseline does. */
export const loadsHolyAgent = (condition: Condition): boolean => condition !== "baseline"

/** How many visions each run asks for, and the widths each is captured at. */
export const VISION_COUNT = 5

/** The widths, in pixels, each vision of a web run is captured at. */
export const WIDTHS = [375, 768, 1280] as const

/**
 * The desktop viewport whose unscrolled first view the web judge opens (from `judge-web-v4`), where
 * an empty band or a sparse page shows; from `judge-web-v5` it is the second check after 1280 px.
 * It is not captured, but a judge's note may name it.
 */
export const FIRST_VIEW_WIDTH = 1440

/** The mobile viewport of a web run, its narrowest width: the one axe checks touch targets at. */
export const MOBILE_WIDTH = WIDTHS[0]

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
  /**
   * The vision brief set (`briefs/<version>.json`) the prompt carried; absent from runs recorded
   * before the briefs, whose prompts had none.
   */
  briefsVersion: Schema.optionalKey(Name),
  starterVersion: Name,
  repeat: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
})
/** The cell a run belongs to. */
export type Cell = typeof Cell.Type

/**
 * The render environment of a run: the browser the benchmark found for capture and the judge's kit,
 * probed after the session. `executable` shows the home folder as `~` and is null when no
 * executable could be named (a Chrome of the system found through Playwright's `chrome` channel, or
 * none); `source` says how it was found. `headless` is whether a headless launch succeeded, and a
 * failed one gives its first line in `detail`.
 */
export const RenderEnvironment = Schema.Struct({
  source: Schema.Literals(["BENCHMARK_BROWSER", "playwright", "system-chrome", "none"]),
  executable: Schema.NullOr(Text),
  version: Schema.NullOr(Text),
  headless: Schema.Literals(["launched", "failed"]),
  detail: Schema.optionalKey(Text),
})
/** The render environment of a run. */
export type RenderEnvironment = typeof RenderEnvironment.Type

/**
 * What a run could reach, as the session reported at start. Two runs that could not reach the same
 * things are not a fair comparison, so the comparison names each difference.
 */
export const Access = Schema.Struct({
  tools: Schema.Array(Schema.String),
  mcpServers: Schema.Array(Schema.String),
  permissionMode: Schema.optionalKey(Schema.String),
  sandbox: Schema.optionalKey(Schema.Boolean),
})
/** What a run could reach. */
export type Access = typeof Access.Type

/** What a run loaded, as the session reported at start: used to prove each condition's isolation. */
export const Loaded = Schema.Struct({
  skills: Schema.Array(Schema.String),
  plugins: Schema.Array(Schema.String),
  agents: Schema.Array(Schema.String),
  /** Plugins that ship inside the harness itself, absent when it reported none. */
  builtin: Schema.optionalKey(Schema.Array(Schema.String)),
  /** What the run could reach, absent from the runs recorded before it was read. */
  access: Schema.optionalKey(Access),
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
    /** The hash of the prompt text the session read, the brief set carried in it included. */
    prompt: Sha256,
    starter: Sha256,
    frontendDesign: Schema.optionalKey(Sha256),
    /** The hash of the brief set file; present exactly when the cell names a brief set. */
    briefs: Schema.optionalKey(Sha256),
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
  /** The browser capture found and whether it launched; absent from runs recorded before it was. */
  render: Schema.optionalKey(RenderEnvironment),
  attempts: Schema.Array(Attempt),
  /**
   * Set when the round did not run this session: the run is a stored run of another round whose
   * cell is the same, and this names it. Its times, tokens and cost are that session's.
   */
  reusedFrom: Schema.optionalKey(Schema.Struct({ round: Name, runId: Name })),
}).check(
  Schema.makeFilter((manifest) => {
    if (loadsHolyAgent(manifest.condition) === (manifest.cell.holyagent === "none"))
      return "a baseline run names no HolyAgent and a HolyAgent run names its version and commit"
    if ((manifest.cell.briefsVersion === undefined) !== (manifest.hashes.briefs === undefined))
      return "a run that names its brief set records the set's hash, and one that records a hash names the set"
    if (manifest.condition === "baseline" && manifest.hashes.frontendDesign === undefined)
      return "a baseline run records the hash of the frontend-design skill it loaded"
    if (loadsHolyAgent(manifest.condition) && manifest.hashes.frontendDesign !== undefined)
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

/**
 * The gates a web run is checked against, in the order they are shown; the other types' gates are
 * in their specs (`types/<id>/spec.ts`).
 */
export const GATES = ["build", "typecheck", "lint", "console", "axe", "visions"] as const

/** One gate of the capture. */
export type GateName = (typeof GATES)[number]

/** What each web gate asks, as the viewer words it. */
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

const PositiveInt = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))

/**
 * A picture of one vision at one size, relative to the run's folder. A web run's is at a width in
 * pixels and the page's full height, with no `height` or `unit`; another type's names its height
 * and its unit (`cell` for a terminal: `80` by `24` cells).
 */
export const Screenshot = Schema.Struct({
  vision: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: VISION_COUNT }),
  ),
  width: PositiveInt,
  height: Schema.optionalKey(PositiveInt),
  unit: Schema.optionalKey(Schema.Literals(["px", "cell"])),
  file: Text,
})
/** A picture of one vision at one size. */
export type Screenshot = typeof Screenshot.Type

/** How serious axe rates a violation. */
export const AXE_IMPACTS = ["minor", "moderate", "serious", "critical"] as const

/** The axe rule that checks touch targets (WCAG 2.5.8); axe keeps it off unless it is asked for. */
export const TARGET_SIZE_RULE = "target-size"

/**
 * One rule axe found broken on a page: its id, how serious axe rates it (absent when axe gives no
 * rating), what the rule asks, how many elements break it and the selectors of the first few.
 */
export const AccessibilityViolation = Schema.Struct({
  rule: Text,
  impact: Schema.optionalKey(Schema.Literals(AXE_IMPACTS)),
  help: Text,
  elements: Count,
  targets: Schema.Array(Text),
})
/** One rule axe found broken on a page. */
export type AccessibilityViolation = typeof AccessibilityViolation.Type

/**
 * One axe pass over a vision at one width: the page as it loaded, or after the video's interaction
 * pressed its controls. `targetSize` says whether the touch-target rule ran (the mobile width
 * only); a scan with no violation is kept too, so a clean page reads as scanned.
 */
export const AccessibilityScan = Schema.Struct({
  vision: Screenshot.fields.vision,
  width: PositiveInt,
  state: Schema.Literals(["loaded", "interacted"]),
  targetSize: Schema.Boolean,
  violations: Schema.Array(AccessibilityViolation),
})
/** One axe pass over a vision at one width. */
export type AccessibilityScan = typeof AccessibilityScan.Type

/**
 * What capture stored for a web run: the six web gates and the files. Written once, beside the
 * manifest. A web report carries no `type` (rounds 1 to 3 were written before there were other
 * types) or `type: "web"`. `accessibility` holds every axe scan the browser ran; a report written
 * before the scans were stored has none, and a run whose build failed ran none.
 */
export const WebCaptureReport = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runId: Name,
  type: Schema.optionalKey(Schema.Literal("web")),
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
  accessibility: Schema.optionalKey(Schema.Array(AccessibilityScan)),
})
/** What capture stored for a web run. */
export type WebCaptureReport = typeof WebCaptureReport.Type

/** A size a vision was captured at: a viewport in pixels, or a terminal in cells. */
export const CaptureSize = Schema.Struct({
  width: PositiveInt,
  height: Schema.optionalKey(PositiveInt),
  unit: Schema.Literals(["px", "cell"]),
})
/** A size a vision was captured at. */
export type CaptureSize = typeof CaptureSize.Type

/** How a size reads: `375px`, `1280x800px` or `80x24` (cells). */
export const sizeLabel = (size: {
  readonly width: number
  readonly height?: number
  readonly unit?: "px" | "cell"
}) =>
  size.unit === "cell"
    ? `${size.width}x${size.height ?? 0}`
    : size.height === undefined
      ? `${size.width}px`
      : `${size.width}x${size.height}px`

const CaptureVision = Schema.Number.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: VISION_COUNT }),
)

/**
 * Another file a type's capture stored, relative to the run's folder, named by a kind of the type's
 * own (the terminal type's `frame` JSON of a vision at a size, its `interaction` recording and the
 * `interaction-step` pictures of it, say).
 */
export const CaptureFile = Schema.Struct({
  kind: Name,
  vision: Schema.optionalKey(CaptureVision),
  size: Schema.optionalKey(CaptureSize),
  label: Schema.optionalKey(Text),
  file: Text,
})
/** Another file a type's capture stored. */
export type CaptureFile = typeof CaptureFile.Type

/**
 * What capture stored for a run of any type but web: the gates its spec lists (exactly those, by
 * id), the pictures of each vision at each size, the other files and an optional video. Written
 * once, beside the manifest.
 */
export const TypedCaptureReport = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runId: Name,
  type: Schema.Literals(TYPED_TYPES),
  startedAt: Timestamp,
  endedAt: Timestamp,
  gates: Schema.Record(Name, Gate),
  screenshots: Schema.Array(Screenshot),
  files: Schema.Array(CaptureFile),
  video: Schema.optionalKey(Text),
}).check(
  Schema.makeFilter((report) => {
    const wanted = typeSpec(report.type)
      .gates.map((gate) => gate.id)
      .toSorted()
    return Object.keys(report.gates).toSorted().join() === wanted.join()
      ? undefined
      : `a ${report.type} capture reports exactly the gates ${wanted.join(", ")}`
  }),
)
/** What capture stored for a run of any type but web. */
export type TypedCaptureReport = typeof TypedCaptureReport.Type

/** What capture stored for a run: a web report or a typed one. Written once, beside the manifest. */
export const CaptureReport = Schema.Union([WebCaptureReport, TypedCaptureReport])
/** What capture stored for a run. */
export type CaptureReport = typeof CaptureReport.Type

/** The type a capture report is of: `web` when it names none. */
export const captureType = (report: CaptureReport) => report.type ?? "web"

/** A report's gates by id, whatever its type. */
export const gateResults = (report: CaptureReport): Readonly<Record<string, Gate>> => report.gates

/** A report's pictures, each with the vision, the size as it reads (`375px`, `80x24`) and the file. */
export const screenshotsOf = (
  report: CaptureReport,
): ReadonlyArray<{ readonly vision: number; readonly label: string; readonly file: string }> =>
  report.screenshots.map((shot) => ({
    vision: shot.vision,
    label: sizeLabel(shot),
    file: shot.file,
  }))

/**
 * The axe scans a report stored: only a web report has them, and undefined says the run ran none
 * (its build failed) or was captured before they were stored.
 */
export const accessibilityScans = (report: CaptureReport) =>
  "accessibility" in report ? report.accessibility : undefined

/** Whether axe rates a violation serious or critical, the two ratings the axe gate fails on. */
export const isSerious = (violation: AccessibilityViolation) =>
  violation.impact === "serious" || violation.impact === "critical"

/**
 * What a run's scans found, in rule violations (one rule broken on one page counts once, however
 * many elements break it): all of them, the serious or critical ones and the touch-target ones.
 */
export const accessibilityCounts = (scans: ReadonlyArray<AccessibilityScan>) => {
  const violations = scans.flatMap((scan) => scan.violations)
  return {
    findings: violations.length,
    serious: violations.filter(isSerious).length,
    targetSize: violations.filter((violation) => violation.rule === TARGET_SIZE_RULE).length,
  }
}

const Amount = Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))
const Names = <S extends Schema.Top>(value: S) => Schema.Record(Schema.String, value)

/**
 * The HolyAgent build a HolyAgent run loaded: what the cell names (version and commit) and what
 * else identifies the plugin, so a score is tied to the exact build that produced it.
 */
export const BuildIdentity = Schema.Struct({
  version: Text,
  commit: GitSha,
  /** The git ref the round was asked to run (a branch, a tag or a commit). */
  ref: Text,
  /** `development` for a prerelease version (`-dev.`), else `release`. */
  channel: Schema.Literals(["release", "development"]),
  /** Where in the repository the plugin was taken from at that commit. */
  source: Text,
  /** The hash of the plugin folder as extracted, so a rebuilt plugin of one commit would show. */
  pluginHash: Sha256,
})
/** The HolyAgent build a run loaded. */
export type BuildIdentity = typeof BuildIdentity.Type

/** How many runs of one command or hook, how many failed and how long they took. */
export const DurationStats = Schema.Struct({
  count: Count,
  failures: Count,
  totalMs: Amount,
  p50Ms: Amount,
  p95Ms: Amount,
})
/** How many runs of one command or hook, how many failed and how long they took. */
export type DurationStats = typeof DurationStats.Type

/**
 * What the HolyAgent telemetry records of a set of runs say: the counts and durations of every
 * command and hook, and the failures by error tag. Metadata only: names, numbers and error tags.
 */
export const RecordSummary = Schema.Struct({
  records: Count,
  total: DurationStats,
  /** The CLI commands, by name (`intent show`). */
  commands: Names(DurationStats),
  /** The hooks, by name (`hook session-start`). */
  hooks: Names(DurationStats),
  /** Failed runs by error tag; `none` is a failure that carried no tagged error. */
  failuresByError: Names(Count),
})
/** What the HolyAgent telemetry records of a set of runs say. */
export type RecordSummary = typeof RecordSummary.Type

/** What the session's stream spent in one stretch of it (one iteration). */
export const StreamSlice = Schema.Struct({
  /** The tokens of the assistant messages that began in the stretch. */
  tokens: Tokens,
  messages: Count,
  subagentsSpawned: Count,
  denials: Count,
  /** Silences of a minute or more that ended in the stretch, and their time. */
  idleGaps: Count,
  idleMs: Amount,
})
/** What the session's stream spent in one stretch of it. */
export type StreamSlice = typeof StreamSlice.Type

/** What one model spent in a session: tokens and the cost the session reported for it. */
export const ModelSpend = Schema.Struct({
  input: Amount,
  output: Amount,
  cacheCreation: Amount,
  cacheRead: Amount,
  /** Null when the stream gave no cost for the model (a session that wrote no result). */
  costUsd: Schema.NullOr(Amount),
  /**
   * The cache writes with a 5-minute lifetime, priced at the 5-minute rate; absent in older
   * records.
   */
  cacheCreation5m: Schema.optionalKey(Amount),
  /** The cache writes with a 1-hour lifetime, which list at a higher price; absent in older records. */
  cacheCreation1h: Schema.optionalKey(Amount),
  /** The part of `output` spent thinking, when the session reported it. */
  thinking: Schema.optionalKey(Amount),
  /**
   * The part of `output` the stream does not show: a subagent's messages carry only their first
   * usage, so its output is known only in the session's total.
   */
  outputNotInStream: Schema.optionalKey(Amount),
})
/** What one model spent in a session. */
export type ModelSpend = typeof ModelSpend.Type

/** How many model calls the main agent made and how many its subagents made (unique message ids). */
export const Calls = Schema.Struct({ root: Amount, subagent: Amount })
/** The model calls of a session, by who made them. */
export type Calls = typeof Calls.Type

/** What `metrics.json` says of a whole session, as telemetry carries it beside the records. */
export const StreamTotals = Schema.Struct({
  costUsd: Schema.NullOr(Amount),
  tokens: Tokens,
  /** Spend by model id, subagents' models included. */
  models: Names(ModelSpend),
  turns: Amount,
  wakes: Amount,
  /** The session's wall time, from its start to its end; absent in older records. */
  wallMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /**
   * The time the main agent was active: the sum of every result's own duration; absent in older
   * records.
   */
  rootActiveMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /**
   * The wall time minus the active time: the main agent waiting for agents and tools; absent in
   * older records.
   */
  waitMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /** Older records name the summed result duration this way; read it as `rootActiveMs`. */
  durationMs: Schema.optionalKey(Schema.NullOr(Amount)),
  apiMs: Schema.NullOr(Amount),
  calls: Schema.optionalKey(Calls),
  subagents: Schema.Struct({
    spawned: Amount,
    completed: Amount,
    failed: Amount,
    stopped: Amount,
    unfinished: Amount,
    /** Resumes of an agent that had finished, after the first spawn. */
    resumed: Schema.optionalKey(Amount),
    /** Resumes the session refused, which started nothing. */
    resumeFailed: Schema.optionalKey(Amount),
  }),
  permissionDenials: Amount,
  /** Absent when the stream could not be timed. */
  idle: Schema.optionalKey(Schema.Struct({ gaps: Amount, totalMs: Amount, longestMs: Amount })),
})
/** What `metrics.json` says of a whole session. */
export type StreamTotals = typeof StreamTotals.Type

const Vision = Schema.Number.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: VISION_COUNT }),
)

/**
 * One iteration of a run: the stretch of the session from the first sign of a vision (a file
 * written or a command run on its route folder) to the first sign of the next, with the stream and
 * the HolyAgent records that fall in it. `vision` is null for the stretch before the first one.
 * Visions built in parallel by agents blur: the stretch follows the order they first showed in, so
 * work on an earlier vision after a later one began counts for the later one.
 */
export const Iteration = Schema.Struct({
  vision: Schema.NullOr(Vision),
  /** Milliseconds from the session's start, known to within the stream's sampling (seconds). */
  startMs: Amount,
  endMs: Amount,
  stream: StreamSlice,
  /** The records in the stretch; null for the baseline, which has no HolyAgent telemetry. */
  holyagent: Schema.NullOr(RecordSummary),
})
/** One iteration of a run. */
export type Iteration = typeof Iteration.Type

/**
 * The telemetry of one run, `telemetry.json` in its folder, written once beside `metrics.json`: the
 * HolyAgent build it loaded, the session's stream totals, the summary of the HolyAgent hook and CLI
 * records the run made (kept in the run's `telemetry/` folder, apart from the account's own
 * telemetry) and the same split into iterations. A baseline run has no HolyAgent, so it carries the
 * stream part only and says so (`holyagent.status` is `none`).
 */
export const RunTelemetry = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runId: Name,
  condition: Schema.Literals(CONDITIONS),
  /** The build the run loaded; null for the baseline. */
  build: Schema.NullOr(BuildIdentity),
  /** When the session started, which places the iterations' times on the clock. */
  sessionStartedAt: Timestamp,
  stream: StreamTotals,
  holyagent: Schema.Union([
    Schema.Struct({ status: Schema.Literal("recorded"), ...RecordSummary.fields }),
    Schema.Struct({ status: Schema.Literal("none"), reason: Text }),
  ]),
  iterations: Schema.Array(Iteration),
})
/** The telemetry of one run. */
export type RunTelemetry = typeof RunTelemetry.Type

/** The numbers of a set of runs: what their streams spent and what their records say. */
export const Aggregate = Schema.Struct({
  runs: Count,
  /** Runs of the set with a `telemetry.json`; the others are `missing` and counted in no sum. */
  withTelemetry: Count,
  missing: Count,
  /** Runs whose HolyAgent records are summed in `holyagent`. */
  recordedRuns: Count,
  stream: Schema.Struct({
    /** Null when a run's session reported none (the cost of the others is not summed then). */
    costUsd: Schema.NullOr(Amount),
    tokens: Tokens,
    turns: Amount,
    wakes: Amount,
    subagentsSpawned: Amount,
    permissionDenials: Amount,
    /** The sum of the runs' wall times; absent in a summary written before they were recorded. */
    wallMs: Schema.optionalKey(Amount),
    /** The sum of the time the main agents were active; absent in an older summary. */
    rootActiveMs: Schema.optionalKey(Amount),
    /** The sum of the time the main agents waited; absent in an older summary. */
    waitMs: Schema.optionalKey(Amount),
    /** An older summary names the sum of the result durations this way; it is `rootActiveMs`. */
    durationMs: Schema.optionalKey(Amount),
    calls: Schema.optionalKey(Calls),
    idleMs: Amount,
  }),
  /** The records of the runs together; durations are over all of their records. */
  holyagent: RecordSummary,
  /** The same by iteration, the vision's number (null before the first), over the runs. */
  iterations: Schema.Array(
    Schema.Struct({
      vision: Schema.NullOr(Vision),
      runs: Count,
      stream: StreamSlice,
      holyagent: Schema.NullOr(RecordSummary),
    }),
  ),
})
/** The numbers of a set of runs. */
export type Aggregate = typeof Aggregate.Type

/**
 * The telemetry of a round, derived from its runs' records and written as `telemetry-summary.json`
 * in the round's folder: each run's status and build, and the aggregates per category (the kind of
 * artifact) and condition, per condition and for the round. A run recorded before telemetry existed
 * is `missing`, never estimated.
 */
export const RoundTelemetry = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  round: Name,
  runs: Schema.Array(
    Schema.Struct({
      runId: Name,
      condition: Schema.Literals(CONDITIONS),
      category: Schema.Literals(TYPES),
      repeat: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
      status: Schema.Literals(["recorded", "none", "missing"]),
      build: Schema.NullOr(BuildIdentity),
    }),
  ),
  categories: Schema.Array(
    Schema.Struct({
      category: Schema.Literals(TYPES),
      condition: Schema.Literals(CONDITIONS),
      ...Aggregate.fields,
    }),
  ),
  conditions: Schema.Array(
    Schema.Struct({ condition: Schema.Literals(CONDITIONS), ...Aggregate.fields }),
  ),
  total: Aggregate,
})
/** The telemetry of a round. */
export type RoundTelemetry = typeof RoundTelemetry.Type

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

/** Decodes a run's `telemetry.json` from JSON text, refusing an unknown field. */
export const decodeRunTelemetry = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(RunTelemetry),
    options,
  )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

/** Decodes a round's `telemetry-summary.json` from JSON text, refusing an unknown field. */
export const decodeRoundTelemetry = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(RoundTelemetry),
    options,
  )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

/** Encodes a run's telemetry as the JSON text the store writes. */
export const encodeRunTelemetry = (telemetry: RunTelemetry) =>
  Schema.encodeUnknownEffect(Schema.fromJsonString(RunTelemetry))(telemetry, options).pipe(
    Effect.map((text) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`),
    Effect.mapError((error) => new RecordInvalid({ path: telemetry.runId, detail: error.message })),
  )

/** Encodes a round's telemetry as the JSON text the store writes. */
export const encodeRoundTelemetry = (telemetry: RoundTelemetry) =>
  Schema.encodeUnknownEffect(Schema.fromJsonString(RoundTelemetry))(telemetry, options).pipe(
    Effect.map((text) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`),
    Effect.mapError((error) => new RecordInvalid({ path: telemetry.round, detail: error.message })),
  )
