import { Effect, Schema } from "effect"

import { type Assignment, settle } from "./assignment.ts"
import { CouncilStep } from "./council.ts"
import {
  BaselineAlreadyRecorded,
  DuplicateRecord,
  IntentHasOpenWork,
  InvalidDraft,
  InvalidTransition,
  NoGoalCriteria,
} from "./errors.ts"
import { BaselineInput, changeGoal, Goal, GoalDraftFields, GoalUpdateFields } from "./goal.ts"
import { IntentId } from "./ids.ts"
import { decodeInput } from "./input.ts"
import { applyListEdit, immutableFields, listEdit, refuseImmutable } from "./list-edit.ts"
import { Revision, Text, TextList, Timestamp } from "./primitives.ts"
import { type Change, findIntent, type Project, requireOpen } from "./project.ts"
import { Parked, Snooze } from "./reminder.ts"
import { Ship } from "./ship.ts"
import { Slug, slugOf } from "./slug.ts"
import { finishSpecialist, type Registry } from "./specialists.ts"

/** Whether an Intent still authorizes work. */
export const IntentState = Schema.Literals(["Open", "Closed"])
/** One Intent state. */
export type IntentState = typeof IntentState.Type

/**
 * The user's accepted task. The revision starts at 1 and moves only on a material change or a
 * reopen, so every Assignment can tell whether it was written against what is still wanted. A
 * closed Intent carries the reason it was closed. The optional goal locks what "better" means for
 * the work; an Intent without one behaves as it always did. The optional status is the one line a
 * resumed session reads first (next action, open pull requests, blockers); each update replaces it
 * whole, so it stays the size of one status however long the work runs. The optional ship timing
 * says when the Intent is meant to ship (a release, a later one, or whenever); it is a plan, not a
 * requirement, so setting it never moves the revision.
 */
export const Intent = Schema.Struct({
  id: IntentId,
  slug: Slug,
  objective: Text,
  requirements: TextList,
  revision: Revision,
  state: IntentState,
  closeReason: Schema.optionalKey(Text),
  status: Schema.optionalKey(Text),
  /**
   * When the Intent is meant to ship: a release version, `future` or `whenever`; absent when
   * unplanned.
   */
  ship: Schema.optionalKey(Ship),
  goal: Schema.optionalKey(Goal),
  /** The user's approved snooze of the end-of-work reminder; absent when there is none. */
  snooze: Schema.optionalKey(Snooze),
  /** The user's approval to leave the Intent open with no reminder until resumed. */
  parked: Schema.optionalKey(Parked),
  /**
   * The council's `opine` steps that helped set direction outside an Assignment, oldest first;
   * absent when none ran, and in records from before the council. Steps are added only by `intent
   * council`.
   */
  council: Schema.optionalKey(Schema.Array(CouncilStep)),
  createdAt: Timestamp,
}).check(
  Schema.makeFilter((intent) =>
    (intent.state === "Closed") === (intent.closeReason !== undefined)
      ? undefined
      : "a closed Intent records why it closed, and an open one does not",
  ),
)
/** An accepted task with its live revision. */
export type Intent = typeof Intent.Type

/** Who creates an Intent and when; the id comes from `newId("intent")`. */
export const IntentDraft = Schema.Struct({
  id: IntentId,
  objective: Text,
  requirements: Schema.optionalKey(TextList),
  ship: Schema.optionalKey(Ship),
  ...GoalDraftFields,
  now: Timestamp,
})
/** A decoded Intent draft. */
export type IntentDraft = typeof IntentDraft.Type

/**
 * A new open Intent at revision 1. The id must not be in use. Criteria and additions become the
 * goal, numbered c1, c2 and so on in the order given (the user's first); an addition needs its
 * `why`. Without criteria or assumptions the Intent has no goal.
 */
export const createIntent = (project: Project, input: IntentDraft) =>
  Effect.gen(function* () {
    const draft = yield* decodeInput(IntentDraft, input)
    if (project.intents.some((existing) => existing.id === draft.id))
      return yield* new DuplicateRecord({ kind: "intent", id: draft.id })
    const goal = yield* changeGoal(draft.id, undefined, draft, true)
    const intent: Intent = {
      id: draft.id,
      slug: slugOf(draft.objective),
      objective: draft.objective,
      requirements: draft.requirements ?? [],
      revision: 1,
      state: "Open",
      ...(draft.ship === undefined ? {} : { ship: draft.ship }),
      ...(goal === undefined ? {} : { goal }),
      createdAt: draft.now,
    }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })

/**
 * The fields of an Intent that never change through an update, with why. An input that carries one
 * is refused with its reason (the id is not here: it only names the Intent to edit).
 */
export const IMMUTABLE_INTENT_FIELDS = {
  slug: "it names the Intent's folder and stays as the first objective made it",
  revision:
    "it moves only with a material update (--material), which makes open work stale, and with a reopen",
  state: "an Intent opens and closes only through intent close and intent reopen",
  closeReason: "the reason is recorded by intent close",
  createdAt: "the creation time is a record of history",
  snooze: "the reminder snooze changes only through intent snooze",
  parked: "parking changes only through intent park and intent resume",
  council: "council steps are added only through intent council",
  goal: "the goal changes through its criteria (--criterion, --addition, --edit-criterion, --remove-criterion) and its assumptions",
  baseline: "the baseline is recorded once per revision by intent baseline",
} as const

/**
 * A change to an open Intent. Only a `material` one moves the revision. `status` replaces the
 * Intent's status, `editStatus` edits single lines of it, and neither is material; `ship` sets the
 * ship timing, or clears it with `null`, and is not material either. Requirements are replaced as a
 * whole by `requirements` or edited item by item by `editRequirements`, never both; assumptions are
 * appended by `assumptions` and edited item by item by `editAssumptions`. The fields in
 * {@link IMMUTABLE_INTENT_FIELDS} are accepted only to be refused with their reason.
 */
export const IntentUpdate = Schema.Struct({
  objective: Schema.optionalKey(Text),
  status: Schema.optionalKey(Text),
  editStatus: Schema.optionalKey(listEdit(Text)),
  ship: Schema.optionalKey(Schema.NullOr(Ship)),
  requirements: Schema.optionalKey(TextList),
  editRequirements: Schema.optionalKey(listEdit(Text)),
  ...GoalUpdateFields,
  editAssumptions: Schema.optionalKey(listEdit(Text)),
  ...immutableFields(IMMUTABLE_INTENT_FIELDS),
  material: Schema.Boolean,
})
/** A decoded Intent update. */
export type IntentUpdate = typeof IntentUpdate.Type

/**
 * Edits an open Intent. A material change bumps the revision, which makes every Assignment written
 * against the old one stale; a wording fix leaves it. The name of its folder does not change. Any
 * change to the goal criteria is material and can clear the baseline ({@link changeGoal}); one that
 * is not marked so is refused, as is editing or removing a user criterion without it. Assumptions
 * are not material: they are appended, removed and replaced one at a time and leave the baseline
 * alone. Requirements are replaced whole or edited one at a time (see {@link applyListEdit}); an
 * edit is applied as a whole or not at all. A field that never changes (see
 * {@link IMMUTABLE_INTENT_FIELDS}) is refused with its reason.
 */
export const updateIntent = (project: Project, intentId: string, input: IntentUpdate) =>
  Effect.gen(function* () {
    const update = yield* decodeInput(IntentUpdate, input)
    yield* refuseImmutable(update, IMMUTABLE_INTENT_FIELDS)
    const current = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    if (update.requirements !== undefined && update.editRequirements !== undefined)
      return yield* new InvalidDraft({
        message:
          "requirements replaces the whole list and editRequirements edits single items: give one of them",
      })
    if (update.status !== undefined && update.editStatus !== undefined)
      return yield* new InvalidDraft({
        message:
          "status replaces the whole status and editStatus edits single lines: give one of them",
      })
    const status =
      update.editStatus === undefined
        ? (update.status ?? current.status)
        : (yield* applyListEdit(
            "status lines",
            current.status?.split("\n") ?? [],
            update.editStatus,
            (text) => text,
          )).join("\n")
    const requirements =
      update.editRequirements === undefined
        ? (update.requirements ?? current.requirements)
        : yield* applyListEdit(
            "requirements",
            current.requirements,
            update.editRequirements,
            (text) => text,
          )
    // The goal appends assumptions to the ones it holds, so an edited list becomes the ones it holds.
    const edited =
      update.editAssumptions === undefined
        ? undefined
        : yield* applyListEdit(
            "assumptions",
            current.goal?.assumptions ?? [],
            update.editAssumptions,
            (text) => text,
          )
    const held =
      current.goal === undefined || edited === undefined
        ? current.goal
        : { ...current.goal, assumptions: edited }
    const goal = yield* changeGoal(
      current.id,
      held,
      {
        ...update,
        assumptions: [
          ...(update.assumptions ?? []),
          ...(current.goal === undefined && edited !== undefined ? edited : []),
        ],
      },
      update.material,
    )
    const ship = update.ship === undefined ? current.ship : (update.ship ?? undefined)
    const { goal: _goal, ship: _ship, status: _status, ...rest } = current
    const intent: Intent = {
      ...rest,
      objective: update.objective ?? current.objective,
      ...(status === undefined || status.trim() === "" ? {} : { status }),
      ...(ship === undefined ? {} : { ship }),
      requirements,
      revision: update.material ? current.revision + 1 : current.revision,
      ...(goal === undefined ? {} : { goal }),
    }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })

/**
 * Records the baseline of an open Intent's goal at its live revision. It is refused without goal
 * criteria, and when one is already recorded at this revision; a new revision allows another.
 */
export const recordBaseline = (
  project: Project,
  intentId: string,
  input: BaselineInput,
  now: string,
) =>
  Effect.gen(function* () {
    const baseline = yield* decodeInput(BaselineInput, input)
    const at = yield* decodeInput(Timestamp, now)
    const current = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    const goal = current.goal
    if (goal === undefined || goal.criteria.length === 0)
      return yield* new NoGoalCriteria({ intentId: current.id })
    if (goal.baseline?.revision === current.revision)
      return yield* new BaselineAlreadyRecorded({
        intentId: current.id,
        revision: current.revision,
      })
    const intent: Intent = {
      ...current,
      goal: { ...goal, baseline: { ...baseline, revision: current.revision, at } },
    }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })

/** Why an Intent closes, and the reason to cancel the work that would otherwise block it. */
export const IntentClosing = Schema.Struct({
  reason: Text,
  /** Cancels Ready and Running Assignments with this reason instead of refusing to close. */
  cancel: Schema.optionalKey(Text),
})
/** A decoded Intent closing. */
export type IntentClosing = typeof IntentClosing.Type

/**
 * Closes an open Intent. It is refused while an Assignment is Running or Succeeded but not
 * accepted, unless `cancel` gives a reason, in which case the Ready and Running Assignments are
 * Cancelled with it and their specialists freed.
 */
export const closeIntent = (
  project: Project,
  registry: Registry,
  intentId: string,
  input: IntentClosing,
  now: string,
) =>
  Effect.gen(function* () {
    const closing = yield* decodeInput(IntentClosing, input)
    yield* decodeInput(Timestamp, now)
    const current = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    const own = project.assignments.filter((row) => row.intentId === current.id)
    const running = own.filter((row) => row.state === "Running").map((row) => row.id)
    const unaccepted = own
      .filter((row) => row.state === "Succeeded" && row.acceptance === undefined)
      .map((row) => row.id)
    if (closing.cancel === undefined && (running.length > 0 || unaccepted.length > 0))
      return yield* new IntentHasOpenWork({ intentId, running, unaccepted })
    const dropped: ReadonlyArray<Assignment> =
      closing.cancel === undefined
        ? []
        : own
            .filter((row) => row.state === "Ready" || row.state === "Running")
            .map((row) => settle(row, "Cancelled", closing.cancel ?? "", now))
    // A closed Intent needs no reminder, so what the user approved for it goes with it, and its
    // status (a next action) describes work that no longer continues.
    const { snooze: _snooze, parked: _parked, status: _status, ...kept } = current
    const intent: Intent = { ...kept, state: "Closed", closeReason: closing.reason }
    return {
      intent,
      intents: [intent],
      assignments: dropped,
      registry: dropped.reduce(
        (kept, row) =>
          row.specialist?.agentId === undefined
            ? kept
            : finishSpecialist(kept, row.specialist.agentId),
        registry,
      ),
    } satisfies Change & { intent: Intent }
  })

/** Reopens a closed Intent at the next revision, so work written before it is stale. */
export const reopenIntent = (project: Project, intentId: string) =>
  Effect.gen(function* () {
    const { closeReason: _reason, ...current } = yield* findIntent(project, intentId)
    if (current.state !== "Closed")
      return yield* new InvalidTransition({ id: intentId, state: current.state, action: "reopen" })
    const intent: Intent = { ...current, state: "Open", revision: current.revision + 1 }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })
