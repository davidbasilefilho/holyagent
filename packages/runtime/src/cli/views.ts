import { goalView } from "@holyagent/core/api/status-views.ts"
import {
  type Assignment,
  launchOfAssignment,
  roleOfAssignment,
  runnerOf,
} from "@holyagent/core/domain/assignment.ts"
import type { CouncilStep } from "@holyagent/core/domain/council.ts"
import type { Intent } from "@holyagent/core/domain/intent.ts"
import { ranOn } from "@holyagent/core/domain/launch.ts"
import { branchesOf, type Links, pullsOf } from "@holyagent/core/domain/links.ts"
import { UNKNOWN } from "@holyagent/core/domain/role.ts"
import { type AgentUsage, usageView } from "@holyagent/core/domain/usage.ts"

/** Drops absent values and empty lists, so a record prints only what it holds. */
export const present = (record: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(record).filter(
      ([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0),
    ),
  )

/** Text on one line: runs of whitespace become a single space. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim()

/**
 * The council steps of a record, one row each in the order they were recorded: the member, its
 * role, the model and effort it was asked to run, how it ended and what came back.
 */
export const councilView = (steps: ReadonlyArray<CouncilStep> | undefined) =>
  steps?.map((step) =>
    present({
      member: step.member,
      role: step.role,
      provider: step.launch.provider,
      model: step.launch.model,
      effort: step.launch.effort,
      outcome: step.outcome,
      startedAt: step.startedAt,
      finishedAt: step.finishedAt,
      result: step.result,
    }),
  )

/**
 * What an edit of an Intent changed, as the model reads it after `intent update`: the record's id,
 * revision and state, the fields the edit named and the size of each list, never the whole record.
 * The whole record grows with every assumption the work logs, and printing it after each edit put
 * tens of kilobytes into the context for a change of one line; `--full` and `intent show` print
 * it.
 */
export const intentChange = (intent: Intent, changed: ReadonlyArray<string>) =>
  present({
    id: intent.id,
    revision: intent.revision,
    state: intent.state,
    changed,
    requirements: intent.requirements.length,
    assumptions: intent.goal?.assumptions.length,
    criteria: intent.goal?.criteria.length,
  })

/**
 * An Intent as the model reads it. With its links, the branches it committed on and the pull
 * requests it created or updated; with `spend`, what its agents spent, as measured when their
 * Assignments closed.
 */
export const intentView = (
  intent: Intent,
  links?: Links,
  spend?: AgentUsage & { readonly agents: number },
) =>
  present({
    id: intent.id,
    revision: intent.revision,
    state: intent.state,
    objective: intent.objective,
    status: intent.status,
    ship: intent.ship,
    requirements: intent.requirements,
    goal: intent.goal === undefined ? undefined : goalView(intent.goal),
    closeReason: intent.closeReason,
    snooze: intent.snooze,
    parked: intent.parked,
    council: councilView(intent.council),
    spend: spend === undefined ? undefined : usageView(spend),
    branches: links === undefined ? undefined : branchesOf(links, intent.id),
    pulls:
      links === undefined
        ? undefined
        : pullsOf(links, intent.id).map(({ number, url, branch, base }) =>
            present({ number, url, branch, base }),
          ),
  })

/**
 * The role of an Assignment in full: its words, name, kind of work and focus; `unknown` for a
 * record made before roles were kept.
 */
const roleView = (assignment: Assignment) =>
  assignment.role === undefined
    ? roleOfAssignment(assignment)
    : present({
        says: roleOfAssignment(assignment),
        name: assignment.role.name,
        kind: assignment.role.kind,
        focus: assignment.role.focus,
      })

/**
 * The launch of an Assignment in full: the base agent's tier and kind, the model (opus included)
 * and the effort it ran at. `direct` for the root's own work, `unknown` for a launch recorded
 * without its base agent, and nothing before the work starts. A launch on Pi or Codex names its
 * `host`, with that host's own model and effort and `unknown` for one that is not known.
 */
const launchView = (assignment: Assignment) => {
  const { specialist } = assignment
  if (specialist === undefined) return undefined
  if (specialist.direct === true) return launchOfAssignment(assignment)
  const { host, model, effort } = ranOn(specialist)
  const { tier, kind } = specialist
  if (host === undefined)
    return tier === undefined || kind === undefined
      ? launchOfAssignment(assignment)
      : { tier, kind, model, effort }
  return present({ tier, kind, host, model: model ?? UNKNOWN, effort: effort ?? UNKNOWN })
}

/** An Assignment in full, with its acceptance. */
export const assignmentView = (assignment: Assignment) =>
  present({
    id: assignment.id,
    intent: assignment.intentId,
    revision: assignment.intentRevision,
    role: roleView(assignment),
    task: assignment.roleTask,
    state: assignment.state,
    objective: assignment.objective,
    scope: assignment.scope,
    constraints: assignment.constraints,
    criteria: assignment.criteria,
    evidence: assignment.evidence,
    paths: assignment.ownershipPaths,
    operationalResources: assignment.operationalResources,
    dependsOn: assignment.dependencies,
    independentFrom: assignment.independentFrom,
    followUpOf: assignment.followUpOf,
    serves: assignment.serves,
    screen: assignment.screen,
    agent: runnerOf(assignment) ?? undefined,
    launch: launchView(assignment),
    dispatchedTier: assignment.specialist?.dispatchedTier,
    raiseReason: assignment.specialist?.raiseReason,
    startedAt: assignment.specialist?.startedAt,
    finishedAt: assignment.specialist?.finishedAt,
    result: assignment.result,
    spend: assignment.usage === undefined ? undefined : usageView(assignment.usage),
    snooze: assignment.snooze,
    council: councilView(assignment.council),
    acceptance:
      assignment.acceptance === undefined
        ? undefined
        : present({
            revision: assignment.acceptance.revision,
            carriedFrom: assignment.acceptance.carriedFrom,
            rationale: assignment.acceptance.rationale,
            criteria: assignment.acceptance.criteria,
            evidence: assignment.acceptance.evidence,
            goal: assignment.acceptance.goal,
          }),
  })

/** One line of a list of Assignments. */
export const assignmentRow = (assignment: Assignment) => ({
  id: assignment.id,
  role: roleOfAssignment(assignment),
  task: assignment.roleTask,
  state: assignment.state,
  rev: assignment.intentRevision,
  accepted: assignment.acceptance !== undefined,
  agent: runnerOf(assignment),
  launch: launchOfAssignment(assignment) ?? null,
  objective: oneLine(assignment.objective),
})

/** One line of a list of Intents. */
export const intentRow = (intent: Intent, inUse: boolean) => ({
  id: intent.id,
  state: intent.state,
  revision: intent.revision,
  inUse,
  objective: oneLine(intent.objective),
  ...(intent.ship === undefined ? {} : { ship: intent.ship }),
  ...(intent.parked === undefined ? {} : { parked: oneLine(intent.parked.reason) }),
})

/** Orders records by id; generated ids start with their creation time, so this is creation order. */
export const byId = <T extends { readonly id: string }>(rows: ReadonlyArray<T>): Array<T> =>
  rows.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
