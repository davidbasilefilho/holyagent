import { Effect, Schema } from "effect"

import { RecordInvalid } from "./errors.ts"
import { CRITERION_IDS, MAX_SCORE, WEB_RUBRIC } from "./rubrics/web-v1.ts"
import { VISION_COUNT, WIDTHS } from "./schema.ts"
import { RUBRICS, TYPES, typeSpec } from "./types/registry.ts"

const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const Text = Schema.String.check(Schema.isNonEmpty())

const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** A score: an integer from 0 to 1000. A judge gives steps of 50 by its prompt; the schema does not. */
export const Score = Schema.Number.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 0, maximum: MAX_SCORE }),
)

/**
 * The id of a criterion: every type's rubric scores the same 15 ids (web-v1's), each read for the
 * type (`types/contract.ts`).
 */
export const CriterionId = Schema.Literals(CRITERION_IDS)
/** The id of a criterion. */
export type CriterionId = typeof CriterionId.Type

/**
 * The five groups a person scores, each spanning some of the judge's 15 criteria: a person judges a
 * vision's look, layout, adaptation, feel and fit to the brief, not fifteen separate lines. The ids
 * differ from the labels where a criterion shares the name (`arrangement` is the Layout group,
 * `layout` the criterion), so a stored score names one or the other. `packages/designbench/src/
 * shared/groups.ts` words each group's description, and a test keeps the two lists equal.
 */
export const GROUPS = [
  { id: "look", label: "Look", criteria: ["design-system", "contrast"] },
  {
    id: "arrangement",
    label: "Layout",
    criteria: ["composition", "layout", "spacing", "hierarchy", "placement", "density"],
  },
  { id: "adapts", label: "Adapts", criteria: ["responsiveness", "accessibility"] },
  { id: "feel", label: "Feel", criteria: ["interactivity", "motion", "data-feedback"] },
  { id: "brief", label: "Brief", criteria: ["brief-fit", "distinctness"] },
] as const

/** The ids of {@link GROUPS}, in the order a person scores them. */
export const GROUP_IDS = GROUPS.map((group) => group.id)

/** The id of a criterion group. */
export const GroupId = Schema.Literals(GROUP_IDS)
/** The id of a criterion group. */
export type GroupId = typeof GroupId.Type

/** How a vision compares with the other condition's vision of the same number, in one group. */
export const VERSUS = ["worse", "equal", "better"] as const

/** A mark of how a vision compares with the baseline's. */
export const Versus = Schema.Literals(VERSUS)
/** A mark of how a vision compares with the baseline's. */
export type Versus = typeof Versus.Type

/**
 * The group a criterion or a group id belongs to, or `undefined` for anything else: a note names
 * the group it was made under, an older one the criterion.
 */
export const groupOf = (id: string): GroupId | undefined =>
  GROUPS.find((group) => group.id === id || (group.criteria as ReadonlyArray<string>).includes(id))
    ?.id

/** One group's score for one vision and how it compares with the baseline's vision. */
export const GroupScore = Schema.Struct({ score: Score, versus: Versus })
/** One group's score for one vision. */
export type GroupScore = typeof GroupScore.Type

/** One criterion's score for one vision, with the line of evidence behind it. */
export const CriterionScore = Schema.Struct({
  score: Score,
  note: Schema.String.check(
    Schema.makeFilter((note) => (/[\r\n]/.test(note) ? "evidence is one line" : undefined)),
  ),
})
/** One criterion's score for one vision. */
export type CriterionScore = typeof CriterionScore.Type

/** A box on a capture, in pixels of the capture at the one width or size the note names. */
export const Region = Schema.Struct({
  x: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  y: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  width: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  height: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
})
/** A box on a capture. */
export type Region = typeof Region.Type

/**
 * What a note answers in another evaluator's critique of the same vision: one of its points by id,
 * or its line on one criterion, and optionally the exact passage the evaluator selected in it.
 */
export const Reply = Schema.Struct({
  evaluator: Name,
  noteId: Schema.optionalKey(Name),
  criterion: Schema.optionalKey(CriterionId),
  quote: Schema.optionalKey(Text),
}).check(
  Schema.makeFilter((reply) =>
    reply.noteId === undefined && reply.criterion === undefined
      ? "a reply names the point it answers (noteId) or the criterion line (criterion)"
      : undefined,
  ),
)
/** What a note answers in another evaluator's critique. */
export type Reply = typeof Reply.Type

/**
 * A remark about one element of one vision: a defect the judge ranked, or what an evaluator who
 * selected the element in a capture says would be better. `selector` and `region` are optional
 * pointers a viewer can use to highlight the element; `widths` absent means every width.
 */
export const ElementNote = Schema.Struct({
  element: Text,
  // A criterion of the rubric, or the group a person made the note under.
  criterion: Schema.Literals([...CRITERION_IDS, ...GROUP_IDS]),
  note: Text,
  widths: Schema.optionalKey(Schema.Array(Schema.Literals(WIDTHS)).check(Schema.isMinLength(1))),
  // The terminal sizes, as `80x24`, of a type captured in cells; `widths` is a web run's.
  sizes: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isPattern(/^\d+x\d+$/))).check(Schema.isMinLength(1)),
  ),
  rank: Schema.optionalKey(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))),
  optional: Schema.optionalKey(Schema.Boolean),
  selector: Schema.optionalKey(Text),
  region: Schema.optionalKey(Region),
  // A short name for a design habit that models repeat across designs and use out of place (cards
  // for everything, decorative type), so the same habit can be counted across visions and runs.
  // A person spots these more easily than a judge; the habit is not wrong in itself, its misuse is.
  pattern: Schema.optionalKey(Name),
  // A stable name for this point, unique in its vision, so another evaluator can answer it.
  id: Schema.optionalKey(Name),
  about: Schema.optionalKey(Reply),
}).check(
  Schema.makeFilter((note) =>
    note.widths !== undefined && note.sizes !== undefined
      ? "a note names web widths or terminal sizes, not both"
      : note.region !== undefined && (note.widths ?? note.sizes)?.length !== 1
        ? "a region is in pixels of one capture: give it one width or one size"
        : undefined,
  ),
)
/** A remark about one element of one vision. */
export type ElementNote = typeof ElementNote.Type

/** One vision of a run: a score on each of the 15 criteria and the notes about its elements. */
export const VisionScore = Schema.Struct({
  vision: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: VISION_COUNT }),
  ),
  criteria: Schema.Record(CriterionId, CriterionScore),
  // What a person scored, when they scored by group: each criterion above then carries the score
  // of its group, so every mean over the 15 criteria still reads the same file.
  groups: Schema.optionalKey(Schema.Record(GroupId, GroupScore)),
  elementNotes: Schema.Array(ElementNote).check(
    Schema.makeFilter((notes) => {
      const ids = notes.flatMap((note) => (note.id === undefined ? [] : [note.id]))
      return new Set(ids).size === ids.length ? undefined : "a note id is used once in its vision"
    }),
  ),
}).check(
  Schema.makeFilter((vision) => {
    const { groups } = vision
    if (groups === undefined) return undefined
    return GROUPS.every((group) =>
      group.criteria.every((id) => vision.criteria[id].score === groups[group.id].score),
    )
      ? undefined
      : "each criterion carries the score of its group"
  }),
)
/** One vision of a run. */
export type VisionScore = typeof VisionScore.Type

/**
 * What one evaluator scored for one run: exactly five visions, numbered 1 to 5 once each, each with
 * all 15 criteria. A vision that did not render is listed and scores 0, so the denominator of every
 * mean is always five.
 */
export const RunScores = Schema.Struct({
  runId: Name,
  visions: Schema.Array(VisionScore).check(Schema.isBetweenLength(VISION_COUNT, VISION_COUNT)),
}).check(
  Schema.makeFilter((run) =>
    new Set(run.visions.map((vision) => vision.vision)).size === VISION_COUNT
      ? undefined
      : `the visions are numbered 1 to ${VISION_COUNT}, each once`,
  ),
)
/** What one evaluator scored for one run. */
export type RunScores = typeof RunScores.Type

/**
 * The kinds of evaluator. A `judge` is a model that scored the runs blind; a `human` is a person
 * who scored them, blind or not; a `rule` is a fixed rule applied to a run (for example the
 * `unrendered-zero` rule, which scores a run whose visions never rendered 0 everywhere).
 */
export const EVALUATOR_KINDS = ["judge", "human", "rule"] as const

/** The kind of an evaluator. */
export type EvaluatorKind = (typeof EVALUATOR_KINDS)[number]

/**
 * The scores one evaluator gave the runs of a round: `judge/scores.json` of a round, or
 * `human/<id>.json`. A judge and each human are separate files, and their scores are never blended.
 * `blinding` maps the labels a blind evaluator saw to the runs behind them, and is filled in once
 * the scores are written; `derivedFrom` says how a file was converted from an earlier record.
 */
export const Evaluation = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  /** The type of the runs scored; every run of a round is of one type. */
  category: Schema.Literals(TYPES),
  /** The rubric of that type (`web-v1` for web, `tui-v1` for the terminal). */
  rubric: Schema.Literals(RUBRICS),
  evaluator: Schema.Struct({
    kind: Schema.Literals(EVALUATOR_KINDS),
    id: Name,
    blind: Schema.optionalKey(Schema.Boolean),
  }),
  blinding: Schema.optionalKey(Schema.Record(Name, Name)),
  derivedFrom: Schema.optionalKey(Text),
  runs: Schema.Array(RunScores).check(Schema.isMinLength(1)),
}).check(
  Schema.makeFilter((evaluation) => {
    const rubric = typeSpec(evaluation.category).rubric.version
    if (evaluation.rubric !== rubric)
      return `a ${evaluation.category} evaluation is scored on the ${rubric} rubric`
    const runIds = evaluation.runs.map((run) => run.runId)
    if (new Set(runIds).size !== runIds.length) return "a run is listed once"
    if (evaluation.blinding !== undefined) {
      const behind = Object.values(evaluation.blinding).toSorted()
      if (behind.join() !== runIds.toSorted().join())
        return "blinding names each listed run once and no other"
    }
    if (
      evaluation.evaluator.kind !== "human" &&
      evaluation.runs.some((run) => run.visions.some((vision) => vision.groups !== undefined))
    )
      return "only a person scores by group: a judge and a rule give criteria only"
    if (
      evaluation.evaluator.kind !== "human" &&
      evaluation.runs.some((run) =>
        run.visions.some((vision) =>
          CRITERION_IDS.some((id) => vision.criteria[id].note.trim() === ""),
        ),
      )
    )
      return "a judge and a rule give one line of evidence for each score"
    return undefined
  }),
)
/** The scores one evaluator gave the runs of a round. */
export type Evaluation = typeof Evaluation.Type

/**
 * The rule every reference file follows. A reference is a site the benchmark's scale is anchored
 * to; the record of it is deliberately thin.
 */
export const REFERENCE_RULE =
  "A reference file holds only the link, the 15 scores, their mean and a description in the evaluator's own words. The evaluator's screenshots of the site stay private: they are not committed, not published and not kept in this repository. Nothing of the site is copied (no CSS, components, fonts, images, text or markup), and no program crawls or fetches the site for this: a person looks at it and scores it."

/**
 * A reference site, scored on the web rubric by a person: `benchmark/references/<slug>.json`.
 * Reference sites anchor about 800 on the scale. {@link REFERENCE_RULE} says what the file may hold
 * and nothing more is accepted: an excess key such as a screenshot or a style is refused.
 */
export const Reference = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  rubric: Schema.Literal(WEB_RUBRIC),
  link: Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/)),
  scores: Schema.Record(CriterionId, Score),
  mean: Score,
  description: Text,
}).check(
  Schema.makeFilter((reference) =>
    reference.mean === Math.round(mean(Object.values(reference.scores)))
      ? undefined
      : "mean is the mean of the 15 scores, rounded to an integer",
  ),
)
/** A reference site, scored on the web rubric. */
export type Reference = typeof Reference.Type

/** A vision's score: the mean of its 15 criterion scores. */
export const visionMean = (vision: VisionScore) =>
  mean(CRITERION_IDS.map((id) => vision.criteria[id].score))

/** A run's score on one criterion: the mean over its five visions (an unrendered one counts 0). */
export const criterionMean = (run: RunScores, id: CriterionId) =>
  mean(run.visions.map((vision) => vision.criteria[id].score))

/**
 * A run's score: the mean of its 15 criterion means, which is the mean of all 75 values. It is
 * computed from the values, so the order of averaging cannot change it. Nothing is rounded here;
 * round when displaying.
 */
export const runMean = (run: RunScores) =>
  mean(run.visions.flatMap((vision) => CRITERION_IDS.map((id) => vision.criteria[id].score)))

const options = { onExcessProperty: "error" } as const

/**
 * Decodes the JSON text of a score file, refusing an unknown field first and then a breach of the
 * domain rules (see {@link Evaluation}).
 */
export const decodeEvaluation = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(Evaluation),
    options,
  )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

/**
 * Decodes the JSON text of a reference file, refusing anything but what {@link REFERENCE_RULE}
 * allows.
 */
export const decodeReference = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(Reference),
    options,
  )(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))

/**
 * How many element notes name each design pattern across the runs of an evaluation, most frequent
 * first: a habit that recurs in several visions or runs is a model's tendency rather than one
 * design's choice.
 *
 * @example
 *   patternCounts(evaluation) // [["cards-everywhere", 6], ["decorative-type", 2]]
 */
export const patternCounts = (evaluation: Evaluation): ReadonlyArray<readonly [string, number]> => {
  const counts = new Map<string, number>()
  for (const run of evaluation.runs)
    for (const vision of run.visions)
      for (const note of vision.elementNotes)
        if (note.pattern !== undefined)
          counts.set(note.pattern, (counts.get(note.pattern) ?? 0) + 1)
  return [...counts].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/** The most stars a person gives one criterion; each star is a fifth of {@link MAX_SCORE}. */
export const MAX_STARS = 5

/**
 * The 0 to 1000 score of a star rating from 0 to 5 in half stars, the quick way a person scores one
 * criterion at a time; undefined for anything that is not such a rating.
 *
 * @example
 *   starsToScore(3.5) // 700
 */
export const starsToScore = (stars: number): number | undefined =>
  Number.isInteger(stars * 2) && stars >= 0 && stars <= MAX_STARS
    ? (stars * MAX_SCORE) / MAX_STARS
    : undefined

/**
 * The star rating, in half stars, closest to a 0 to 1000 score, for showing a judge's or a recorded
 * score on the same stars a person uses.
 *
 * @example
 *   scoreToStars(640) // 3
 */
export const scoreToStars = (score: number): number =>
  Math.round((score / MAX_SCORE) * MAX_STARS * 2) / 2
