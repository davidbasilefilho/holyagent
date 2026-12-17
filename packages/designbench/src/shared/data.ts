import type { Condition, GateName } from "./benchmark.ts"
import type { CriterionId } from "./rubric.ts"
import type { VerdictSource } from "./verdict.ts"

/** The result of one automatic gate of a run, as `capture.json` records it. */
export interface GateResult {
  readonly status: "pass" | "fail" | "skipped"
  readonly summary: string
  readonly findings: ReadonlyArray<string>
}

/** One screenshot of a vision at a width, as a URL under `/captures`. */
export interface CaptureFile {
  readonly vision: number
  readonly width: number
  readonly url: string
}

/** HolyAgent as a run names it: a version at a commit, or none for the baseline. */
export type HolyAgentRef = "none" | { readonly version: string; readonly commit: string }

/** How a round ended up: which condition the judge preferred, a tie, or why there is no verdict. */
export type Verdict = Condition | "tie" | "invalid" | "unjudged"

/** The gates a run passed out of the gates it was checked against. */
export interface GateSummary {
  readonly passed: number
  readonly total: number
  readonly failed: ReadonlyArray<GateName>
}

/** One round of the benchmark, as the rounds list shows it. */
export interface RoundRow {
  readonly id: string
  readonly invalid: string | null
  readonly verdict: Verdict
  /**
   * Where the verdict came from: the judge's report (`judge`), the margin rule applied to the means
   * because the judge recorded none (`margin`), or nothing to decide (`none`, an invalid or
   * unjudged round).
   */
  readonly verdictSource: VerdictSource
  /** The gap, in points of the run mean, at or under which the round is a tie. */
  readonly margin: number
  /** The evaluator behind the scores below, or `null` when the round was not judged. */
  readonly judge: { readonly kind: string; readonly id: string } | null
  /** The mean of each condition's run on the 0 to 1000 scale. */
  readonly scores: Readonly<Record<Condition, number | null>>
  readonly gates: Readonly<Record<Condition, GateSummary | null>>
  readonly holyagent: { readonly version: string; readonly commit: string } | null
  readonly startedAt: string
  /**
   * A hash of everything exported for the round, so a client can tell a changed round from a kept
   * one.
   */
  readonly contentHash: string
}

/** One run of a round: a condition's session and what capture and the judge made of it. */
export interface RunRow {
  readonly id: string
  readonly round: string
  readonly condition: Condition
  readonly runId: string
  readonly holyagent: HolyAgentRef
  readonly model: string
  readonly effort: string
  readonly exit: { readonly status: string; readonly detail: string | null }
  readonly turns: number
  readonly costUsd: number | null
  readonly startedAt: string
  readonly endedAt: string
  readonly durationSeconds: number
  readonly gates: Readonly<Record<GateName, GateResult>>
  readonly gatesPassed: number
  readonly captures: ReadonlyArray<CaptureFile>
  readonly video: string | null
  /**
   * The URL base the run's built site is served under (`/sites/<round>/<condition>/`), so its
   * visions can be used live at `vision/<n>/`; `null` when the run left no built site.
   */
  readonly site: string | null
  readonly judgeMean: number | null
  /** The mean of each vision's 15 criteria, vision 1 first, when the run was scored. */
  readonly visionMeans: ReadonlyArray<number> | null
  readonly criterionMeans: Readonly<Record<CriterionId, number>> | null
}

/** One criterion's score for one vision of a run, by the round's judge, with its line of evidence. */
export interface JudgeScoreRow {
  readonly id: string
  readonly round: string
  readonly condition: Condition
  readonly runId: string
  readonly evaluator: string
  readonly vision: number
  readonly criterion: CriterionId
  readonly score: number
  readonly note: string
}

/** A remark of the judge about one element of one vision: a ranked defect with its steps. */
export interface JudgeNoteRow {
  readonly id: string
  readonly round: string
  readonly condition: Condition
  readonly runId: string
  readonly evaluator: string
  readonly vision: number
  readonly noteId: string
  readonly element: string
  readonly criterion: CriterionId
  readonly note: string
  readonly widths: ReadonlyArray<number> | null
  readonly rank: number | null
  readonly optional: boolean
  readonly pattern: string | null
}

/** The four static files the exporter writes under `/data`, and the collection each one fills. */
export const DATA_FILES = {
  rounds: "/data/rounds.json",
  runs: "/data/runs.json",
  judgeScores: "/data/judge-scores.json",
  judgeNotes: "/data/judge-notes.json",
} as const
