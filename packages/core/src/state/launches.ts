import { readdir, rm } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schedule, Schema } from "effect"

import type { Assignment } from "../domain/assignment.ts"
import { AgentId, AssignmentId } from "../domain/ids.ts"
import { claudeLaunchCheck, launchedFields, launchedModel } from "../domain/launch.ts"
import { record } from "../domain/lifecycle.ts"
import type { Project } from "../domain/project.ts"
import { AgentKind, Tier } from "../domain/route.ts"
import type { Registry } from "../domain/specialists.ts"
import { hasCode, io, readText, commitFile, encodeJson } from "./files.ts"
import { localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"

// A launch hook runs while other agents are launching and committing, and the state lock is held
// across each state commit, so a hook that waited for the lock could be killed first. It writes a
// note instead: one file per Assignment under `local/launches`, made through a rename like every
// state file, so it needs no lock. Every read of the state lays the notes over the Assignments they
// name, as if the launch had been recorded, and the next transition that holds the lock writes
// them into the records and removes them.

/** The launch of one Running Assignment as the hook saw it: what `assignment record` would bind. */
export const LaunchNote = Schema.Struct({
  assignmentId: AssignmentId,
  agentId: AgentId,
  ...launchedFields,
  /** The base agent the launch ran as, when the hook knew its type; absent in an older note. */
  tier: Schema.optionalKey(Tier),
  kind: Schema.optionalKey(AgentKind),
}).check(claudeLaunchCheck)
/** A decoded launch note. */
export type LaunchNote = typeof LaunchNote.Type

const launchesFolder = (directory: string) => localFile(directory, "launches")

const noteFile = (directory: string, assignmentId: string) =>
  join(launchesFolder(directory), `${assignmentId}.json`)

/**
 * Writes the note of a launch without taking any lock. A note for an Assignment that already has
 * one replaces it, as a second `assignment record` with another agent replaces the first.
 */
export const writeLaunchNote = (directory: string, note: LaunchNote) =>
  ensureLocalDirectory(directory).pipe(
    Effect.andThen(encodeJson(LaunchNote, note)),
    // The rename that replaces an earlier note of the Assignment can be refused for a moment on
    // Windows while another process reads that note.
    Effect.flatMap((text) =>
      commitFile(noteFile(directory, note.assignmentId), text).pipe(
        Effect.retry({ schedule: Schedule.spaced("25 millis"), times: 3 }),
      ),
    ),
  )

/**
 * A note as read, with the text it was read as, which tells {@link discardLaunchNotes} what to
 * remove.
 */
export interface PendingLaunch {
  readonly note: LaunchNote
  readonly text: string
}

/**
 * The notes waiting to be recorded, in Assignment id order. A folder that was never made has none,
 * and a file that is not a valid note is not one: it is left alone and laid over nothing.
 */
export const pendingLaunches = (directory: string) =>
  Effect.gen(function* () {
    const folder = launchesFolder(directory)
    const names = yield* io(folder, () => readdir(folder)).pipe(
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([] as ReadonlyArray<string>),
      ),
    )
    const read: Array<PendingLaunch> = []
    for (const name of names.filter((item) => item.endsWith(".json")).toSorted()) {
      // A note being replaced by its Assignment's next launch can be refused to a reader for a
      // moment on Windows; it is read by the next call, so it is skipped here, not a failure.
      const text = yield* readText(join(folder, name)).pipe(
        Effect.orElseSucceed((): string | undefined => undefined),
      )
      if (text === undefined) continue
      const note = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(LaunchNote), {
        onExcessProperty: "error",
      })(text).pipe(Effect.orElseSucceed(() => undefined))
      if (note !== undefined && `${note.assignmentId}.json` === name) read.push({ note, text })
    }
    return read
  })

/** What laying the pending notes over a snapshot produced. */
export interface Overlaid {
  readonly project: Project
  readonly registry: Registry
  /** The Assignments as recorded by the notes that applied, for the transition that writes them. */
  readonly recorded: ReadonlyArray<Assignment>
  /** Every note that was read, applied or not: the transition that wrote the records removes them. */
  readonly seen: ReadonlyArray<PendingLaunch>
}

/**
 * Lays the notes over the project and the registry with the same `record` transition that
 * `assignment record` runs. A note whose Assignment is gone, no longer Running or in a closed
 * Intent is ignored: there is nothing left to record.
 */
export const overlayLaunches = (
  project: Project,
  registry: Registry,
  pending: ReadonlyArray<PendingLaunch>,
) =>
  Effect.gen(function* () {
    let current = project
    let bound = registry
    const recorded: Array<Assignment> = []
    for (const { note } of pending) {
      const done = yield* record(current, bound, note.assignmentId, {
        launched: true,
        agentId: note.agentId,
        ...launchedModel(note),
        ...(note.tier === undefined ? {} : { tier: note.tier }),
        ...(note.kind === undefined ? {} : { kind: note.kind }),
      }).pipe(
        Effect.match({
          onFailure: () => undefined,
          onSuccess: (result) => result,
        }),
      )
      if (done === undefined) continue
      current = {
        ...current,
        assignments: current.assignments.map((row) =>
          row.id === done.assignment.id ? done.assignment : row,
        ),
      }
      bound = done.registry
      recorded.push(done.assignment)
    }
    return { project: current, registry: bound, recorded, seen: pending } satisfies Overlaid
  })

/**
 * Removes the notes that were read, unless one was rewritten since (a newer launch of the same
 * Assignment), which the next transition then writes. Never fails: a note left behind is applied
 * again, harmlessly, or ignored once its Assignment is closed.
 */
export const discardLaunchNotes = (directory: string, seen: ReadonlyArray<PendingLaunch>) =>
  Effect.forEach(
    seen,
    ({ note, text }) => {
      const file = noteFile(directory, note.assignmentId)
      return readText(file).pipe(
        Effect.flatMap((now) =>
          now === text ? io(file, () => rm(file, { force: true })) : Effect.void,
        ),
        Effect.ignore,
      )
    },
    { discard: true },
  )
