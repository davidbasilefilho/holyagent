import { Effect, Schema } from "effect"

import { AcceptanceInput, acceptOn } from "./acceptance.ts"
import { type Assignment, Outcome, settle } from "./assignment.ts"
import { budgetBlock, type WriterBudget } from "./budget.ts"
import { type Directive, directiveFor, type ExecutionConfig } from "./directive.ts"
import { DirectStartRefused, InvalidTransition, SpecialistNotRecorded } from "./errors.ts"
import { AgentId } from "./ids.ts"
import { decodeInput } from "./input.ts"
import { Text, Timestamp } from "./primitives.ts"
import { type Change, findAssignment, findIntent, type Project } from "./project.ts"
import { dispatchBlock, workTreeValue } from "./readiness.ts"
import { AgentKind, AgentModel, LaunchEffort, routeFor, Tier } from "./route.ts"
import { bindSpecialist, pruneRegistry, type Registry, releaseSpecialist } from "./specialists.ts"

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
 * Validates an Assignment (see {@link dispatchBlock}) and reserves it: Ready becomes Running and,
 * when the directive continues a warm specialist, that specialist is bound to it at once, so a
 * second dispatch cannot take it and its history is complete even if the launch is never recorded.
 * `workTree` is the key of the work tree it is dispatched from: it is recorded with the run, with
 * the work tree's root (`site.workTreeRoot`) next to it, and only Running writers of that work tree
 * (or of an unknown one) can hold its paths. Specialists that are idle past the cache window are
 * dropped from the registry (see {@link pruneRegistry}). With a `budget` in `site`, a writer that
 * would exceed it is refused with OverBudget, after the other rules, and stays Ready. A refusal
 * changes nothing.
 */
export const dispatch = (
  project: Project,
  registry: Registry,
  assignmentId: string,
  now: string,
  config: ExecutionConfig,
  workTree?: string,
  site: DispatchSite = {},
) =>
  Effect.gen(function* () {
    yield* decodeInput(Timestamp, now)
    const assignment = yield* findAssignment(project, assignmentId)
    // Specialists past the cache window can never be chosen again, so each dispatch drops them.
    const warm = pruneRegistry(registry, now, config.ttlMinutes)
    const block = dispatchBlock(project, assignment, new Set(), workTree, site.workTreeRoot)
    if (block !== undefined) return yield* block
    const over =
      site.budget === undefined ? undefined : budgetBlock(project, assignment, site.budget)
    if (over !== undefined) return yield* over
    const directive = directiveFor(assignment, warm, now, config)
    const route = routeFor(assignment.roleTask)
    // A continued specialist was matched on its tier and effort, so it carries the launch it ran as.
    const continued =
      directive.action === "continue"
        ? warm.find((entry) => entry.agentId === directive.agentId)
        : undefined
    const running: Assignment = {
      ...assignment,
      state: "Running",
      specialist: {
        ...(directive.action === "continue" ? { agentId: directive.agentId } : {}),
        model: route.model,
        effort: route.effort,
        ...(continued?.tier === undefined ? {} : { tier: continued.tier, kind: route.agentKind }),
        ...(config.intendedLaunch === undefined ? {} : { intendedLaunch: config.intendedLaunch }),
        startedAt: now,
        ...(workTree === undefined ? {} : { workTree: workTreeValue(workTree, site.workTreeRoot) }),
      },
    }
    return {
      assignment: running,
      directive,
      assignments: [running],
      ...(directive.action === "continue"
        ? {
            registry: yield* bindSpecialist(warm, running, {
              agentId: directive.agentId,
              model: route.model,
              effort: route.effort,
            }),
          }
        : warm === registry
          ? {}
          : { registry: warm }),
    } satisfies Dispatched
  })

/**
 * Starts an Assignment the root does itself, under the same rules as {@link dispatch} (the Intent's
 * revision, dependencies, and ownership against Running writers) but with no specialist: Ready
 * becomes Running as direct work, which needs no launch and no registry entry, so no warm agent is
 * bound or reused. It closes and is accepted with evidence as delegated work is. A Reviewer, or an
 * Assignment that names independentFrom, is refused: its value is a judgment made apart from the
 * work, and the root that did or arranged the work cannot give it. A refusal changes nothing.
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
    model: AgentModel,
    effort: LaunchEffort,
    /** The base agent the launch ran as, when its type said; absent when unknown. */
    tier: Schema.optionalKey(Tier),
    kind: Schema.optionalKey(AgentKind),
  }),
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
    // What the launch says of its base agent replaces what an earlier launch or a dispatch kept.
    const { tier: _tier, kind: _kind, ...pins } = assignment.specialist
    const recorded: Assignment = {
      ...assignment,
      specialist: {
        ...pins,
        agentId: launch.agentId,
        model: launch.model,
        effort: launch.effort,
        ...(launch.tier === undefined ? {} : { tier: launch.tier }),
        ...(launch.kind === undefined ? {} : { kind: launch.kind }),
      },
    }
    return { assignment: recorded, assignments: [recorded], registry: bound } satisfies Change & {
      assignment: Assignment
    }
  })

/** How the root finishes an Assignment. */
export const Closing = Schema.Struct({
  outcome: Outcome,
  result: Text,
  /** Accept the work in the same step; only a Succeeded Assignment can be accepted. */
  accept: Schema.optionalKey(AcceptanceInput),
})
/** A decoded closing. */
export type Closing = typeof Closing.Type

/**
 * Finishes an Assignment with its outcome and result, frees its specialist (starting the cache
 * window), and, when asked, accepts it in the same step. A Running Assignment can end any way, but
 * Succeeded needs direct work or a specialist whose registry entry lists the Assignment; a Ready
 * one can only be Cancelled. If the acceptance is refused, nothing is closed. A Succeeded
 * Assignment that was not accepted yet can be closed as Succeeded again with a corrected report
 * (the evidence gap that refused its acceptance is the usual reason): the report is replaced, the
 * specialist is not touched again, and the acceptance may come with it.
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
      assignment.acceptance === undefined &&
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
      const corrected: Assignment = { ...assignment, result: closing.result }
      const closed =
        closing.accept === undefined
          ? corrected
          : yield* acceptOn(
              corrected,
              yield* findIntent(project, assignment.intentId),
              closing.accept,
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
    const settled = settle(assignment, closing.outcome, closing.result, now)
    const closed =
      closing.accept === undefined
        ? settled
        : yield* acceptOn(settled, yield* findIntent(project, assignment.intentId), closing.accept)
    return {
      assignment: closed,
      assignments: [closed],
      ...(agentId === undefined
        ? {}
        : { registry: releaseSpecialist(registry, agentId, { finishedAt: now }) }),
    } satisfies Change & { assignment: Assignment }
  })
