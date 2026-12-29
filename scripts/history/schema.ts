import { Effect, Schema } from "effect"

import { BaselineInvalid } from "./errors.ts"

const Text = Schema.String.check(Schema.isNonEmpty())
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Measure = Schema.Number.check(Schema.isFinite())

/** A UTC time to the second, `2026-12-19T17:52:00Z`: the form GitHub writes. */
export const Timestamp = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
)
/** A UTC time to the second. */
export type Timestamp = typeof Timestamp.Type

/**
 * The metric definitions a baseline registers, in words and as the numbers its aggregates use. They
 * are written into the file so a reader sees what was measured, and a test refuses a baseline whose
 * definitions differ from {@link DEFINITIONS}: changing one starts a new schema version, never a
 * silent re-reading of old rows.
 */
export const Definitions = Schema.Struct({
  speed: Text,
  quality: Text,
  companions: Schema.Array(Text),
  revertWindowDays: Count,
  fixWindowDays: Count,
  /** The pull requests an after-the-cut window needs before its numbers are read. */
  minAfterPrs: Count,
  /** The workflow whose `success` and `failure` conclusions count as a CI run. */
  ciWorkflow: Text,
  /** Source patterns (regular expressions) of the generated paths a "same files" check skips. */
  ignoredPaths: Schema.Array(Text),
})
/** The metric definitions a baseline registers. */
export type Definitions = typeof Definitions.Type

/** The definitions of schema version 1: the numbers the maintainer chose for the first baseline. */
export const DEFINITIONS: Definitions = {
  speed:
    "Median hours from a pull request's first commit (the earliest author date among its commits) to its merge into the base.",
  quality:
    "Revert rate: of the pull requests merged at least 14 days before collection, the share that another pull request reverted within 14 days of the merge. The companion is the fix-follow-up rate: the share of the same pull requests that a later pull request typed fix attributed to it touched the same files of within 14 days: a fix is attributed to the one earlier pull request that shares the most of its files.",
  companions: [
    "Pull requests per Intent: the merged pull requests of each Intent that has any, by the side of its latest merge.",
    "Reviewer Assignments per Intent: the Assignments whose role starts with Reviewer, for the same Intents.",
    "Merge commits per pull request: commits with two or more parents inside the pull request's branch.",
    "Stacked share: the share of merged pull requests whose branch another pull request used as its base.",
  ],
  revertWindowDays: 14,
  fixWindowDays: 14,
  minAfterPrs: 30,
  ciWorkflow: "Validation",
  ignoredPaths: [
    "(^|/)dist/",
    "\\.generated\\.",
    "^(bun|mise)\\.lock$",
    "^\\.claude-plugin/",
    "(^|/)package\\.json$",
    "^scripts/test-timings\\.json$",
    "^packages/runtime/src/setup/codex/instructions/",
  ],
}

/**
 * One pull request merged into the baseline's base. A value its sources cannot give is `null`,
 * never an estimate.
 */
export const Row = Schema.Struct({
  number: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  title: Text,
  /** The Conventional Commits type of the title, or `null` when the title has none. */
  titleType: Schema.NullOr(Text),
  createdAt: Timestamp,
  /** The earliest author date among the commits; `null` when GitHub lists none. */
  firstCommitAt: Schema.NullOr(Timestamp),
  mergedAt: Timestamp,
  base: Text,
  /** Whether another pull request, of any state, used this one's branch as its base. */
  stacked: Schema.Boolean,
  /** The squash or merge commit on the base. */
  mergeCommit: Text,
  commits: Count,
  /** Commits with two or more parents; `null` when the commit list was cut short. */
  mergeCommits: Schema.NullOr(Count),
  changedFiles: Count,
  additions: Count,
  deletions: Count,
  /** The changed files that are not generated, sorted; `null` when the file list was cut short. */
  files: Schema.NullOr(Schema.Array(Text)),
  /** Completed runs of the CI workflow while the pull request was open; `null` when none exist. */
  ciRuns: Schema.NullOr(Count),
  ciFailed: Schema.NullOr(Count),
  reviews: Count,
  reviewComments: Count,
  /** The Intent that recorded this pull request on the state branch; `null` when none did. */
  intentId: Schema.NullOr(Text),
  /** The pull request this one reverts, when the sources name it. */
  revertOf: Schema.NullOr(Schema.Int),
  /**
   * The earlier pull request this fix follows: merged within the fix window before it and sharing
   * the most of its files, for a pull request typed `fix` that is not a revert. `null` for any
   * other pull request, a fix that shares no file, and a fix whose `files` are `null`.
   */
  fixOf: Schema.NullOr(Schema.Int),
})
/** One pull request merged into the baseline's base. */
export type Row = typeof Row.Type

/** One Intent of the state branch. */
export const IntentRecord = Schema.Struct({
  id: Text,
  createdAt: Timestamp,
  /** The distinct pull request numbers its records name, whatever their base. */
  recordedPulls: Count,
  /** The Assignments whose role starts with `Reviewer`. */
  reviewerAssignments: Count,
})
/** One Intent of the state branch. */
export type IntentRecord = typeof IntentRecord.Type

const Stat = Schema.Struct({
  n: Count,
  median: Schema.NullOr(Measure),
  mean: Schema.NullOr(Measure),
})

const Rate = Schema.Struct({
  /** The pull requests old enough to have had the whole window. */
  matured: Count,
  /** The pull requests too young: counted here and in no rate. */
  immature: Count,
  events: Count,
  rate: Schema.NullOr(Measure),
})

/** The numbers of one side of the cut. */
export const Side = Schema.Struct({
  prs: Count,
  /** The pull requests an Intent recorded on the state branch. */
  withIntent: Count,
  speed: Schema.Struct({
    n: Count,
    medianHours: Schema.NullOr(Measure),
    p90Hours: Schema.NullOr(Measure),
  }),
  revert: Rate,
  fixFollowUp: Rate,
  stacked: Schema.Struct({ stacked: Count, rate: Schema.NullOr(Measure) }),
  mergeCommitsPerPr: Stat,
  prsPerIntent: Stat,
  reviewerAssignmentsPerIntent: Stat,
})
/** The numbers of one side of the cut. */
export type Side = typeof Side.Type

/** The Intents created in the window, by what the state branch records of their pull requests. */
export const IntentsApart = Schema.Struct({
  created: Count,
  withRows: Count,
  withoutRecordedPr: Count,
  withPrsOutsideRows: Count,
})
/** The Intents created in the window, by what the state branch records of their pull requests. */
export type IntentsApart = typeof IntentsApart.Type

/** The aggregates of a baseline, derived from its rows and Intents alone. */
export const Aggregates = Schema.Struct({
  before: Side,
  after: Side,
  /** Whether the after side has reached `definitions.minAfterPrs` pull requests. */
  afterReadable: Schema.Boolean,
  intents: Schema.NullOr(IntentsApart),
})
/** The aggregates of a baseline. */
export type Aggregates = typeof Aggregates.Type

const Source = Schema.Struct({ ref: Text, commit: Text })

/** Orders rows by merge time, then number: the order a baseline stores them in. */
export const byMerge = (
  a: Pick<Row, "mergedAt" | "number"> | undefined,
  b: Pick<Row, "mergedAt" | "number"> | undefined,
) =>
  a === undefined || b === undefined
    ? 0
    : a.mergedAt === b.mergedAt
      ? a.number - b.number
      : a.mergedAt < b.mergedAt
        ? -1
        : 1

/**
 * A baseline file, `benchmark/history/baseline-<date>.json`: the pull requests merged into one base
 * since a date, the Intents beside them, the definitions and the aggregates before and after the
 * cut.
 */
export const Baseline = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  repo: Text,
  collectedAt: Timestamp,
  source: Schema.Struct({
    /** The state branch; `null` when it could not be read, so no Intent is recorded. */
    state: Schema.NullOr(Source),
    base: Source,
  }),
  window: Schema.Struct({ since: Timestamp, base: Text, cut: Timestamp }),
  definitions: Definitions,
  /**
   * Pull requests merged since the window opened into another base, by base; `release/*` groups the
   * old integration bases.
   */
  excluded: Schema.Record(Schema.String, Count),
  rows: Schema.Array(Row),
  intents: Schema.NullOr(Schema.Array(IntentRecord)),
  aggregates: Aggregates,
}).check(
  Schema.makeFilter((baseline) => {
    const { rows, window } = baseline
    if (window.cut < window.since) return "the cut is before the start of the window"
    if (new Set(rows.map((row) => row.number)).size !== rows.length)
      return "a pull request number appears twice"
    const wrong = rows.find((row) => row.base !== window.base || row.mergedAt < window.since)
    if (wrong !== undefined)
      return `#${wrong.number} is not merged into ${window.base} since ${window.since}`
    const unsorted = rows.find((row, index) => index > 0 && byMerge(rows[index - 1], row) > 0)
    if (unsorted !== undefined) return `#${unsorted.number} is out of order: rows go by merge time`
    const ids = baseline.intents?.map((intent) => intent.id) ?? []
    if (new Set(ids).size !== ids.length) return "an Intent appears twice"
    const unknown = rows.find(
      (row) => row.intentId !== null && baseline.intents !== null && !ids.includes(row.intentId),
    )
    if (unknown !== undefined) return `#${unknown.number} names an Intent the file does not list`
    return undefined
  }),
)
/** A baseline file. */
export type Baseline = typeof Baseline.Type

/** Decodes a baseline from JSON text, refusing an unknown field and any broken rule of the file. */
export const decodeBaseline = (path: string, text: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(Baseline), { onExcessProperty: "error" })(
    text,
  ).pipe(Effect.mapError((error) => new BaselineInvalid({ path, detail: error.message })))

/** The text a baseline is stored as: two-space JSON and a final newline. */
export const encodeBaseline = (baseline: Baseline) => `${JSON.stringify(baseline, null, 2)}\n`
