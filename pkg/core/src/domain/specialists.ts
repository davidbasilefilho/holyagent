import { Effect, Schema } from "effect"

import { type Assignment, relatedIds } from "./assignment.ts"
import { SpecialistMismatch } from "./errors.ts"
import { AgentId, AssignmentId } from "./ids.ts"
import {
  claudeLaunchCheck,
  type LaunchedModel,
  launchedFields,
  launchedModel,
  type ModelHost,
} from "./launch.ts"
import { Text, Timestamp } from "./primitives.ts"
import { IntendedLaunch, RoleTask, RecordedTier } from "./route.ts"

/** What the registry remembers of one recorded specialist. */
export const SpecialistEntry = Schema.Struct({
  agentId: AgentId,
  roleTask: RoleTask,
  ...launchedFields,
  /**
   * The tier of the base agent it was launched as. Absent for an entry kept before launches
   * recorded it.
   */
  tier: Schema.optionalKey(RecordedTier),
  /** A requested launch identity, not an observation of what the host ran. */
  intendedLaunch: Schema.optionalKey(IntendedLaunch),
  /** The Assignments it worked on, in the order they were bound. */
  assignments: Schema.Array(AssignmentId),
  /** The Assignments those named as dependencies, independence or follow-up. */
  related: Schema.Array(AssignmentId),
  /** Every ownership path it touched. */
  paths: Schema.Array(Text),
  /**
   * The top-level folders of those paths, as earlier versions kept them. Nothing reads or writes it
   * now; the schema accepts it so a registry file that carries it still decodes.
   */
  domains: Schema.optionalKey(Schema.Array(Text)),
  lastFinishedAt: Schema.optionalKey(Timestamp),
  running: Schema.Boolean,
  /** Whether it was launched for a screen Assignment, with the screen tools; absent when not. */
  screen: Schema.optionalKey(Schema.Boolean),
}).check(claudeLaunchCheck)
/** One registered specialist. */
export type SpecialistEntry = typeof SpecialistEntry.Type

/** The specialists of this clone. */
export type Registry = ReadonlyArray<SpecialistEntry>

const union = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...new Set([...a, ...b]),
]

const update = (
  registry: Registry,
  agentId: string,
  change: (entry: SpecialistEntry) => SpecialistEntry,
): Registry => registry.map((entry) => (entry.agentId === agentId ? change(entry) : entry))

/**
 * Frees a specialist. With `finishedAt` it also stamps when its work ended. With `forget` it drops
 * that Assignment from its history, for a launch that never happened.
 */
export const releaseSpecialist = (
  registry: Registry,
  agentId: string,
  options: { readonly finishedAt?: string; readonly forget?: string } = {},
): Registry =>
  update(registry, agentId, (entry) => ({
    ...entry,
    running: false,
    assignments: entry.assignments.filter((id) => id !== options.forget),
    ...(options.finishedAt === undefined ? {} : { lastFinishedAt: options.finishedAt }),
  }))

/**
 * Drops a specialist whose work ended. Nothing reuses a finished specialist, so keeping its entry
 * would only grow the registry with every launch.
 */
export const finishSpecialist = (registry: Registry, agentId: string): Registry =>
  registry.filter((entry) => entry.agentId !== agentId)

const pinned = ({ model, effort }: { readonly [K in keyof LaunchedModel]?: string | undefined }) =>
  `${model ?? "unknown"}/${effort ?? "unknown"}`

/**
 * Binds a specialist to a running Assignment: registers it on first use, or marks the known one
 * running and extends its history, paths and relations. A known specialist keeps its role task,
 * model and effort, and cannot take a second Assignment while it is running another; binding it
 * again to the Assignment it already runs changes nothing, except that an entry of a Pi or Codex
 * agent from before the host was kept takes what that host ran. A specialist is registered with the
 * screen capability when its Assignment carries it, and a known one keeps that.
 */
export const bindSpecialist = (
  registry: Registry,
  assignment: Assignment,
  launch: {
    readonly agentId: string
    readonly host?: ModelHost | undefined
    readonly model?: string | undefined
    readonly effort?: string | undefined
    readonly tier?: RecordedTier | undefined
  },
) =>
  Effect.gen(function* () {
    const known = registry.find((entry) => entry.agentId === launch.agentId)
    const paths = assignment.ownershipPaths
    if (known === undefined)
      return [
        ...registry,
        {
          agentId: launch.agentId,
          roleTask: assignment.roleTask,
          ...launchedModel(launch),
          ...(launch.tier === undefined ? {} : { tier: launch.tier }),
          ...(assignment.specialist?.intendedLaunch === undefined
            ? {}
            : { intendedLaunch: assignment.specialist.intendedLaunch }),
          assignments: [assignment.id],
          related: relatedIds(assignment),
          paths,
          running: true,
          ...(assignment.screen === true ? { screen: true } : {}),
        },
      ] satisfies Registry
    if (
      assignment.specialist?.intendedLaunch !== undefined &&
      JSON.stringify(known.intendedLaunch) !== JSON.stringify(assignment.specialist.intendedLaunch)
    )
      return yield* new SpecialistMismatch({
        agentId: launch.agentId,
        detail: "the recorded intended launch identity is missing or differs",
      })
    const older = known.host === undefined && launch.host !== undefined
    if (
      known.roleTask !== assignment.roleTask ||
      (!older &&
        (known.host !== launch.host ||
          known.model !== launch.model ||
          known.effort !== launch.effort)) ||
      (known.screen === true) !== (assignment.screen === true)
    )
      return yield* new SpecialistMismatch({
        agentId: launch.agentId,
        detail: `registered as ${known.roleTask} on ${pinned(known)}${known.screen === true ? " with the screen capability" : ""}, not ${assignment.roleTask} on ${pinned(launch)}${assignment.screen === true ? " with the screen capability" : ""}`,
      })
    if (known.running && !known.assignments.includes(assignment.id))
      return yield* new SpecialistMismatch({
        agentId: launch.agentId,
        detail: "it is still running another Assignment",
      })
    return update(registry, launch.agentId, ({ host, model, effort, ...entry }) => ({
      ...entry,
      ...launchedModel(older ? launch : { host, model, effort }),
      running: true,
      assignments: union(entry.assignments, [assignment.id]),
      related: union(entry.related, relatedIds(assignment)),
      paths: union(entry.paths, paths),
    }))
  })
