import type { Condition, RunCondition } from "./benchmark.ts"
import type { GroupId } from "./groups.ts"
import type { CriterionId } from "./rubric.ts"
import type { TypeId } from "./types.ts"
import type { VerdictSource } from "./verdict.ts"

/** The result of one automatic gate of a run, as `capture.json` records it. */
export interface GateResult {
  readonly status: "pass" | "fail" | "skipped"
  readonly summary: string
  readonly findings: ReadonlyArray<string>
}

/**
 * One picture of a vision at a size, as a URL under `/captures`. A web picture is at a width in
 * pixels, with no `height` or `unit`; a terminal's is `80` by `24` cells.
 */
export interface CaptureFile {
  readonly vision: number
  readonly width: number
  readonly height?: number
  readonly unit?: "px" | "cell"
  readonly url: string
}

/**
 * Another file a type's capture stored, as a URL under `/captures`: a terminal run's `frame` of a
 * vision at a size, its `interaction` and the `interaction-step` pictures of it.
 */
export interface RunFile {
  readonly kind: string
  readonly vision?: number
  readonly width?: number
  readonly height?: number
  readonly unit?: "px" | "cell"
  readonly label?: string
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
  /** The ids of the gates that did not pass. */
  readonly failed: ReadonlyArray<string>
}

/** Where a condition's build came from, for the line that says what a round's scores rest on. */
export interface RunOrigin {
  readonly condition: RunCondition
  /** The HolyAgent version of the build, or `null` for the baseline. */
  readonly version: string | null
  /**
   * The commit the build came from, or for the baseline the hash of the frontend-design skill it
   * loaded (a skill has no commit); `null` when the run did not record it.
   */
  readonly ref: string | null
}

/** One round of the benchmark, as the rounds list shows it. */
export interface RoundRow {
  readonly id: string
  /** The kind of artifact the round asked for; its gates and sizes are the type's. */
  readonly type: TypeId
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
  /**
   * The commit of the judge kit the scores were made with; `null` when the round was judged before
   * the kit recorded it or was not judged.
   */
  readonly judgeKit: string | null
  /** What each condition of the round was built from, in the order the runs are listed. */
  readonly origins: ReadonlyArray<RunOrigin>
  readonly startedAt: string
  /**
   * A hash of everything exported for the round, so a client can tell a changed round from a kept
   * one.
   */
  readonly contentHash: string
}

/** What a run's session did beyond its tokens, read from its `metrics.json`. */
export interface RunMetrics {
  /** Results the session wrote after its first: each woke the main agent again. */
  readonly wakes: number
  readonly subagents: { readonly spawned: number; readonly failed: number }
  /**
   * The stream's silences of a minute or more: how many and how long in all; `null` when it could
   * not be timed.
   */
  readonly idle: { readonly gaps: number; readonly seconds: number } | null
  /** The session's wall time, from its start to its end; `null` when it was not measured. */
  readonly wallSeconds: number | null
  /** The time the main agent was active, summed over every resume; `null` when not measured. */
  readonly activeSeconds: number | null
  /**
   * The time the main agent waited for its agents, summed over every resume; `null` when not
   * measured.
   */
  readonly waitSeconds: number | null
  /** How many parts (one for the start and one for each resume) the turns are summed over. */
  readonly parts: number | null
  /** The model calls of the main agent and of its subagents; `null` when not measured. */
  readonly calls: { readonly root: number; readonly subagent: number } | null
  /** The tool calls the sandbox refused. */
  readonly denials: number
  /**
   * The API-equivalent cost of each role (`root`, a subagent type), priciest first; `null` when not
   * measured.
   */
  readonly roles: ReadonlyArray<{
    readonly role: string
    readonly agents: number
    readonly calls: number
    readonly costUsd: number | null
  }> | null
}

/** The token counts of a run's session, every model together. */
export interface RunTokens {
  readonly input: number
  readonly output: number
  readonly cacheCreation: number
  readonly cacheRead: number
}

/** What each kind of token of a run costs at API prices, in dollars; together, the run's cost. */
export interface RunTokenCosts {
  readonly input: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly output: number
}

/** One run of a round: a condition's session and what capture and the judge made of it. */
export interface RunRow {
  readonly id: string
  readonly type: TypeId
  readonly round: string
  readonly condition: RunCondition
  readonly runId: string
  readonly holyagent: HolyAgentRef
  readonly model: string
  readonly effort: string
  readonly exit: { readonly status: string; readonly detail: string | null }
  /** The session's turns: the sum its `metrics.json` gives, else the manifest's count. */
  readonly turns: number
  readonly tokens: RunTokens
  /**
   * The cost of each kind of token; `null` for a run with no measurements, or whose recorded cost
   * the price table does not explain.
   */
  readonly tokenCosts: RunTokenCosts | null
  /** The session's measurements; `null` for a run recorded before `metrics.json` existed. */
  readonly metrics: RunMetrics | null
  /**
   * What the tokens would cost at API prices. The runs use a subscription, so this is not what was
   * paid.
   */
  readonly costUsd: number | null
  /**
   * What the session took of Claude Max 5x ($100 a month) used in full, by MyPriors' measure;
   * `null` for a run with no measurements or a model MyPriors does not measure.
   */
  readonly maxCostUsd: number | null
  /** The same of Claude Ultra ($200 a month). */
  readonly ultraCostUsd: number | null
  /**
   * The browser capture used and whether a headless launch worked; `null` for a run recorded before
   * the environment was kept.
   */
  readonly render: {
    readonly source: string
    readonly version: string | null
    readonly headless: "launched" | "failed"
    readonly detail: string | null
  } | null
  readonly startedAt: string
  readonly endedAt: string
  readonly durationSeconds: number
  /** The type's gates by id, as its spec lists them (`shared/types.ts` gives their labels). */
  readonly gates: Readonly<Record<string, GateResult>>
  readonly gatesPassed: number
  readonly captures: ReadonlyArray<CaptureFile>
  /** The other files of the capture; empty for a web run. */
  readonly files: ReadonlyArray<RunFile>
  readonly video: string | null
  /**
   * The URL base the run's built site is served under (`/sites/<round>/<condition>/`), so its
   * visions can be used live at `vision/<n>/`; `null` when the run left no built site.
   */
  readonly site: string | null
  readonly judgeMean: number | null
  /** The mean of each vision's 15 criteria, vision 1 first, when the run was scored. */
  readonly visionMeans: ReadonlyArray<number> | null
  /**
   * The mean of each criterion over the five visions; `null` when the run was not judged or its
   * judge scored by group, which gives no score of its own on a criterion.
   */
  readonly criterionMeans: Readonly<Record<CriterionId, number>> | null
  /**
   * The mean of each group over the five visions, for every judged run: the judge's own score of
   * the group, or for a judge that scored by criterion the mean of the group's criteria.
   */
  readonly groupMeans: Readonly<Record<GroupId, number>> | null
}

/**
 * One score for one vision of a run, by the round's judge, with its line of evidence: on a group
 * (`criterion` is a group id) when the judge scored by group, on a criterion before that.
 */
export interface JudgeScoreRow {
  readonly id: string
  readonly round: string
  readonly condition: RunCondition
  readonly runId: string
  readonly evaluator: string
  readonly vision: number
  readonly criterion: CriterionId | GroupId
  readonly score: number
  readonly note: string
}

/** A remark of the judge about one element of one vision: a ranked defect with its steps. */
export interface JudgeNoteRow {
  readonly id: string
  readonly round: string
  readonly condition: RunCondition
  readonly runId: string
  readonly evaluator: string
  readonly vision: number
  readonly noteId: string
  readonly element: string
  /** The criterion the point is on; a group's id for a note made under a group. */
  readonly criterion: CriterionId | GroupId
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

/** The static file that names the published build, written anew on every build. */
export const VERSION_URL = "/data/version.json"
