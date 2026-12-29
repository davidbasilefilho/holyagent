import {
  type Assignment,
  launchOfAssignment,
  roleOfAssignment,
  runnerOf,
} from "../domain/assignment.ts"
import type { Goal } from "../domain/goal.ts"
import type { HostWords } from "../domain/host.ts"
import { firstLines, oneLine } from "../domain/project-data.ts"
import { compareShip } from "../domain/ship.ts"
import { sumUsage, usageView } from "../domain/usage.ts"
import type { Snapshot } from "../state/store.ts"
import { intentInUse } from "./context.ts"

/** Drops absent values and empty lists, so a record prints only what it holds. */
export const present = (record: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(record).filter(
      ([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0),
    ),
  )

/** Records in the order of their ids, which is the order they were made in. */
export const byId = <T extends { readonly id: string }>(rows: ReadonlyArray<T>): Array<T> =>
  rows.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
const assignmentRow = (row: Assignment) => ({
  id: row.id,
  role: roleOfAssignment(row),
  rev: row.intentRevision,
  agent: runnerOf(row),
  launch: launchOfAssignment(row) ?? null,
  objective: oneLine(row.objective),
})

/**
 * An Intent's goal as the model reads it: each criterion with its id, source (`user`, or `addition:
 * <why>`), kind, target and stretch, the assumptions, and the baseline or a note that none is
 * recorded yet.
 */
export const goalView = (goal: Goal) =>
  present({
    criteria: goal.criteria.map(({ id, source, why, kind, target, stretch, text }) =>
      present({
        id,
        source: source === "user" ? "user" : `addition: ${why ?? ""}`,
        kind,
        target,
        stretch,
        text,
      }),
    ),
    assumptions: goal.assumptions,
    baseline:
      goal.baseline === undefined
        ? goal.criteria.length === 0
          ? undefined
          : "no baseline yet"
        : present({
            rev: goal.baseline.revision,
            summary: goal.baseline.summary,
            evidence: goal.baseline.evidence,
            sha: goal.baseline.sha,
            at: goal.baseline.at,
          }),
  })

/**
 * The goal as the status view and the session-start context print it: the criteria and baseline in
 * full, since the work is judged against them, and no assumptions. Those grow with the work, so the
 * Intent's row carries their count and `intent show` the list, which keeps the context a resumed
 * session starts with small.
 */
export const goalSummary = (goal: Goal) => {
  const { assumptions: _assumptions, ...rest } = goalView(goal)
  return rest
}

/** What a row says for an Intent with no ship timing in a project that requires one. */
export const SHIP_MISSING = "missing (required by intents.requireShip)"

/** The `spend` entry of an Intent's row: the sum of its Assignments' measured spend, or nothing. */
const spendOf = (rows: ReadonlyArray<Assignment>) => {
  const spend = sumUsage(rows)
  return spend === undefined ? {} : { spend: usageView(spend) }
}

const staleReadyOf = (
  assignments: Snapshot["project"]["assignments"],
  intents: Snapshot["project"]["intents"],
) => {
  const openRevisions = new Map(
    intents
      .filter((intent) => intent.state === "Open")
      .map((intent) => [intent.id, intent.revision]),
  )
  return byId(
    assignments.filter((row) => {
      const live = openRevisions.get(row.intentId)
      return row.state === "Ready" && live !== undefined && row.intentRevision !== live
    }),
  ).map((row) => ({
    id: row.id,
    role: roleOfAssignment(row),
    rev: row.intentRevision,
    liveRev: openRevisions.get(row.intentId) ?? row.intentRevision,
    intent: row.intentId,
    objective: oneLine(row.objective),
  }))
}

const STALE_READY_NEXT =
  "close stale Ready Assignments (planned against an older revision, they cannot start): holyagent-cli assignment close <id> --outcome stopped, then plan a new one if still needed"

/**
 * Renders a core state snapshot as the CLI status view. The Intent in use shows its status (first,
 * before the objective), its objective, the number of requirements and assumptions, its goal
 * criteria and its Running, unaccepted and stale Ready Assignments; the lists of requirements and
 * assumptions stay in `intent show`. With `spend`, each Intent's row also carries what its agents
 * spent (the `status` command); the context a session starts with leaves it out. The Intents are
 * listed by ship timing (specific releases from the earliest, then `future`, then `whenever`, then
 * those with none), by id within each; with `requireShip` (the project setting
 * `intents.requireShip`) an Intent with no ship timing says it is missing. `statusChars` keeps the
 * first lines of the status within that many characters; without it the status is whole and keeps
 * its lines, for a caller that cuts it. `statusAt` is when it was written.
 */
export const statusFrom = (
  snapshot: Snapshot,
  options: {
    readonly spend?: boolean
    readonly requireShip?: boolean
    readonly statusChars?: number
    readonly statusAt?: string | undefined
  } = {},
) => {
  const open = byId(snapshot.project.intents.filter((intent) => intent.state === "Open")).toSorted(
    (a, b) => compareShip(a.ship, b.ship),
  )
  const openIds = new Set(open.map((intent) => intent.id))
  const live = byId(snapshot.project.assignments.filter((row) => openIds.has(row.intentId)))
  const waiting = (id: string) => live.filter((row) => row.intentId === id)
  const isRunning = (row: (typeof live)[number]) => row.state === "Running"
  const isUnaccepted = (row: (typeof live)[number]) =>
    row.state === "Succeeded" && row.acceptance === undefined
  const stale = staleReadyOf(live, open)
  const active = intentInUse(snapshot)
  const inUse = active?.id
  // The Assignments are listed for the Intent in use only; each other open Intent gets counts, so
  // the root sees that work waits there without reading it.
  const mine = live.filter((row) => row.intentId === inUse)
  const myStale = stale
    .filter((row) => row.intent === inUse)
    .map(({ id, role, rev, objective }) => ({ id, role, rev, objective }))
  return {
    intents: open.map(({ id, revision, objective, ship, parked, status, requirements, goal }) => {
      const otherStale = stale.filter((row) => row.intent === id).length
      return {
        id,
        revision,
        ...(id === inUse && status !== undefined
          ? present({
              status:
                options.statusChars === undefined
                  ? status
                  : firstLines(status, options.statusChars),
              statusAt: options.statusAt,
            })
          : {}),
        objective: oneLine(objective),
        ...(ship === undefined
          ? options.requireShip === true
            ? { ship: SHIP_MISSING }
            : {}
          : { ship }),
        // What the Intent's agents spent, as measured when their Assignments closed; absent until one is.
        ...(options.spend === true
          ? spendOf(snapshot.project.assignments.filter((row) => row.intentId === id))
          : {}),
        ...(id === inUse
          ? present({
              requirements: requirements.length === 0 ? undefined : requirements.length,
              assumptions:
                goal === undefined || goal.assumptions.length === 0
                  ? undefined
                  : goal.assumptions.length,
            })
          : {}),
        // A parked Intent is open on purpose: the user left it unsolved, with this reason.
        ...(parked === undefined ? {} : { parked: oneLine(parked.reason) }),
        ...(id === inUse
          ? {}
          : {
              running: waiting(id).filter(isRunning).length,
              unaccepted: waiting(id).filter(isUnaccepted).length,
              ...(otherStale === 0 ? {} : { staleReady: otherStale }),
            }),
      }
    }),
    ...present({
      inUse,
      goal: active?.goal === undefined ? undefined : goalSummary(active.goal),
      running: mine
        .filter(isRunning)
        .map(assignmentRow)
        .map(({ id, role, agent, launch, objective }) => ({ id, role, agent, launch, objective })),
      unaccepted: mine
        .filter(isUnaccepted)
        .map(assignmentRow)
        .map(({ id, role, rev, launch, objective }) => ({ id, role, rev, launch, objective })),
      staleReady: myStale,
      next: myStale.length === 0 ? undefined : STALE_READY_NEXT,
    }),
  }
}

/**
 * Renders Running Assignments and, when `intents` is given, stale Ready Assignments (planned
 * against an older revision of an open Intent) for reconciliation.
 */
export const reconcileRows = (
  rows: Snapshot["project"]["assignments"],
  words: HostWords,
  intents: Snapshot["project"]["intents"] = [],
) => {
  const running = byId(rows.filter((row) => row.state === "Running"))
  const staleReady = staleReadyOf(rows, intents).map(({ id, role, rev, liveRev, intent }) => ({
    id,
    role,
    rev,
    liveRev,
    intent,
  }))
  const next = [
    ...(running.length === 0
      ? []
      : [
          `close as interrupted only an agent confirmed gone (${words.confirmGone}; an exited parent session proves nothing): holyagent-cli assignment close <id> --outcome interrupted`,
        ]),
    ...(staleReady.length === 0 ? [] : [STALE_READY_NEXT]),
  ]
  return {
    running: running.map((row) => ({
      id: row.id,
      role: roleOfAssignment(row),
      agent: runnerOf(row),
      launch: launchOfAssignment(row) ?? null,
      startedAt: row.specialist?.startedAt ?? null,
    })),
    ...present({
      staleReady,
      next: next.length === 0 ? undefined : next.join("; "),
    }),
  }
}
