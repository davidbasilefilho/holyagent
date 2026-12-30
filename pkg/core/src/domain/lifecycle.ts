import { Effect, Schema } from "effect"

import { AcceptanceInput, acceptOn } from "./acceptance.ts"
import { type Assignment, Outcome, settle } from "./assignment.ts"
import { budgetBlock, type WriterBudget } from "./budget.ts"
import { type Directive, directiveFor, type ExecutionConfig } from "./directive.ts"
import { DirectStartRefused, InvalidTransition, SpecialistNotRecorded } from "./errors.ts"
import { AgentId } from "./ids.ts"
import { decodeInput } from "./input.ts"
import { claudeLaunchCheck, launchedFields, launchedModel } from "./launch.ts"
import { Text, Timestamp } from "./primitives.ts"
import { type Change, findAssignment, findIntent, type Project } from "./project.ts"
import { dispatchBlock, workTreeValue } from "./readiness.ts"
import { AgentKind, routeFor, RecordedTier } from "./route.ts"
import {
  bindSpecialist,
  finishSpecialist,
  type Registry,
  releaseSpecialist,
} from "./specialists.ts"
import { AgentUsage } from "./usage.ts"

/** Where a dispatch happens: what it needs beyond the records, read by the caller at use time. */
export interface DispatchSite {
  /**
   * The top folder of the work tree it is dispatched from, to tell operational targets from its
   * files.
   */
  readonly workTreeRoot?: string
  /** The machine's writer budget; a writer over it is refused and stays Ready. */
  readonly budget?: WriterBudget
}

/** The result of {@link dispatch}: the Running Assignment and how to run it. */
export interface Dispatched extends Change {
  readonly assignment: Assignment
  readonly directive: Directive
}

/**
 * Validates an Assignment (see {@link dispatchBlock}) and reserves it: Ready becomes Running, and
 * the directive names the agent, model and effort of the new specialist to launch. `workTree` is
 * the key of the work tree it is dispatched from: it is recorded with the run, with the work tree's
 * root (`site.workTreeRoot`) next to it, and only Running writers of that work tree (or of an
 * unknown one) can hold its paths. With a `budget` in `site`, a writer that would exceed it is
 * refused with OverBudget, after the other rules, and stays Ready. A refusal changes nothing.
 */
export const dispatch = (
  project: Project,
  assignmentId: string,
  now: string,
  config: ExecutionConfig,
  workTree?: string,
  site: DispatchSite = {},
) =>
  Effect.gen(function* () {
    yield* decodeInput(Timestamp, now)
    const assignment = yield* findAssignment(project, assignmentId)
    const block = dispatchBlock(project, assignment, new Set(), workTree, site.workTreeRoot)
    if (block !== undefined) return yield* block
    const over =
      site.budget === undefined ? undefined : budgetBlock(project, assignment, site.budget)
    if (over !== undefined) return yield* over
    const directive = directiveFor(assignment, config)
    const running: Assignment = {
      ...assignment,
      state: "Running",
      specialist: {
        // The route's alias and effort are Claude Code's; what another host runs is recorded with
        // the launch.
        ...(config.host === "claude"
          ? { model: directive.model, effort: directive.effort }
          : { host: config.host }),
        dispatchedTier: routeFor(assignment.roleTask).tier,
        ...(config.intendedLaunch === undefined ? {} : { intendedLaunch: config.intendedLaunch }),
        startedAt: now,
        ...(workTree === undefined ? {} : { workTree: workTreeValue(workTree, site.workTreeRoot) }),
      },
    }
    return { assignment: running, directive, assignments: [running] } satisfies Dispatched
  })

/**
 * Starts an Assignment the root does itself, under the same rules as {@link dispatch} (the Intent's
 * revision, dependencies, and ownership against Running writers) but with no specialist: Ready
 * becomes Running as direct work, which needs no launch and no registry entry. It closes and is
 * accepted with evidence as delegated work is. A Reviewer, or an Assignment that names
 * independentFrom, is refused: its value is a judgment made apart from the work, and the root that
 * did or arranged the work cannot give it. A refusal changes nothing.
 */
export const startDirect = (
  project: Project,
  assignmentId: string,
  now: string,
  workTree?: string,
  workTreeRoot?: string,
) =>
  Effect.gen(function* () {
    yield* decodeInput(Timestamp, now)
    const assignment = yield* findAssignment(project, assignmentId)
    if (assignment.roleTask.startsWith("Reviewer.") || assignment.independentFrom.length > 0)
      return yield* new DirectStartRefused({
        id: assignment.id,
        reason: assignment.roleTask.startsWith("Reviewer.")
          ? `${assignment.roleTask} is a review, which an independent specialist gives`
          : "it names independentFrom, which an independent specialist must judge",
      })
    const block = dispatchBlock(project, assignment, new Set(), workTree, workTreeRoot)
    if (block !== undefined) return yield* block
    const { model, effort } = routeFor(assignment.roleTask)
    const running: Assignment = {
      ...assignment,
      state: "Running",
      specialist: {
        direct: true,
        model,
        effort,
        startedAt: now,
        ...(workTree === undefined ? {} : { workTree: workTreeValue(workTree, workTreeRoot) }),
      },
    }
    return { assignment: running, assignments: [running] } satisfies Change & {
      assignment: Assignment
    }
  })

/** What the root learned from launching a Running Assignment's specialist. */
export const Launch = Schema.Union([
  Schema.Struct({
    launched: Schema.Literal(true),
    agentId: AgentId,
    ...launchedFields,
    /** The base agent the launch ran as, when its type said; absent when unknown. */
    tier: Schema.optionalKey(RecordedTier),
    kind: Schema.optionalKey(AgentKind),
  }).check(claudeLaunchCheck),
  Schema.Struct({ launched: Schema.Literal(false) }),
])
/** A decoded launch report. */
export type Launch = typeof Launch.Type

/**
 * Records the launch of a Running Assignment: binds the agent id, model and effort and updates the
 * registry, or, when the launch failed, rolls the Assignment back to Ready and frees the specialist
 * the dispatch had taken. A different agent than the one dispatch took replaces it.
 */
export const record = (project: Project, registry: Registry, assignmentId: string, input: Launch) =>
  Effect.gen(function* () {
    const launch = yield* decodeInput(Launch, input)
    const assignment = yield* findAssignment(project, assignmentId)
    if (assignment.state !== "Running" || assignment.specialist === undefined)
      return yield* new InvalidTransition({
        id: assignment.id,
        state: assignment.state,
        action: "record the launch of",
      })
    if (assignment.specialist.direct === true)
      return yield* new InvalidTransition({
        id: assignment.id,
        state: "Running as direct work",
        action: "record the launch of",
      })
    const taken = assignment.specialist.agentId
    const dropTaken = (agentId: string) =>
      releaseSpecialist(registry, agentId, { forget: assignment.id })
    if (!launch.launched) {
      const { specialist: _specialist, ...rest } = assignment
      const ready: Assignment = { ...rest, state: "Ready" }
      return {
        assignment: ready,
        assignments: [ready],
        registry: taken === undefined ? registry : dropTaken(taken),
      } satisfies Change & { assignment: Assignment }
    }
    const base = taken === undefined || taken === launch.agentId ? registry : dropTaken(taken)
    const bound = yield* bindSpecialist(base, assignment, launch)
    // What the launch says of itself replaces what an earlier launch or a dispatch kept.
    const {
      tier: _tier,
      kind: _kind,
      host: _host,
      model: _model,
      effort: _effort,
      ...pins
    } = assignment.specialist
    const recorded: Assignment = {
      ...assignment,
      specialist: {
        ...pins,
        agentId: launch.agentId,
        ...launchedModel(launch),
        ...(launch.tier === undefined ? {} : { tier: launch.tier }),
        ...(launch.kind === undefined ? {} : { kind: launch.kind }),
      },
    }
    return { assignment: recorded, assignments: [recorded], registry: bound } satisfies Change & {
      assignment: Assignment
    }
  })

/** Why a launch moves above the tier dispatch printed, as `assignment raise` records it. */
export const TierRaise = Schema.Struct({ reason: Text })
/** A decoded tier raise. */
export type TierRaise = typeof TierRaise.Type

/**
 * Records why the Running Assignment's specialist launches above the tier `assignment dispatch`
 * printed: the work is open-ended, a miss is costly or an attempt fell short. It is bookkeeping for
 * the root, which gives the reason before the launch; a repeat replaces the earlier reason. Direct
 * work has no launch, and an Assignment that is not Running has nothing to launch.
 *
 * @example
 *   raiseTier(project, id, {
 *     reason: "a design with trade-offs across the CLI and the state schema",
 *   })
 */
export const raiseTier = (project: Project, assignmentId: string, input: TierRaise) =>
  Effect.gen(function* () {
    const { reason } = yield* decodeInput(TierRaise, input)
    const assignment = yield* findAssignment(project, assignmentId)
    if (
      assignment.state !== "Running" ||
      assignment.specialist === undefined ||
      assignment.specialist.direct === true
    )
      return yield* new InvalidTransition({
        id: assignment.id,
        state: assignment.specialist?.direct === true ? "Running as direct work" : assignment.state,
        action: "record a tier reason for",
      })
    const raised: Assignment = {
      ...assignment,
      specialist: { ...assignment.specialist, raiseReason: reason },
    }
    return { assignment: raised, assignments: [raised] } satisfies Change & {
      assignment: Assignment
    }
  })

/** How the root finishes an Assignment. */
export const Closing = Schema.Struct({
  outcome: Outcome,
  result: Text,
  /** Accept the work in the same step; only a Succeeded Assignment can be accepted. */
  accept: Schema.optionalKey(AcceptanceInput),
  /** Whether the report and its acceptance replace those of an Assignment accepted already. */
  again: Schema.optionalKey(Schema.Boolean),
  /**
   * What the agent spent, measured from its transcript by the caller; absent when it could not be
   * measured. A measurement already on the record is kept.
   */
  usage: Schema.optionalKey(AgentUsage),
})
/** A decoded closing. */
export type Closing = typeof Closing.Type

/**
 * Finishes an Assignment with its outcome and result, frees its specialist and, when asked, accepts
 * it in the same step. A Running Assignment can end any way, but Succeeded needs direct work or a
 * specialist whose registry entry lists the Assignment; a Ready one can only be Cancelled. If the
 * acceptance is refused, nothing is closed. A Succeeded Assignment that was not accepted yet can be
 * closed as Succeeded again with a corrected report (the evidence gap that refused its acceptance
 * is the usual reason): the report is replaced, the specialist is not touched again, and the
 * acceptance may come with it. With `again` an accepted one can too, with a new acceptance.
 */
export const closeAssignment = (
  project: Project,
  registry: Registry,
  assignmentId: string,
  input: Closing,
  now: string,
) =>
  Effect.gen(function* () {
    const closing = yield* decodeInput(Closing, input)
    yield* decodeInput(Timestamp, now)
    const assignment = yield* findAssignment(project, assignmentId)
    const corrects =
      assignment.state === "Succeeded" &&
      (assignment.acceptance === undefined || closing.again === true) &&
      closing.outcome === "Succeeded"
    const open =
      assignment.state === "Running" ||
      (assignment.state === "Ready" && closing.outcome === "Cancelled") ||
      corrects
    if (!open)
      return yield* new InvalidTransition({
        id: assignment.id,
        state: assignment.state,
        action: `close as ${closing.outcome}`,
      })
    if (corrects) {
      const corrected: Assignment = {
        ...assignment,
        result: closing.result,
        ...(assignment.usage === undefined && closing.usage !== undefined
          ? { usage: closing.usage }
          : {}),
      }
      const closed =
        closing.accept === undefined
          ? corrected
          : yield* acceptOn(
              corrected,
              yield* findIntent(project, assignment.intentId),
              closing.accept,
              closing.again,
            )
      return { assignment: closed, assignments: [closed] } satisfies Change & {
        assignment: Assignment
      }
    }
    const agentId = assignment.specialist?.agentId
    const listed = registry.some(
      (entry) => entry.agentId === agentId && entry.assignments.includes(assignment.id),
    )
    if (closing.outcome === "Succeeded" && !listed && assignment.specialist?.direct !== true)
      return yield* new SpecialistNotRecorded({ id: assignment.id })
    const settled = settle(assignment, closing.outcome, closing.result, now, closing.usage)
    const closed =
      closing.accept === undefined
        ? settled
        : yield* acceptOn(settled, yield* findIntent(project, assignment.intentId), closing.accept)
    return {
      assignment: closed,
      assignments: [closed],
      ...(agentId === undefined ? {} : { registry: finishSpecialist(registry, agentId) }),
    } satisfies Change & { assignment: Assignment }
  })
