import { Effect, Schema } from "effect"

import { RecordInvalid } from "./errors.ts"

const Sha256 = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))
const GitSha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/))
const Timestamp = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:\.\d+)?Z$/),
)
const Text = Schema.String.check(Schema.isNonEmpty())
const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const Count = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
const Positive = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))
const Amount = Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))
// A path below the repository root, written with `/`: no folder in a home, no way out of the tree.
const RepoPath = Schema.String.check(
  Schema.makeFilter((path) =>
    path === "" || path.startsWith("/") || path.includes("\\") || path.split("/").includes("..")
      ? "a repository-relative path with `/` separators and no `..`"
      : undefined,
  ),
)

/**
 * What an arm keeps of the plugin built at its ref. `full` is the generated plugin, `domain-only`
 * only the standalone category skills (no agents, hooks or CLI) and `minimal` no instructions at
 * all, a plugin folder that holds only a manifest.
 */
export const FILTERS = ["full", "domain-only", "minimal"] as const

/** What an arm keeps of the plugin built at its ref. */
export const Filter = Schema.Literals(FILTERS)
/** What an arm keeps of the plugin built at its ref. */
export type Filter = typeof Filter.Type

/**
 * One arm as registered: a name, the git ref it was asked for and the commit that ref resolved to,
 * the filter, the hash of the built plugin folder and its words. `without` names the rule the arm
 * leaves out of its baseline arm, for the leave-one-out arms of the prune stage.
 */
export const Arm = Schema.Struct({
  name: Name,
  ref: Text,
  commit: GitSha,
  filter: Filter,
  hash: Sha256,
  words: Count,
  without: Schema.optionalKey(Text),
})
/** One arm as registered. */
export type Arm = typeof Arm.Type

/**
 * One eval case as registered: its folder below the repository root, the hash of that folder and
 * the rules (the prune unit's ids) it cites. A case is named by its folder's name, which is the
 * `name` in its `case.yaml`.
 */
export const Case = Schema.Struct({
  path: RepoPath,
  hash: Sha256,
  cites: Schema.Array(Text),
})
/** One eval case as registered. */
export type Case = typeof Case.Type

/** A metric the registration fixes before any run: its id and what it measures. */
export const Metric = Schema.Struct({ id: Name, definition: Text })
/** A metric the registration fixes before any run. */
export type Metric = typeof Metric.Type

/**
 * The measures a registration fixes: one speed metric and one quality metric with its registered
 * companion, the companions, and the window the history metrics are read in (`cut` starts the
 * after-window, which is read once it holds `minimumPrs` pull requests).
 */
export const Metrics = Schema.Struct({
  speed: Metric,
  quality: Metric,
  qualityCompanion: Metric,
  companions: Schema.Array(Metric),
  window: Schema.Struct({ cut: Timestamp, minimumPrs: Positive }),
})
/** The measures a registration fixes. */
export type Metrics = typeof Metrics.Type

const unique = (values: ReadonlyArray<string>) => new Set(values).size === values.length

/**
 * The registration of an ablation, committed before any run (`benchmark/ablation/<id>/
 * registration.json`). It fixes the arms and cases by hash, the repeats, the judge, the metrics,
 * the margin `delta` (percentage points of pass rate), the prune unit and the tie rule, and holds
 * the hash of the sealed arm key, never the key. `baseline` names the arm the leave-one-out arms
 * are compared with. Nothing in it changes once it is committed.
 */
export const Registration = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  id: Name,
  arms: Schema.Array(Arm).check(Schema.isMinLength(2)),
  baseline: Name,
  cases: Schema.Array(Case).check(Schema.isMinLength(1)),
  /** The cases' shared fixtures (`evals/lib`): a case runs on them, so they are hashed too. */
  support: Schema.Struct({ path: RepoPath, hash: Sha256 }),
  model: Schema.NullOr(Text),
  judgeModel: Schema.NullOr(Text),
  repeats: Positive,
  maxCostUsd: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  metrics: Metrics,
  delta: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  pruneUnit: Schema.Literals(["requirement-id", "file-section"]),
  tie: Schema.Literal("keep"),
  keyHash: Sha256,
}).check(
  Schema.makeFilter((registration) => {
    const names = registration.arms.map((arm) => arm.name)
    if (!unique(names)) return "arm names are unique"
    if (!names.includes(registration.baseline)) return "baseline names one of the arms"
    if (
      registration.arms.some(
        (arm) => arm.without !== undefined && arm.name === registration.baseline,
      )
    )
      return "the baseline arm leaves nothing out"
    const folders = registration.cases.map((entry) => entry.path)
    if (!unique(folders)) return "case folders are unique"
    if (!unique(folders.map((path) => path.split("/").at(-1) ?? ""))) return "case names are unique"
    return undefined
  }),
)
/** The registration of an ablation. */
export type Registration = typeof Registration.Type

/**
 * The sealed arm key: the seed that shuffled the arms and the label each arm got. The seed is part
 * of the file so its hash cannot be guessed from the few possible orders.
 */
export const Key = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  seed: Text,
  labels: Schema.Array(
    Schema.Struct({ label: Schema.String.check(Schema.isPattern(/^[A-Z]$/)), arm: Name }),
  ).check(Schema.isMinLength(2)),
}).check(
  Schema.makeFilter((key) =>
    unique(key.labels.map((entry) => entry.label)) && unique(key.labels.map((entry) => entry.arm))
      ? undefined
      : "labels and arms are each used once",
  ),
)
/** The sealed arm key. */
export type Key = typeof Key.Type

/** One run of one case in one arm, under the arm's label. */
export const ScoreRow = Schema.Struct({
  label: Schema.String.check(Schema.isPattern(/^[A-Z]$/)),
  case: Name,
  repeat: Positive,
  passed: Schema.Boolean,
  score: Schema.NullOr(
    Schema.Number.check(Schema.isFinite(), Schema.isBetween({ minimum: 0, maximum: 1 })),
  ),
  costUsd: Schema.NullOr(Amount),
  turns: Schema.NullOr(Count),
})
/** One run of one case in one arm, under the arm's label. */
export type ScoreRow = typeof ScoreRow.Type

/**
 * The scores of an ablation, `benchmark/ablation/<id>/results/scores.json`: every run under its
 * arm's label and nothing that names an arm, so a reader sees scores before the key is opened.
 */
export const Scores = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runs: Schema.Array(ScoreRow),
})
/** The scores of an ablation. */
export type Scores = typeof Scores.Type

// The eval tool's JSON shape is not documented, so this is the one place that tolerates fields it
// does not know (docs/maintain/ablation.md, "The eval tool's output"). It insists only on what a score
// needs: each case's name and, for each run, a verdict (`passed`) or a `score` from 0 to 1. Cost
// and turns are read when present. Everything else the tool writes is ignored.
const EvalRun = Schema.Struct({
  passed: Schema.optionalKey(Schema.Boolean),
  score: Schema.optionalKey(Schema.Number),
  cost_usd: Schema.optionalKey(Schema.Number),
  turns: Schema.optionalKey(Schema.Number),
}).check(
  Schema.makeFilter((run) =>
    run.passed === undefined && run.score === undefined
      ? "a run has `passed` or `score`"
      : undefined,
  ),
)

/**
 * What the ablation reads of `claude plugin eval --json`: the cases, each with its runs. Fields
 * beyond these are ignored; a run without `passed` and `score`, or a missing `cases`, is refused.
 */
export const EvalOutput = Schema.Struct({
  cases: Schema.Array(Schema.Struct({ name: Text, runs: Schema.Array(EvalRun) })),
})
/** What the ablation reads of the eval tool's JSON. */
export type EvalOutput = typeof EvalOutput.Type

const strict = { onExcessProperty: "error" } as const
// Unknown fields are ignored only where the eval tool's own output is read.
const tolerant = { onExcessProperty: "ignore" } as const

const pretty = (text: string) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`

const reader =
  <A>(schema: Schema.Codec<A>, options: typeof strict | typeof tolerant) =>
  (path: string, text: string) =>
    Schema.decodeUnknownEffect(
      Schema.fromJsonString(schema),
      options,
    )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

const writer =
  <A>(schema: Schema.Codec<A>) =>
  (path: string, value: A) =>
    Schema.encodeUnknownEffect(Schema.fromJsonString(schema))(value, strict).pipe(
      Effect.map(pretty),
      Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })),
    )

/** Decodes a registration from JSON text, refusing an unknown field first and then a broken rule. */
export const decodeRegistration = reader(Registration, strict)
/** Encodes a registration as the JSON text the registration file holds. */
export const encodeRegistration = writer(Registration)
/** Decodes an arm key from JSON text. */
export const decodeKey = reader(Key, strict)
/** Encodes an arm key as the text that is hashed and sealed. */
export const encodeKey = writer(Key)
/** Decodes the scores of an ablation from JSON text. */
export const decodeScores = reader(Scores, strict)
/** Encodes the scores of an ablation as JSON text. */
export const encodeScores = writer(Scores)
/** Decodes the eval tool's JSON output, ignoring the fields this reads none of. */
export const decodeEvalOutput = reader(EvalOutput, tolerant)
