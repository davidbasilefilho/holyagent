import { isAbsolute } from "node:path"

import { Effect, Schema, SchemaGetter } from "effect"

import { withAim } from "./aim.ts"
import { CouncilStep } from "./council.ts"
import {
  DuplicateRecord,
  InvalidDraft,
  InvalidPath,
  InvalidTransition,
  MissingOwnership,
  UnknownCriterion,
  UnknownRecord,
} from "./errors.ts"
import { CriterionId } from "./goal.ts"
import { AgentId, AssignmentId, IntentId } from "./ids.ts"
import { decodeInput } from "./input.ts"
import { claudeLaunchCheck, launchedFields, ranOn } from "./launch.ts"
import { applyListEdit, immutableFields, listEdit, refuseImmutable } from "./list-edit.ts"
import { OwnershipPath, OwnershipPathInput, ownershipProblem } from "./paths.ts"
import { Revision, Text, TextList, Timestamp } from "./primitives.ts"
import {
  type Change,
  findAssignment,
  findIntent,
  type Project,
  requireLive,
  requireOpen,
} from "./project.ts"
import { Snooze } from "./reminder.ts"
import { AssignmentRole, roleOf, roleText, UNKNOWN } from "./role.ts"
import {
  AgentKind,
  IntendedLaunch,
  isWriter,
  caseInsensitive,
  RoleTask,
  RoleTaskName,
  RecordedTier,
} from "./route.ts"
import { Slug, slugOf } from "./slug.ts"
import { AgentUsage } from "./usage.ts"

/** What a mergeability check looks at. */
export const Dimension = Schema.Literals([
  "behavior",
  "regressions",
  "tests",
  "scope",
  "style",
  "repo-standards",
])
/** One mergeability dimension. */
export type Dimension = typeof Dimension.Type

/** One acceptance criterion of the mergeability rubric. A blocking criterion must be supported. */
export const Criterion = Schema.Struct({
  text: Text,
  blocking: Schema.Boolean,
  dimension: Dimension,
})
/** One acceptance criterion. */
export type Criterion = typeof Criterion.Type

/**
 * A {@link Criterion} as it is given in a draft or an edit: its text alone, which makes a blocking
 * criterion of behavior, or the whole object, its dimension in any case, so `Behavior` is
 * `behavior`. Stored records keep the strict {@link Criterion}.
 */
export const CriterionInput = Schema.Union([
  Text.pipe(
    Schema.decodeTo(Criterion, {
      decode: SchemaGetter.transform((text: string) => ({
        text,
        blocking: true,
        dimension: "behavior" as const,
      })),
      encode: SchemaGetter.transform(({ text }: typeof Criterion.Encoded) => text),
    }),
  ),
  Schema.Struct({ ...Criterion.fields, dimension: caseInsensitive(Dimension, "Dimension") }),
]).annotate({
  message: `Expected a criterion: "<what must hold>", or {"text": "<what must hold>", "blocking": true, "dimension": "behavior"} (dimensions: ${Dimension.literals.join(", ")})`,
})

/** The root's review of one Succeeded Assignment, with the support it found for each check. */
export const Acceptance = Schema.Struct({
  /** The live Intent revision it was accepted at. */
  revision: Revision,
  /** The revision the work was done at, when it was carried forward to a later one. */
  carriedFrom: Schema.optionalKey(Revision),
  rationale: Text,
  criteria: Schema.Array(Schema.Struct({ criterion: Text, support: Text })),
  evidence: Schema.Array(Schema.Struct({ label: Text, support: Text })),
  /** The goal criteria (by id) it supported, with the support found; absent when it served none. */
  goal: Schema.optionalKey(Schema.Array(Schema.Struct({ criterion: CriterionId, support: Text }))),
})
/** An acceptance record. */
export type Acceptance = typeof Acceptance.Type

/**
 * The specialist an Assignment runs on. The agent id is known once the launch is recorded. Direct
 * work, which the root does itself, has none: `direct` marks it, and `model` and `effort` are the
 * route's pins, not a launch. A recorded launch holds what it really ran as: its `model` (opus
 * included) and `effort`, and the `tier` and `kind` of its base agent, next to the `dispatchedTier`
 * the dispatch printed and the reason for a launch above it. A record from before launches were
 * kept this way, and a launch recorded without its agent type, has no tier or kind, which reads as
 * unknown. A launch on Pi or Codex names its `host`, and its `model` and `effort` are that host's
 * own, absent when not known (see {@link launchedFields}); read them through {@link ranOn}, since an
 * older record of those hosts holds the Claude alias.
 */
export const Specialist = Schema.Struct({
  agentId: Schema.optionalKey(AgentId),
  direct: Schema.optionalKey(Schema.Literal(true)),
  ...launchedFields,
  /** The tier of the base agent the launch ran as; absent when unknown. */
  tier: Schema.optionalKey(RecordedTier),
  /** The kind of the base agent the launch ran as; absent when unknown. */
  kind: Schema.optionalKey(AgentKind),
  /**
   * The tier of the agent `assignment dispatch` printed, kept beside the launched `tier` so a
   * launch above it shows; absent in a record from before it was kept.
   */
  dispatchedTier: Schema.optionalKey(RecordedTier),
  /** Why the launch moves above the dispatched tier, recorded by `assignment raise`. */
  raiseReason: Schema.optionalKey(Text),
  /** The requested route is not an observed host model. */
  intendedLaunch: Schema.optionalKey(IntendedLaunch),
  startedAt: Timestamp,
  finishedAt: Schema.optionalKey(Timestamp),
  /**
   * The work tree it was dispatched from: its key, followed by `@` and its top folder when that is
   * known (see `workTreeValue`). The ownership of paths is exclusive within a work tree only, since
   * two work trees hold separate copies of the files; an Assignment dispatched without one (an
   * older record) counts for every work tree. It is kept in the clone's local files.
   */
  workTree: Schema.optionalKey(Text),
}).check(claudeLaunchCheck)
/** A bound specialist. */
export type Specialist = typeof Specialist.Type

/** Lifecycle of an Assignment. Succeeded means executed; acceptance is a separate record. */
export const AssignmentState = Schema.Literals([
  "Ready",
  "Running",
  "Succeeded",
  "Failed",
  "Cancelled",
])
/** One Assignment state. */
export type AssignmentState = typeof AssignmentState.Type

/** An explicitly requested local filesystem resource outside the repository worktrees. */
export const OperationalResource = Schema.Struct({
  kind: Schema.Literal("local-path"),
  target: Text,
})
/** An operational resource claim supplied by the caller, without host identity. */
export type OperationalResource = typeof OperationalResource.Type

/** What the root provides to plan an Assignment. */
export const AssignmentDraft = Schema.Struct({
  intentId: IntentId,
  intentRevision: Revision,
  roleTask: RoleTaskName,
  /**
   * The role the agent will have, in the root's own words: `security reviewer for the setup undo
   * paths` (see {@link roleOf}). Absent, the role is derived from the role task.
   */
  role: Schema.optionalKey(Text),
  objective: Text,
  /** How many minutes the work should take (see {@link withAim}). */
  minutes: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
  scope: TextList.pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  constraints: TextList.pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  criteria: Schema.NonEmptyArray(CriterionInput),
  evidence: TextList.pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  // Checked by createAssignment, which names the offending path.
  ownershipPaths: Schema.Array(OwnershipPathInput).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
  ),
  operationalResources: Schema.optionalKey(Schema.Array(OperationalResource)),
  dependencies: Schema.Array(AssignmentId).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  independentFrom: Schema.Array(AssignmentId).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
  ),
  followUpOf: Schema.optionalKey(AssignmentId),
  /** The goal criteria of the Intent (by id) this Assignment serves; acceptance must support each. */
  serves: Schema.optionalKey(Schema.Array(CriterionId)),
  /**
   * Whether the Assignment carries the screen capability: its specialist gets the computer-use,
   * browser-use and T3 preview tools, and under Codex runs on GPT-6.3 Astra at medium or above.
   * Absent for an Assignment that does not.
   */
  screen: Schema.optionalKey(Schema.Boolean),
})
/** A decoded Assignment draft. */
export type AssignmentDraft = typeof AssignmentDraft.Type

const fields = {
  id: AssignmentId,
  intentId: IntentId,
  intentRevision: Revision,
  roleTask: RoleTask,
  /** The role the agent has, stated by the root or derived; absent in a record made before roles. */
  role: Schema.optionalKey(AssignmentRole),
  slug: Slug,
  objective: Text,
  state: AssignmentState,
  scope: TextList,
  constraints: TextList,
  criteria: Schema.NonEmptyArray(Criterion),
  evidence: TextList,
  ownershipPaths: Schema.Array(OwnershipPath),
  operationalResources: Schema.optionalKey(Schema.Array(OperationalResource)),
  dependencies: Schema.Array(AssignmentId),
  independentFrom: Schema.Array(AssignmentId),
  followUpOf: Schema.optionalKey(AssignmentId),
  serves: Schema.optionalKey(Schema.Array(CriterionId)),
  screen: Schema.optionalKey(Schema.Boolean),
  specialist: Schema.optionalKey(Specialist),
  result: Schema.optionalKey(Text),
  acceptance: Schema.optionalKey(Acceptance),
  /**
   * What the agent spent, measured from its transcript when the Assignment closed; absent when the
   * host gives no per-agent figures or the transcript could not be read, and in older records.
   */
  usage: Schema.optionalKey(AgentUsage),
  /** The user's approved snooze of the end-of-work reminder; absent when there is none. */
  snooze: Schema.optionalKey(Snooze),
  /**
   * The runs of council members (other integrations' models) around this Assignment, oldest first;
   * absent when none ran, and in records from before the council. Steps are added only by
   * `assignment council`.
   */
  council: Schema.optionalKey(Schema.Array(CouncilStep)),
  createdAt: Timestamp,
}

/** What a stored state requires of the record's other fields, or undefined when it is coherent. */
const coherenceProblem = (row: Schema.Struct.Type<typeof fields>): string | undefined => {
  const { state, specialist, result, acceptance, usage } = row
  if (state === "Ready")
    return specialist || result || acceptance || usage
      ? "a Ready Assignment has no run yet"
      : undefined
  if (state === "Running")
    return specialist && !specialist.finishedAt && !result && !acceptance && !usage
      ? undefined
      : "a Running Assignment has a started specialist and no result"
  if (!result) return `a ${state} Assignment records its result`
  if (acceptance && state !== "Succeeded") return "only a Succeeded Assignment can be accepted"
  return undefined
}

/** A persisted unit of delegated work. */
export const Assignment = Schema.Struct(fields).check(
  Schema.makeFilter((row) => coherenceProblem(row)),
)
/** A persisted Assignment. */
export type Assignment = typeof Assignment.Type

/**
 * The role of an Assignment in natural words, or `unknown` for a record made before roles were
 * kept.
 */
export const roleOfAssignment = (assignment: Pick<Assignment, "role">): string =>
  assignment.role === undefined ? UNKNOWN : roleText(assignment.role)

/**
 * The launch of an Assignment as its views show it, such as `heavy-writer opus high`: the base
 * agent, its model and the effort it ran at. `direct` for work the root did itself, `unknown` for a
 * launch recorded without its base agent (an older record), and nothing for work not started. On Pi
 * and Codex the model and effort are the host's own (`default-writer openai-codex/gpt-6.3-astra
 * xhigh`), shown without a base agent too, and `unknown` stands for what is not known.
 */
export const launchOfAssignment = (
  assignment: Pick<Assignment, "specialist">,
): string | undefined => {
  const { specialist } = assignment
  if (specialist === undefined) return undefined
  if (specialist.direct === true) return "direct"
  const base =
    specialist.tier === undefined || specialist.kind === undefined
      ? undefined
      : `${specialist.tier}-${specialist.kind}`
  const { host, model, effort } = ranOn(specialist)
  if (base === undefined && host === undefined) return UNKNOWN
  const ran =
    model === undefined && effort === undefined
      ? UNKNOWN
      : `${model ?? UNKNOWN} ${effort ?? UNKNOWN}`
  return base === undefined ? ran : `${base} ${ran}`
}

/** Who runs an Assignment, as its views show it: the agent id, `direct` for the root, else none. */
export const runnerOf = (assignment: Assignment): string | null =>
  assignment.specialist?.agentId ?? (assignment.specialist?.direct === true ? "direct" : null)

/** The Assignments whose work this one builds on or must be judged apart from. */
export const relatedIds = (
  assignment: Pick<Assignment, "dependencies" | "independentFrom" | "followUpOf">,
): ReadonlyArray<string> => [
  ...assignment.dependencies,
  ...assignment.independentFrom,
  ...(assignment.followUpOf === undefined ? [] : [assignment.followUpOf]),
]

/** Who creates an Assignment and when; the id comes from `newId("assignment")`. */
export const Creation = Schema.Struct({ id: AssignmentId, now: Timestamp })
/** A decoded creation. */
export type Creation = typeof Creation.Type

/**
 * The rules an Assignment keeps from its creation to its last edit: a writing route needs at least
 * one ownership path or operational resource; paths must be portable and operational targets
 * absolute; criteria and evidence labels must be unique; every goal criterion it serves must be one
 * the Intent holds (`heldGoal`, empty for an Intent without a goal); and every Assignment it names
 * must belong to the Intent.
 */
const requireCoherent = (
  project: Project,
  intentId: string,
  heldGoal: ReadonlyArray<string>,
  shape: Pick<
    Assignment,
    | "roleTask"
    | "ownershipPaths"
    | "operationalResources"
    | "criteria"
    | "evidence"
    | "serves"
    | "dependencies"
    | "independentFrom"
    | "followUpOf"
  >,
) =>
  Effect.gen(function* () {
    const problems: Array<
      MissingOwnership | InvalidPath | InvalidDraft | UnknownCriterion | UnknownRecord
    > = []
    if (
      isWriter(shape.roleTask) &&
      shape.ownershipPaths.length === 0 &&
      !shape.operationalResources?.length
    )
      problems.push(new MissingOwnership({ roleTask: shape.roleTask }))
    for (const path of shape.ownershipPaths) {
      const reason = ownershipProblem(path)
      if (reason !== undefined) problems.push(new InvalidPath({ path, reason }))
    }
    for (const resource of shape.operationalResources ?? []) {
      if (!isAbsolute(resource.target))
        problems.push(
          new InvalidPath({
            path: resource.target,
            reason: "operational target must be absolute",
          }),
        )
    }
    for (const [what, labels] of [
      ["criterion", shape.criteria.map((criterion) => criterion.text)],
      ["evidence label", shape.evidence],
    ] as const) {
      const repeated = labels.find((label, index) => labels.indexOf(label) !== index)
      if (repeated !== undefined)
        problems.push(new InvalidDraft({ message: `Duplicate ${what}: ${repeated}` }))
    }
    const served = shape.serves ?? []
    const repeatedServed = served.find((id, index) => served.indexOf(id) !== index)
    if (repeatedServed !== undefined)
      problems.push(new InvalidDraft({ message: `Duplicate served criterion: ${repeatedServed}` }))
    const missing = served.filter((id) => !heldGoal.includes(id))
    if (missing.length > 0)
      problems.push(new UnknownCriterion({ intentId, ids: missing, known: heldGoal }))
    const siblings = new Set(
      project.assignments.filter((row) => row.intentId === intentId).map((row) => row.id),
    )
    const unknown = relatedIds(shape).find((id) => !siblings.has(id))
    if (unknown !== undefined) problems.push(new UnknownRecord({ kind: "assignment", id: unknown }))
    const [first, ...rest] = problems
    if (first === undefined) return
    // One problem keeps its own error; several are told together, so one correction settles them.
    return yield* rest.length === 0
      ? first
      : new InvalidDraft({ message: problems.map((problem) => problem.message).join("; ") })
  })

/** The ids of the goal criteria an Intent holds; an Intent without a goal holds none. */
const goalIds = (intent: {
  readonly goal?: { readonly criteria: ReadonlyArray<{ readonly id: string }> }
}) => intent.goal?.criteria.map((criterion) => criterion.id) ?? []

/**
 * Plans an Assignment as Ready. The inputs must match their schemas and the id must not be in use.
 * The Intent must be open and the draft written against its live revision, and the draft must keep
 * the rules every Assignment keeps (see {@link requireCoherent}).
 */
export const createAssignment = (
  project: Project,
  rawDraft: AssignmentDraft,
  rawCreation: Creation,
) =>
  Effect.gen(function* () {
    const draft = yield* decodeInput(AssignmentDraft, rawDraft)
    const creation = yield* decodeInput(Creation, rawCreation)
    if (project.assignments.some((row) => row.id === creation.id))
      return yield* new DuplicateRecord({ kind: "assignment", id: creation.id })
    const intent = yield* findIntent(project, draft.intentId)
    yield* requireOpen(intent)
    yield* requireLive(intent, draft.intentRevision)
    yield* requireCoherent(project, intent.id, goalIds(intent), draft)
    const served = draft.serves ?? []
    const assignment: Assignment = {
      id: creation.id,
      intentId: draft.intentId,
      intentRevision: draft.intentRevision,
      roleTask: draft.roleTask,
      role: roleOf(draft.roleTask, draft.role),
      slug: slugOf(draft.objective),
      objective: withAim(draft.objective, draft.minutes),
      state: "Ready",
      scope: draft.scope,
      constraints: draft.constraints,
      criteria: draft.criteria,
      evidence: draft.evidence,
      ownershipPaths: draft.ownershipPaths,
      ...(draft.operationalResources?.length
        ? { operationalResources: draft.operationalResources }
        : {}),
      dependencies: draft.dependencies,
      independentFrom: draft.independentFrom,
      ...(draft.followUpOf === undefined ? {} : { followUpOf: draft.followUpOf }),
      ...(served.length === 0 ? {} : { serves: served }),
      // Kept only when set, so an Assignment without the capability is stored as it always was.
      ...(draft.screen === true ? { screen: true } : {}),
      createdAt: creation.now,
    }
    return { assignment, assignments: [assignment] } satisfies Change & { assignment: Assignment }
  })

/**
 * The fields of an Assignment that never change through an edit, with why. An input that carries
 * one is refused with its reason (the id is not here: it only names the Assignment to edit).
 */
export const IMMUTABLE_ASSIGNMENT_FIELDS = {
  roleTask:
    "it picks the agent and route and names the record's file; plan a new Assignment for another role",
  intentId:
    "an Assignment belongs to the Intent that holds its record; plan a new one under another",
  intentRevision:
    "it records the revision the work was planned against, which is how stale work is told; plan a new Assignment at the live revision",
  slug: "it names the record's file and stays as the first objective made it",
  state:
    "an Assignment moves only through dispatch, start, record, close and accept, which keep its specialist, report and registry in step",
  specialist: "dispatch and record bind the specialist",
  result: "the result is the specialist's report, recorded by assignment close",
  acceptance: "acceptance is the review of the report, recorded by assignment close --accept",
  usage: "it is measured from the agent's transcript when the Assignment closes",
  snooze: "the reminder snooze changes only through assignment snooze",
  council: "council steps are added only through assignment council",
  createdAt: "the creation time is a record of history",
} as const

/**
 * A change to a Ready Assignment, one field at a time. A list field (`scope`, `constraints`,
 * `criteria`, `evidence`, `ownershipPaths`, `operationalResources`, `dependencies`,
 * `independentFrom`, `serves`) takes the edits of {@link ListEdit}: items added, and items removed
 * or replaced by position or exact text, without resending the list. `followUpOf` takes the id of
 * the Assignment it follows up, or null to clear it, `role` restates the agent's role in words (see
 * {@link roleOf}), and `screen` turns the capability on or off. The fields in
 * {@link IMMUTABLE_ASSIGNMENT_FIELDS} are accepted only to be refused with their reason.
 */
export const AssignmentUpdate = Schema.Struct({
  objective: Schema.optionalKey(Text),
  role: Schema.optionalKey(Text),
  scope: Schema.optionalKey(listEdit(Text)),
  constraints: Schema.optionalKey(listEdit(Text)),
  criteria: Schema.optionalKey(listEdit(CriterionInput)),
  evidence: Schema.optionalKey(listEdit(Text)),
  ownershipPaths: Schema.optionalKey(listEdit(OwnershipPathInput)),
  operationalResources: Schema.optionalKey(listEdit(OperationalResource)),
  dependencies: Schema.optionalKey(listEdit(AssignmentId)),
  independentFrom: Schema.optionalKey(listEdit(AssignmentId)),
  serves: Schema.optionalKey(listEdit(CriterionId)),
  followUpOf: Schema.optionalKey(Schema.NullOr(AssignmentId)),
  screen: Schema.optionalKey(Schema.Boolean),
  ...immutableFields(IMMUTABLE_ASSIGNMENT_FIELDS),
})
/** A decoded Assignment edit. */
export type AssignmentUpdate = typeof AssignmentUpdate.Type

/** Whether `from` depends on `target`, directly or through the dependencies of others. */
const dependsOn = (project: Project, from: Assignment, target: string): boolean => {
  const seen = new Set<string>()
  const pending = [...from.dependencies]
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (id === target) return true
    if (seen.has(id)) continue
    seen.add(id)
    pending.push(...(project.assignments.find((row) => row.id === id)?.dependencies ?? []))
  }
  return false
}

/** The refusal of an edit to an Assignment that is past planning, with what to do instead. */
const frozen = (assignment: Assignment, why: string) =>
  new InvalidTransition({
    id: assignment.id,
    state: `${assignment.state} (${why})`,
    action: "edit",
  })

/** Whether an edit only puts other words in the objective and in items of the scope and constraints. */
const onlyRewords = ({
  objective: _objective,
  scope,
  constraints,
  ...others
}: AssignmentUpdate): boolean =>
  Object.values(others).every((field) => field === undefined) &&
  [scope, constraints].every(
    (list) =>
      list === undefined || ((list.add ?? []).length === 0 && (list.remove ?? []).length === 0),
  )

/**
 * Puts other words in the text of a finished Assignment, which says what it was asked for and is
 * otherwise kept as it ran: a record that quotes the user or holds something private can be put
 * right without losing the rest of it.
 */
const reword = (current: Assignment, input: AssignmentUpdate) =>
  Effect.gen(function* () {
    const same = (item: string) => item
    const edited: Assignment = {
      ...current,
      objective: input.objective ?? current.objective,
      scope:
        input.scope === undefined
          ? current.scope
          : yield* applyListEdit("scope", current.scope, input.scope, same),
      constraints:
        input.constraints === undefined
          ? current.constraints
          : yield* applyListEdit("constraints", current.constraints, input.constraints, same),
    }
    return { assignment: edited, assignments: [edited] } satisfies Change & {
      assignment: Assignment
    }
  })

/**
 * Edits a Ready Assignment of an open Intent, at the Intent's live revision, field by field, as a
 * whole or not at all. What it was planned with is all it can change: once dispatched, an
 * Assignment is what its agent was briefed with and what its acceptance is judged against, so a
 * Running one is refused (stop it and plan a follow-up instead), a finished one only takes other
 * words for its objective, scope and constraints, and one planned against an older revision, which
 * can no longer be dispatched, is refused. The edited record keeps every rule a new one does (see
 * {@link requireCoherent}), an Assignment cannot depend on itself or on one that depends on it, and
 * the id, role task, Intent, revision, state and what dispatch and close record never change (see
 * {@link IMMUTABLE_ASSIGNMENT_FIELDS}). The name of its file does not change.
 */
export const updateAssignment = (
  project: Project,
  assignmentId: string,
  rawInput: AssignmentUpdate,
) =>
  Effect.gen(function* () {
    const input = yield* decodeInput(AssignmentUpdate, rawInput)
    yield* refuseImmutable(input, IMMUTABLE_ASSIGNMENT_FIELDS)
    const editable = [
      input.objective,
      input.role,
      input.scope,
      input.constraints,
      input.criteria,
      input.evidence,
      input.ownershipPaths,
      input.operationalResources,
      input.dependencies,
      input.independentFrom,
      input.serves,
      input.followUpOf,
      input.screen,
    ]
    if (editable.every((field) => field === undefined))
      return yield* new InvalidDraft({
        message: "Nothing to edit: give at least one field to change",
      })
    const current = yield* findAssignment(project, assignmentId)
    if (current.state === "Running")
      return yield* frozen(
        current,
        "it is under way, and its brief and criteria are what its work is judged against; stop it with assignment close --outcome stopped and plan a follow-up with followUpOf",
      )
    if (current.state !== "Ready") {
      if (onlyRewords(input)) return yield* reword(current, input)
      return yield* frozen(
        current,
        "it records what was dispatched and what came back, so only the wording of its objective, scope and constraints can be replaced; plan a follow-up with followUpOf instead",
      )
    }
    const intent = yield* findIntent(project, current.intentId)
    yield* requireOpen(intent)
    if (intent.revision !== current.intentRevision)
      return yield* new InvalidTransition({
        id: current.id,
        state: `stale (planned against revision ${current.intentRevision}, the Intent is at ${intent.revision}; it can no longer be dispatched, so stop it with assignment close --outcome stopped and plan a new one)`,
        action: "edit",
      })
    const same = (item: string) => item
    const scope =
      input.scope === undefined
        ? current.scope
        : yield* applyListEdit("scope", current.scope, input.scope, same)
    const constraints =
      input.constraints === undefined
        ? current.constraints
        : yield* applyListEdit("constraints", current.constraints, input.constraints, same)
    const criteria =
      input.criteria === undefined
        ? current.criteria
        : yield* applyListEdit(
            "criteria",
            current.criteria,
            input.criteria,
            (criterion) => criterion.text,
          )
    const [firstCriterion, ...otherCriteria] = criteria
    if (firstCriterion === undefined)
      return yield* new InvalidDraft({
        message: "criteria: an Assignment needs at least one criterion",
      })
    const evidence =
      input.evidence === undefined
        ? current.evidence
        : yield* applyListEdit("evidence", current.evidence, input.evidence, same)
    const ownershipPaths =
      input.ownershipPaths === undefined
        ? current.ownershipPaths
        : yield* applyListEdit("ownershipPaths", current.ownershipPaths, input.ownershipPaths, same)
    const resources =
      input.operationalResources === undefined
        ? (current.operationalResources ?? [])
        : yield* applyListEdit(
            "operationalResources",
            current.operationalResources ?? [],
            input.operationalResources,
            ({ target }) => target,
          )
    const dependencies =
      input.dependencies === undefined
        ? current.dependencies
        : yield* applyListEdit("dependencies", current.dependencies, input.dependencies, same)
    const independentFrom =
      input.independentFrom === undefined
        ? current.independentFrom
        : yield* applyListEdit(
            "independentFrom",
            current.independentFrom,
            input.independentFrom,
            same,
          )
    const served =
      input.serves === undefined
        ? (current.serves ?? [])
        : yield* applyListEdit("serves", current.serves ?? [], input.serves, same)
    const followUpOf =
      input.followUpOf === undefined
        ? current.followUpOf
        : input.followUpOf === null
          ? undefined
          : input.followUpOf
    const screen = input.screen === undefined ? current.screen === true : input.screen
    const {
      operationalResources: _resources,
      serves: _served,
      followUpOf: _followUpOf,
      screen: _screen,
      ...kept
    } = current
    const edited: Assignment = {
      ...kept,
      objective: input.objective ?? current.objective,
      ...(input.role === undefined ? {} : { role: roleOf(current.roleTask, input.role) }),
      scope,
      constraints,
      criteria: [firstCriterion, ...otherCriteria],
      evidence,
      ownershipPaths,
      ...(resources.length === 0 ? {} : { operationalResources: resources }),
      dependencies,
      independentFrom,
      ...(followUpOf === undefined ? {} : { followUpOf }),
      ...(served.length === 0 ? {} : { serves: served }),
      ...(screen ? { screen: true } : {}),
    }
    yield* requireCoherent(project, intent.id, goalIds(intent), edited)
    if (relatedIds(edited).includes(edited.id))
      return yield* new InvalidDraft({
        message: `${edited.id} cannot name itself as a dependency, an independentFrom or a followUpOf`,
      })
    const circular = edited.dependencies.find((id) => {
      const other = project.assignments.find((row) => row.id === id)
      return other !== undefined && dependsOn(project, other, edited.id)
    })
    if (circular !== undefined)
      return yield* new InvalidDraft({
        message: `dependencies: ${circular} already depends on ${edited.id}, directly or through others, so neither could start`,
      })
    return { assignment: edited, assignments: [edited] } satisfies Change & {
      assignment: Assignment
    }
  })

/** How an Assignment ends. */
export const Outcome = Schema.Literals(["Succeeded", "Failed", "Cancelled"])
/** One way an Assignment ends. */
export type Outcome = typeof Outcome.Type

/**
 * Moves an Assignment to a terminal state with its result, stamping when its specialist finished
 * and keeping the spend measured for it, when there is one.
 */
export const settle = (
  assignment: Assignment,
  outcome: Outcome,
  result: string,
  now: string,
  usage?: AgentUsage,
): Assignment => ({
  ...assignment,
  state: outcome,
  result,
  ...(usage === undefined ? {} : { usage }),
  ...(assignment.specialist === undefined
    ? {}
    : { specialist: { ...assignment.specialist, finishedAt: now } }),
})
