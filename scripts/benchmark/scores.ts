import { Effect, Schema } from "effect"

import { RecordInvalid } from "./errors.ts"
import { CRITERION_IDS, MAX_SCORE, WEB_RUBRIC } from "./rubrics/web-v1.ts"
import { FIRST_VIEW_WIDTH, VISION_COUNT, WIDTHS } from "./schema.ts"
import { RUBRICS, rubricsOf, TYPES, typeSpec } from "./types/registry.ts"

const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const Text = Schema.String.check(Schema.isNonEmpty())

const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** The mean of the scores that exist: `undefined` entries are skipped, and `undefined` when none is. */
const meanOf = (values: ReadonlyArray<number | undefined>): number | undefined => {
  const present = values.filter((value) => value !== undefined)
  return present.length === 0 ? undefined : mean(present)
}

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
 * The five groups a judge scores, each spanning some of the 15 criteria: a vision is judged on its
 * look, layout, adaptation, feel and fit to the brief, not on fifteen separate lines. A person
 * scores the four that need no brief ({@link HUMAN_GROUPS}), since the site does not show them it.
 * A judge's `*-v1` rubric scored the criteria themselves. The ids differ from the labels where a
 * criterion shares the name (`arrangement` is the Layout group, `layout` the criterion), so a
 * stored score names one or the other. `packages/designbench-app/src/ shared/groups.ts` words each
 * group's description, and a test keeps the two lists equal.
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
  { id: "brief", label: "Brief", criteria: ["brief-fit", "distinctness"], judgeOnly: true },
] as const

/** The ids of {@link GROUPS}, in the order a judge scores them. */
export const GROUP_IDS = GROUPS.map((group) => group.id)

/**
 * The groups a person scores, in order: {@link GROUPS} without the ones only the judge scores
 * (`judgeOnly`), whose criteria need the brief.
 */
export const HUMAN_GROUPS = GROUPS.filter(
  (group): group is Exclude<(typeof GROUPS)[number], { readonly judgeOnly: true }> =>
    !("judgeOnly" in group),
)

/** The ids of {@link HUMAN_GROUPS}, in the order a person scores them. */
export const HUMAN_GROUP_IDS = HUMAN_GROUPS.map((group) => group.id)

/** The criteria a person's file scores: those of {@link HUMAN_GROUPS}. */
export const HUMAN_CRITERION_IDS = HUMAN_GROUPS.flatMap((group) => group.criteria)

/** The id of a criterion group. */
export const GroupId = Schema.Literals(GROUP_IDS)
/** The id of a criterion group. */
export type GroupId = typeof GroupId.Type

/** The id of a group a person scores. */
export const HumanGroupId = Schema.Literals(HUMAN_GROUP_IDS)
/** The id of a group a person scores. */
export type HumanGroupId = typeof HumanGroupId.Type

/** The id of a criterion a person's file scores. */
export const HumanCriterionId = Schema.Literals(HUMAN_CRITERION_IDS)
/** The id of a criterion a person's file scores. */
export type HumanCriterionId = typeof HumanCriterionId.Type

/** What a person's note names in place of a group: it counts for every group of its vision. */
export const ALL_GROUPS = "all"

/** How a vision compares with the other condition's vision of the same number, in one group. */
export const VERSUS = ["worse", "equal", "better"] as const

/** A mark of how a vision compares with the baseline's. */
export const Versus = Schema.Literals(VERSUS)
/** A mark of how a vision compares with the baseline's. */
export type Versus = typeof Versus.Type

/**
 * The group a criterion or a group id belongs to, or `undefined` for anything else, such as a
 * person's note, which counts for every group.
 */
export const groupOf = (id: string): GroupId | undefined =>
  GROUPS.find((group) => group.id === id || (group.criteria as ReadonlyArray<string>).includes(id))
    ?.id

/** The group each criterion is in. */
const GROUP_OF = Object.fromEntries(
  GROUPS.flatMap((group) => group.criteria.map((id) => [id, group.id] as const)),
) as Readonly<Record<CriterionId, GroupId>>

/** One group's score for one vision and how it compares with the baseline's vision. */
export const GroupScore = Schema.Struct({ score: Score, versus: Versus })
/** One group's score for one vision. */
export type GroupScore = typeof GroupScore.Type

const Evidence = Schema.String.check(
  Schema.makeFilter((note) => (/[\r\n]/.test(note) ? "evidence is one line" : undefined)),
)

/** One criterion's score for one vision, with the line of evidence behind it. */
export const CriterionScore = Schema.Struct({ score: Score, note: Evidence })
/** One criterion's score for one vision. */
export type CriterionScore = typeof CriterionScore.Type

/**
 * One group's score for one vision by a judge that scores by group (the `*-v2` rubrics), with the
 * line of evidence behind it.
 */
export const JudgedGroup = Schema.Struct({ score: Score, note: Evidence })
/** One group's score for one vision by a judge. */
export type JudgedGroup = typeof JudgedGroup.Type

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
 * or its line on one criterion (on one group, for a judge that scored by group), and optionally the
 * exact passage the evaluator selected in it.
 */
export const Reply = Schema.Struct({
  evaluator: Name,
  noteId: Schema.optionalKey(Name),
  criterion: Schema.optionalKey(Schema.Literals([...CRITERION_IDS, ...GROUP_IDS])),
  quote: Schema.optionalKey(Text),
}).check(
  Schema.makeFilter((reply) =>
    reply.noteId === undefined && reply.criterion === undefined
      ? "a reply names the point it answers (noteId) or the criterion or group line (criterion)"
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
  // A criterion or a group of the rubric; a person's note counts for every group of the vision
  // (older ones name the group they were made under).
  criterion: Schema.Literals([...CRITERION_IDS, ...GROUP_IDS, ALL_GROUPS]),
  note: Text,
  // A captured width, or the judge's unscrolled desktop first view.
  widths: Schema.optionalKey(
    Schema.Array(Schema.Literals([...WIDTHS, FIRST_VIEW_WIDTH])).check(Schema.isMinLength(1)),
  ),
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

const VisionNumber = Schema.Number.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: VISION_COUNT }),
)

const ElementNotes = Schema.Array(ElementNote).check(
  Schema.makeFilter((notes) => {
    const ids = notes.flatMap((note) => (note.id === undefined ? [] : [note.id]))
    return new Set(ids).size === ids.length ? undefined : "a note id is used once in its vision"
  }),
)

/**
 * One vision scored on each of the 15 criteria, with the notes about its elements: what every
 * `*-v1` rubric asks of a judge, and the form of a person's file.
 */
export const VisionByCriteria = Schema.Struct({
  vision: VisionNumber,
  criteria: Schema.Record(CriterionId, CriterionScore),
  // What a person scored, when they scored by group: each criterion above then carries the score
  // of its group, so every mean over the 15 criteria still reads the same file.
  groups: Schema.optionalKey(Schema.Record(GroupId, GroupScore)),
  elementNotes: ElementNotes,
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
/** One vision scored on each of the 15 criteria. */
export type VisionByCriteria = typeof VisionByCriteria.Type

/**
 * One vision a person scored on the four groups they see, with the notes about its elements: the
 * form of a person's file now. It has no criterion of the Brief group (brief fit, distinctness) and
 * no group of it, because a person is not shown the brief; each criterion it has carries the score
 * of its group. An older person's file with all five groups is a {@link VisionByCriteria}.
 */
export const VisionByPerson = Schema.Struct({
  vision: VisionNumber,
  criteria: Schema.Record(HumanCriterionId, CriterionScore),
  groups: Schema.Record(HumanGroupId, GroupScore),
  elementNotes: ElementNotes,
}).check(
  Schema.makeFilter((vision) =>
    HUMAN_GROUPS.every((group) =>
      group.criteria.every((id) => vision.criteria[id].score === vision.groups[group.id].score),
    )
      ? undefined
      : "each criterion carries the score of its group",
  ),
)
/** One vision a person scored on the four groups they see. */
export type VisionByPerson = typeof VisionByPerson.Type

/**
 * One vision a judge scored on each of the five groups, with a line of evidence for each and the
 * notes about its elements: what every `*-v2` rubric asks of a judge. It holds no criteria; read
 * its score on one through {@link criterionScore}.
 */
export const VisionByGroups = Schema.Struct({
  vision: VisionNumber,
  groups: Schema.Record(GroupId, JudgedGroup),
  elementNotes: ElementNotes,
})
/** One vision a judge scored on each of the five groups. */
export type VisionByGroups = typeof VisionByGroups.Type

/**
 * One vision of a run, scored by criterion, by a person on the four groups they see, or, by a judge
 * on a `*-v2` rubric, by group.
 */
export const VisionScore = Schema.Union([VisionByCriteria, VisionByPerson, VisionByGroups])
/** One vision of a run. */
export type VisionScore = typeof VisionScore.Type

/**
 * What one evaluator scored for one run: exactly five visions, numbered 1 to 5 once each, each
 * scored on all 15 criteria, on the 13 a person's file has, or on all five groups. A vision that
 * did not render is listed and scores 0, so the denominator of every mean is always five.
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

/** The judge kit a judge was run with: the commit of this repository whose `judge-kit.ts` ran. */
export const JudgeKit = Schema.Struct({
  commit: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)),
})
/** The judge kit a judge was run with. */
export type JudgeKit = typeof JudgeKit.Type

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
  /**
   * The rubric of that type: its current one (`web-v2` for web, `tui-v2` for the terminal), or one
   * of the earlier versions a recorded round was judged on (`web-v1`, `tui-v1`).
   */
  rubric: Schema.Literals(RUBRICS),
  evaluator: Schema.Struct({
    kind: Schema.Literals(EVALUATOR_KINDS),
    id: Name,
    blind: Schema.optionalKey(Schema.Boolean),
  }),
  blinding: Schema.optionalKey(Schema.Record(Name, Name)),
  derivedFrom: Schema.optionalKey(Text),
  /** The judge kit the scores were made with, stamped when the round is exported. */
  judgeKit: Schema.optionalKey(JudgeKit),
  runs: Schema.Array(RunScores).check(Schema.isMinLength(1)),
}).check(
  Schema.makeFilter((evaluation) => {
    const rubrics = rubricsOf(typeSpec(evaluation.category))
    const rubric = rubrics.find((candidate) => candidate.version === evaluation.rubric)
    if (rubric === undefined)
      return `a ${evaluation.category} evaluation is scored on the ${rubrics.map(({ version }) => version).join(" or ")} rubric`
    const runIds = evaluation.runs.map((run) => run.runId)
    if (new Set(runIds).size !== runIds.length) return "a run is listed once"
    if (evaluation.blinding !== undefined) {
      const behind = Object.values(evaluation.blinding).toSorted()
      if (behind.join() !== runIds.toSorted().join())
        return "blinding names each listed run once and no other"
    }
    const { kind } = evaluation.evaluator
    const visions = evaluation.runs.flatMap((run) => run.visions)
    // A person's groups sit beside their criteria and carry a mark against the baseline.
    if (kind !== "human" && visions.some((vision) => !isByGroup(vision) && vision.groups))
      return "only a person marks groups against a baseline: a judge and a rule give criteria or groups alone"
    if (kind !== "human" && visions.some(lacksBrief))
      return "only a person's file leaves out the brief group: a judge and a rule score all 15 criteria"
    if (
      kind !== "human" &&
      visions.some((vision) => vision.elementNotes.some((note) => note.criterion === ALL_GROUPS))
    )
      return "only a person's note counts for every group: a judge and a rule name one"
    const byGroup = visions.filter(isByGroup).length
    if (byGroup > 0 && kind !== "judge") return "only a judge scores by group alone"
    if (kind === "judge" && byGroup !== (rubric.scoredBy === "group" ? visions.length : 0))
      return `a judge scores the ${rubric.version} rubric by ${rubric.scoredBy}`
    if (
      kind !== "human" &&
      visions.some((vision) =>
        isByGroup(vision)
          ? GROUP_IDS.some((id) => vision.groups[id].note.trim() === "")
          : CRITERION_IDS.some((id) => ownScore(vision, id)?.note.trim() === ""),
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

/** Whether a vision was scored by group alone, with no score of its own on a criterion. */
export const isByGroup = (vision: VisionScore): vision is VisionByGroups => !("criteria" in vision)

/** Whether a vision is a person's, without the criteria of the group only the judge scores. */
export const lacksBrief = (vision: VisionScore): vision is VisionByPerson =>
  !isByGroup(vision) && !CRITERION_IDS.every((id) => id in vision.criteria)

/** A vision's own score on a criterion: none for a vision scored by group or one without the Brief. */
const ownScore = (
  vision: VisionByCriteria | VisionByPerson,
  id: CriterionId,
): CriterionScore | undefined => {
  const criteria: Partial<Record<CriterionId, CriterionScore>> = vision.criteria
  return criteria[id]
}

/**
 * A vision's score on one criterion. A vision scored by group has none of its own: the score of the
 * group the criterion is in stands for it, as a person's file does, so every mean over the criteria
 * reads both forms. A person's file has none for the criteria of the Brief group, which only the
 * judge scores: `undefined`, which a mean skips and never counts as 0.
 */
export const criterionScore = (vision: VisionScore, id: CriterionId): number | undefined =>
  isByGroup(vision) ? vision.groups[GROUP_OF[id]].score : ownScore(vision, id)?.score

/**
 * A vision's score on one group: the group's own when it was scored by group, else the mean of the
 * scores of the criteria in it, which is how a file of fifteen criteria reads by group; `undefined`
 * for the Brief group of a person's file.
 */
export const visionGroupScore = (vision: VisionScore, id: GroupId): number | undefined => {
  if (isByGroup(vision)) return vision.groups[id].score
  return meanOf(
    CRITERION_IDS.filter((criterion) => GROUP_OF[criterion] === id).map((criterion) =>
      criterionScore(vision, criterion),
    ),
  )
}

/** The scores a vision has on the 15 criteria; a person's file has 13. */
const criterionScores = (vision: VisionScore): Array<number> =>
  CRITERION_IDS.flatMap((id) => criterionScore(vision, id) ?? [])

/** A vision's score: the mean of its criterion scores, the 13 a person's file has or all 15. */
export const visionMean = (vision: VisionScore) => mean(criterionScores(vision))

/**
 * A run's score on one criterion: the mean over its five visions (an unrendered one counts 0);
 * `undefined` when the run has none, as a person's file has none for the Brief group's criteria.
 */
export const criterionMean = (run: RunScores, id: CriterionId) =>
  meanOf(run.visions.map((vision) => criterionScore(vision, id)))

/** A run's score on one group: the mean over its five visions of {@link visionGroupScore}. */
export const groupMean = (run: RunScores, id: GroupId) =>
  meanOf(run.visions.map((vision) => visionGroupScore(vision, id)))

/**
 * A run's score: the mean of its criterion scores over its five visions. It is computed from the
 * values, so the order of averaging cannot change it, and a run scored by group counts each group
 * once for each criterion in it, so the same formula serves every rubric version. A person's file
 * has no score on the criteria of the Brief group, so the mean skips them (it is over 65 values,
 * not 75). Nothing is rounded here; round when displaying.
 */
export const runMean = (run: RunScores) => mean(run.visions.flatMap(criterionScores))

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
 * The text of a `judge/scores.json` with the judge kit it was made with written in: the same text
 * when it names a kit already, and a refusal when it is not a valid evaluation.
 */
export const stampJudgeKit = (path: string, text: string, kit: JudgeKit) =>
  decodeEvaluation(path, text).pipe(
    Effect.map((evaluation) =>
      evaluation.judgeKit === undefined
        ? `${JSON.stringify({ ...JSON.parse(text), judgeKit: kit }, null, 2)}\n`
        : text,
    ),
  )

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
