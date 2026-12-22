import type { SessionMetrics } from "./metrics.ts"
import type {
  AccessibilityScan,
  AccessibilityViolation,
  Condition,
  Gate,
  Manifest,
  TypedCaptureReport,
  WebCaptureReport,
} from "./schema.ts"
import { GATES, MOBILE_WIDTH, VISION_COUNT, WIDTHS } from "./schema.ts"
import { typeSpec } from "./types/registry.ts"
import type { TypeId } from "./types/registry.ts"
import { TUI_GATES, TUI_SIZES } from "./types/tui/spec.ts"

/** Test builders for the benchmark's records; not part of any command. */

/** A valid manifest of a finished run of `condition`, repeat 1 of round `r1`. */
export const aManifest = (condition: Condition, overrides: Partial<Manifest> = {}): Manifest => ({
  schemaVersion: 1,
  runId: `${condition}-web-r1`,
  round: "r1",
  condition,
  cell: {
    holyagent: condition !== "baseline" ? { version: "0.5.0", commit: "a".repeat(40) } : "none",
    harness: { name: "claude-code", version: "2.1.346" },
    model: "opus",
    effort: "high",
    type: "web",
    promptVersion: "tide-v1",
    starterVersion: "web-v1",
    repeat: 1,
  },
  hashes: {
    prompt: "b".repeat(64),
    starter: "c".repeat(64),
    ...(condition === "baseline" ? { frontendDesign: "d".repeat(64) } : {}),
  },
  startedAt: "2026-12-14T10:00:00Z",
  endedAt: "2026-12-14T10:20:00Z",
  exit: { status: "completed", code: 0 },
  turns: 42,
  tokens: { input: 1000, output: 2000, cacheCreation: 300, cacheRead: 4000 },
  costUsd: 1.5,
  attempts: [
    { startedAt: "2026-12-14T10:00:00Z", endedAt: "2026-12-14T10:20:00Z", outcome: "finished" },
  ],
  ...overrides,
})

/**
 * The text of a `judge/scores.json` on a type's current group rubric (web's by default): each run,
 * by label, with every group of its five visions at the given score.
 */
export const anEvaluationText = (runs: Readonly<Record<string, number>>, type: TypeId = "web") =>
  JSON.stringify({
    schemaVersion: 1,
    category: type,
    rubric: typeSpec(type).rubric.version,
    evaluator: { kind: "judge", id: "blinded-judge" },
    runs: Object.entries(runs).map(([runId, score]) => ({
      runId,
      visions: Array.from({ length: VISION_COUNT }, (_, index) => ({
        vision: index + 1,
        groups: Object.fromEntries(
          ["look", "arrangement", "adapts", "feel", "brief"].map((id) => [
            id,
            { score, note: "seen" },
          ]),
        ),
        elementNotes: [],
      })),
    })),
  })

/** A gate that passed or failed. */
export const aGate = (status: Gate["status"], findings: ReadonlyArray<string> = []): Gate => ({
  status,
  summary: status === "pass" ? "ok" : "not ok",
  findings,
  durationMs: 10,
})

/** A capture report whose six gates all have `status`, with the 15 screenshots and a video. */
export const aCapture = (runId: string, status: Gate["status"]): WebCaptureReport => ({
  schemaVersion: 1,
  runId,
  startedAt: "2026-12-14T10:21:00Z",
  endedAt: "2026-12-14T10:25:00Z",
  gates: Object.fromEntries(
    GATES.map((gate) => [gate, aGate(status)]),
  ) as WebCaptureReport["gates"],
  screenshots: Array.from({ length: VISION_COUNT }, (_, index) =>
    WIDTHS.map((width) => ({
      vision: index + 1,
      width,
      file: `captures/vision-${index + 1}-${width}.png`,
    })),
  ).flat(),
  video: "captures/interaction.webm",
})

/** A rule axe found broken on `elements` elements of a page, rated `impact`. */
export const aViolation = (
  rule: string,
  impact: NonNullable<AccessibilityViolation["impact"]> = "serious",
  elements = 1,
): AccessibilityViolation => ({
  rule,
  impact,
  help: `${rule} help`,
  elements,
  targets: ["#target"],
})

/**
 * An axe scan of vision `vision` at `width` that found `violations`; only the mobile width runs the
 * touch-target rule.
 */
export const aScan = (
  vision: number,
  width: number,
  violations: ReadonlyArray<AccessibilityViolation> = [],
  state: AccessibilityScan["state"] = "loaded",
): AccessibilityScan => ({
  vision,
  width,
  state,
  targetSize: width === MOBILE_WIDTH,
  violations,
})

/** A clean scan of every vision at every width, as loaded. */
export const cleanScans = (): ReadonlyArray<AccessibilityScan> =>
  WIDTHS.flatMap((width) =>
    Array.from({ length: VISION_COUNT }, (_, index) => aScan(index + 1, width)),
  )

/** The measurements of a finished session: one model, no subagents, no denial. */
export const aMetrics = (overrides: Partial<SessionMetrics> = {}): SessionMetrics => ({
  models: {
    "claude-opus": { input: 1, output: 2, cacheCreation: 3, cacheRead: 4, costUsd: 3.2 },
  },
  tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 },
  costUsd: 3.2,
  turns: 30,
  wakes: 0,
  durationMs: 1000,
  apiMs: 800,
  subagents: { spawned: 0, completed: 0, failed: 0, stopped: 0, unfinished: 0, byType: {} },
  permissionDenials: { total: 0, byTool: {} },
  ...overrides,
})

/** A terminal capture report whose six gates all have `status`, with the 15 pictures and a video. */
export const aTuiCapture = (runId: string, status: Gate["status"]): TypedCaptureReport => ({
  schemaVersion: 1,
  runId,
  type: "tui",
  startedAt: "2026-12-14T10:21:00Z",
  endedAt: "2026-12-14T10:25:00Z",
  gates: Object.fromEntries(TUI_GATES.map((gate) => [gate.id, aGate(status)])),
  screenshots: Array.from({ length: VISION_COUNT }, (_, index) =>
    TUI_SIZES.map((size) => ({
      vision: index + 1,
      ...size,
      file: `captures/vision-${index + 1}-${size.width}x${size.height}.png`,
    })),
  ).flat(),
  files: [
    {
      kind: "interaction",
      vision: 1,
      size: { width: 120, height: 40, unit: "cell" },
      file: "captures/interaction/vision-1.json",
    },
  ],
  video: "captures/interaction.webm",
})
