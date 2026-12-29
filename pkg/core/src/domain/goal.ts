import { Effect, Schema, SchemaGetter } from "effect"

import {
  AdditionWithoutWhy,
  CriteriaChangeNotMaterial,
  CriterionLocked,
  InvalidDraft,
  UnknownCriterion,
} from "./errors.ts"
import { normalizedKey } from "./key.ts"
import { Revision, Text, TextList, Timestamp } from "./primitives.ts"

/** The id of a goal criterion: `c1`, `c2`, and so on in the order they were first assigned. */
export const CriterionId = Schema.String.check(Schema.isPattern(/^c[1-9]\d*$/))
/** One goal criterion id. */
export type CriterionId = typeof CriterionId.Type

/** How a goal criterion is judged: a number, a pass or fail check, a rubric, or an observation. */
export const CriterionKind = Schema.Literals(["metric", "check", "rubric", "observation"])
/** One goal criterion kind. */
export type CriterionKind = typeof CriterionKind.Type

/** Why an addition is in the goal: a check the user's words imply, or a guardrail against harm. */
export const AdditionWhy = Schema.Literals(["checkable", "guardrail"])
/** One reason an addition is in the goal. */
export type AdditionWhy = typeof AdditionWhy.Type

/**
 * One criterion of an Intent's goal. A `user` criterion is the user's own; an `addition` is one the
 * root added and must say why (`why` is present exactly when the source is `addition`). `target` is
 * its goal that has to be met, and `stretch` the one tried for once the target is met.
 */
export const GoalCriterion = Schema.Struct({
  id: CriterionId,
  text: Text,
  source: Schema.Literals(["user", "addition"]),
  why: Schema.optionalKey(AdditionWhy),
  kind: CriterionKind,
  target: Schema.optionalKey(Text),
  stretch: Schema.optionalKey(Text),
}).check(
  Schema.makeFilter((criterion) =>
    (criterion.source === "addition") === (criterion.why !== undefined)
      ? undefined
      : "an addition says why it was added, and a user criterion does not",
  ),
  Schema.makeFilter((criterion) =>
    criterion.stretch === undefined || criterion.target !== undefined
      ? undefined
      : "a stretch goes with a target",
  ),
)
/** One goal criterion. */
export type GoalCriterion = typeof GoalCriterion.Type

/** A criterion as a record holds it: up to 0.5.1 the target was called `threshold`. */
const StoredCriterion = Schema.Struct({
  ...GoalCriterion.fields,
  threshold: Schema.optionalKey(Text),
}).pipe(
  Schema.decodeTo(GoalCriterion, {
    decode: SchemaGetter.transform(({ threshold, stretch, ...criterion }) => ({
      ...(threshold === undefined ? {} : { target: threshold }),
      ...criterion,
      ...(stretch === undefined ? {} : { stretch }),
    })),
    encode: SchemaGetter.transform((criterion) => criterion),
  }),
)

/** Where the work stood before it began, recorded once per revision against the criteria. */
export const Baseline = Schema.Struct({
  summary: Text,
  /** A path or label that shows how the baseline was measured. */
  evidence: Text,
  sha: Schema.optionalKey(Text),
  /** The Intent revision it was recorded at. */
  revision: Revision,
  at: Timestamp,
})
/** A recorded baseline. */
export type Baseline = typeof Baseline.Type

/**
 * The locked definition of "better" for an Intent. `issued` counts the criterion ids ever assigned,
 * so an id is never reused after its criterion is removed.
 */
export const Goal = Schema.Struct({
  criteria: Schema.Array(StoredCriterion),
  issued: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  assumptions: TextList,
  baseline: Schema.optionalKey(Baseline),
}).check(
  Schema.makeFilter((goal) => {
    const numbers = goal.criteria.map((criterion) => Number(criterion.id.slice(1)))
    if (new Set(numbers).size !== numbers.length) return "goal criteria have distinct ids"
    if (numbers.some((number) => number > goal.issued))
      return "a goal criterion id is within the ids issued"
    return undefined
  }),
)
/** An Intent's goal. */
export type Goal = typeof Goal.Type

/** A goal criterion as given: the user's own, with how it is judged. */
export const CriterionInput = Schema.Struct({
  text: Text,
  kind: Schema.optionalKey(CriterionKind),
  target: Schema.optionalKey(Text),
  stretch: Schema.optionalKey(Text),
})
/** A decoded user criterion input. */
export type CriterionInput = typeof CriterionInput.Type

/** A criterion the root adds; the domain refuses one without its `why`. */
export const AdditionInput = Schema.Struct({
  ...CriterionInput.fields,
  why: Schema.optionalKey(AdditionWhy),
})
/** A decoded addition input. */
export type AdditionInput = typeof AdditionInput.Type

/**
 * What a run asks for once its baseline is known: a target for each criterion but the yes/no
 * checks, and a stretch beside it while `stretched` (`intents.requireStretch`). Undefined when
 * every goal is there. `goals_to_set` in `pkg/state/goal_change.blood` says the same.
 */
export const goalsToSet = (goal: Goal | undefined, stretched: boolean): string | undefined => {
  const open = (goal?.criteria ?? []).filter(
    ({ kind, target, stretch }) =>
      kind !== "check" && (target === undefined || (stretched && stretch === undefined)),
  )
  const [first] = open
  if (first === undefined) return undefined
  const ids = open.map(({ id }) => id).join(", ")
  const marker = `${first.id}=[${first.kind}|<target>`
  const set = "with `holyagent-cli intent update --material --edit-criterion"
  return stretched
    ? `set a target and a stretch on ${ids} ${set} '${marker}|<stretch>]'\`: the target a clear, realistic gain worth the work, the stretch further on the same measure and scope.`
    : `set a target on ${ids} ${set} '${marker}]'\`: a clear, realistic gain worth the work.`
}

/** A change to one criterion, which at least one of `text`, `kind`, `target` and `stretch` carries. */
export const CriterionEdit = Schema.Struct({
  id: CriterionId,
  text: Schema.optionalKey(Text),
  kind: Schema.optionalKey(CriterionKind),
  target: Schema.optionalKey(Text),
  stretch: Schema.optionalKey(Text),
})
/** A decoded criterion edit. */
export type CriterionEdit = typeof CriterionEdit.Type

/** The goal fields an Intent draft carries. */
export const GoalDraftFields = {
  criteria: Schema.optionalKey(Schema.Array(CriterionInput)),
  additions: Schema.optionalKey(Schema.Array(AdditionInput)),
  assumptions: Schema.optionalKey(TextList),
} as const

/** The goal fields an Intent update carries; assumptions are appended, never replaced. */
export const GoalUpdateFields = {
  ...GoalDraftFields,
  editCriteria: Schema.optionalKey(Schema.Array(CriterionEdit)),
  removeCriteria: Schema.optionalKey(Schema.Array(CriterionId)),
} as const

/** The baseline a root records for the live revision. */
export const BaselineInput = Schema.Struct({
  summary: Text,
  evidence: Text,
  sha: Schema.optionalKey(Text),
})
/** A decoded baseline input. */
export type BaselineInput = typeof BaselineInput.Type

/** The criterion a new one is built from: the user's own, or an addition with its reason. */
const criterionOf = (
  id: string,
  input: AdditionInput,
  source: "user" | "addition",
): GoalCriterion => ({
  id,
  text: input.text,
  source,
  ...(source === "addition" && input.why !== undefined ? { why: input.why } : {}),
  kind: input.kind ?? "check",
  ...(input.target === undefined ? {} : { target: input.target }),
  ...(input.stretch === undefined ? {} : { stretch: input.stretch }),
})

/** What a goal change asks for, as decoded from a draft or an update. */
export interface GoalChange {
  readonly criteria?: ReadonlyArray<CriterionInput> | undefined
  readonly additions?: ReadonlyArray<AdditionInput> | undefined
  readonly assumptions?: ReadonlyArray<string> | undefined
  readonly editCriteria?: ReadonlyArray<CriterionEdit> | undefined
  readonly removeCriteria?: ReadonlyArray<string> | undefined
}

/**
 * Applies a goal change to an Intent's goal (absent for an Intent without one) and returns the new
 * goal, or undefined when the Intent still has none. Ids go to new criteria in order and are never
 * reused. Any change to the criteria is material and must be marked so. The baseline goes with what
 * it measured: a criterion whose text or kind changes, or the removal of all of them, clears it,
 * and a new criterion, a removed one or another target leaves it. Editing or removing a user
 * criterion without `material` is refused with its own error. Assumptions are appended and leave
 * the baseline alone. The result and the refusals are the same for a draft (`material` true, no
 * goal yet) and an update.
 */
export const changeGoal = (
  intentId: string,
  current: Goal | undefined,
  change: GoalChange,
  material: boolean,
) =>
  Effect.gen(function* () {
    const additions = change.additions ?? []
    for (const addition of additions)
      if (addition.why === undefined) return yield* new AdditionWithoutWhy({ text: addition.text })
    const existing = current?.criteria ?? []
    const edits = change.editCriteria ?? []
    const removals = change.removeCriteria ?? []
    const known = existing.map((criterion) => criterion.id)
    const unknown = [...edits.map(({ id }) => id), ...removals].filter((id) => !known.includes(id))
    if (unknown.length > 0) return yield* new UnknownCriterion({ intentId, ids: unknown, known })
    const touched = [...edits.map(({ id }) => id), ...removals]
    const repeated = touched.find((id, index) => touched.indexOf(id) !== index)
    if (repeated !== undefined)
      return yield* new InvalidDraft({
        message: `Criterion ${repeated} is edited or removed more than once`,
      })
    const idle = edits.find((edit) => {
      const criterion = existing.find(({ id }) => id === edit.id)
      return (
        (edit.text === undefined || edit.text === criterion?.text) &&
        (edit.kind === undefined || edit.kind === criterion?.kind) &&
        (edit.target === undefined || edit.target === criterion?.target) &&
        (edit.stretch === undefined || edit.stretch === criterion?.stretch)
      )
    })
    if (idle !== undefined)
      return yield* new InvalidDraft({
        message: `The edit of criterion ${idle.id} changes nothing: give a text, kind, target or stretch that differs from its own`,
      })
    const added = [...(change.criteria ?? []), ...additions]
    const changesCriteria = added.length + edits.length + removals.length > 0
    if (changesCriteria && !material) {
      const locked = [
        ...edits.map(({ id }) => ({ id, action: "edit" as const })),
        ...removals.map((id) => ({ id, action: "remove" as const })),
      ].find(({ id }) => existing.find((criterion) => criterion.id === id)?.source === "user")
      if (locked !== undefined) return yield* new CriterionLocked(locked)
      return yield* new CriteriaChangeNotMaterial()
    }
    const assumptions = [...(current?.assumptions ?? []), ...(change.assumptions ?? [])]
    if (!changesCriteria && current === undefined && assumptions.length === 0) return undefined
    let issued = current?.issued ?? 0
    const kept = existing
      .filter((criterion) => !removals.includes(criterion.id))
      .map((criterion) => {
        const edit = edits.find(({ id }) => id === criterion.id)
        return edit === undefined
          ? criterion
          : {
              ...criterion,
              text: edit.text ?? criterion.text,
              kind: edit.kind ?? criterion.kind,
              ...(edit.target === undefined ? {} : { target: edit.target }),
              ...(edit.stretch === undefined ? {} : { stretch: edit.stretch }),
            }
      })
    const created = [
      ...(change.criteria ?? []).map((input): GoalCriterion => {
        issued += 1
        return criterionOf(`c${issued}`, input, "user")
      }),
      ...additions.map((input): GoalCriterion => {
        issued += 1
        return criterionOf(`c${issued}`, input, "addition")
      }),
    ]
    const criteria = [...kept, ...created]
    const loose = criteria.find(
      ({ target, stretch }) => stretch !== undefined && target === undefined,
    )
    if (loose !== undefined)
      return yield* new InvalidDraft({
        message: `Criterion ${loose.id} has a stretch and no target: give the target, which has to be met first`,
      })
    const texts = criteria.map((criterion) => criterion.text)
    const keys = texts.map(normalizedKey)
    const repeatedText = texts.find((_, index) => keys.indexOf(keys[index] ?? "") !== index)
    if (repeatedText !== undefined)
      return yield* new InvalidDraft({ message: `Duplicate goal criterion: ${repeatedText}` })
    const measured =
      kept.length > 0 &&
      kept.every((criterion) => {
        const before = existing.find(({ id }) => id === criterion.id)
        return criterion.text === before?.text && criterion.kind === before.kind
      })
    return {
      criteria,
      issued,
      assumptions,
      ...(current?.baseline === undefined || !(measured || !changesCriteria)
        ? {}
        : { baseline: current.baseline }),
    } satisfies Goal
  })
