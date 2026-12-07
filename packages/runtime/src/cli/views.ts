import { type Assignment, runnerOf } from "../domain/assignment.ts"
import type { Intent } from "../domain/intent.ts"
import { branchesOf, type Links, pullsOf } from "../domain/links.ts"
import { goalView } from "./status-views.ts"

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
 * An Intent as the model reads it. With its links, the branches it committed on and the pull
 * requests it created or updated.
 */
export const intentView = (intent: Intent, links?: Links) =>
  present({
    id: intent.id,
    revision: intent.revision,
    state: intent.state,
    objective: intent.objective,
    requirements: intent.requirements,
    goal: intent.goal === undefined ? undefined : goalView(intent.goal),
    closeReason: intent.closeReason,
    snooze: intent.snooze,
    parked: intent.parked,
    branches: links === undefined ? undefined : branchesOf(links, intent.id),
    pulls:
      links === undefined
        ? undefined
        : pullsOf(links, intent.id).map(({ number, url, branch, base }) =>
            present({ number, url, branch, base }),
          ),
  })

/** An Assignment in full, with its acceptance. */
export const assignmentView = (assignment: Assignment) =>
  present({
    id: assignment.id,
    intent: assignment.intentId,
    revision: assignment.intentRevision,
    role: assignment.roleTask,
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
    startedAt: assignment.specialist?.startedAt,
    finishedAt: assignment.specialist?.finishedAt,
    result: assignment.result,
    snooze: assignment.snooze,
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
  role: assignment.roleTask,
  state: assignment.state,
  rev: assignment.intentRevision,
  accepted: assignment.acceptance !== undefined,
  agent: runnerOf(assignment),
  objective: oneLine(assignment.objective),
})

/** One line of a list of Intents. */
export const intentRow = (intent: Intent, inUse: boolean) => ({
  id: intent.id,
  state: intent.state,
  revision: intent.revision,
  inUse,
  objective: oneLine(intent.objective),
  ...(intent.parked === undefined ? {} : { parked: oneLine(intent.parked.reason) }),
})

/** Orders records by id; generated ids start with their creation time, so this is creation order. */
export const byId = <T extends { readonly id: string }>(rows: ReadonlyArray<T>): Array<T> =>
  rows.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
