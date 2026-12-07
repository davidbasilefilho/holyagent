import { join, relative, sep } from "node:path"

import { Effect, Schedule } from "effect"

import { Assignment } from "../domain/assignment.ts"
import { Intent } from "../domain/intent.ts"
import { BranchRecord, type Links, PullRecord } from "../domain/links.ts"
import { toPosix } from "../domain/paths.ts"
import type { Change, Project } from "../domain/project.ts"
import { CorruptRecord, StateIo } from "./errors.ts"
import { commitFile, encodeJson, type File, hasCode, io, readJson } from "./files.ts"
import { discardLaunchNotes, overlayLaunches, type Overlaid, pendingLaunches } from "./launches.ts"
import { assignmentFile, branchFile, intentFile, intentFolder, pullFile } from "./layout.ts"
import { encodeLocal, type Local, type LocalChange, readLocal } from "./local.ts"
import { type Patience, STATE_PATIENCE, withStateLock } from "./lock.ts"
import { recordTouched } from "./reminders.ts"
import { scanMatching } from "./scan.ts"
import { commitState, type Environment, type Resolved } from "./tree.ts"

/**
 * A glob pattern for `pattern` below `folder`. Glob patterns are `/`-separated and read `\` as an
 * escape, so a folder that `relative()` gave with Windows separators is converted first.
 */
export const globBelow = (folder: string, pattern: string, separator: string = sep) =>
  `${toPosix(folder, separator)}/${pattern}`

/**
 * The relative paths below the state folder that match, in a stable order and `/`-separated on
 * every platform.
 */
const scan = (directory: string, pattern: string) =>
  io(directory, () => scanMatching(directory, pattern)).pipe(
    Effect.map((paths) => paths.map((path) => toPosix(path)).toSorted()),
    // A project that never stored anything has no state folder yet.
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed([] as ReadonlyArray<string>),
    ),
  )

/** Fails unless the file sits where the record says it belongs, since a write would go there. */
const requireLocation = (path: string, expected: string) =>
  path === expected
    ? Effect.void
    : Effect.fail(new CorruptRecord({ path, reason: `the record belongs in ${expected}` }))

/**
 * How many record files are read at once. The state holds a file for every Assignment ever made, so
 * reading them one after the other makes every command as slow as the history is long.
 */
const READ_CONCURRENCY = 16

const loadIntents = (directory: string) =>
  Effect.gen(function* () {
    const read = yield* Effect.forEach(
      yield* scan(directory, "intents/*/intent.json"),
      (file) =>
        Effect.gen(function* () {
          const path = join(directory, file)
          const intent = yield* readJson(Intent, path)
          if (intent === undefined) return []
          yield* requireLocation(path, intentFile(directory, intent))
          return [intent]
        }),
      { concurrency: READ_CONCURRENCY },
    )
    return read.flat()
  })

const loadAssignments = (
  directory: string,
  relatives: ReadonlyArray<string>,
  intents: ReadonlyArray<Intent>,
) =>
  Effect.gen(function* () {
    const read = yield* Effect.forEach(
      relatives,
      (file) =>
        Effect.gen(function* () {
          const path = join(directory, file)
          const assignment = yield* readJson(Assignment, path)
          if (assignment === undefined) return []
          const intent = intents.find((candidate) => candidate.id === assignment.intentId)
          if (intent === undefined)
            return yield* new CorruptRecord({
              path,
              reason: `Intent ${assignment.intentId} does not exist`,
            })
          yield* requireLocation(path, assignmentFile(intentFolder(directory, intent), assignment))
          return [assignment]
        }),
      { concurrency: READ_CONCURRENCY },
    )
    return read.flat()
  })

const loadLinks = (directory: string, intents: ReadonlyArray<Intent>) =>
  Effect.gen(function* () {
    const branches: Array<BranchRecord> = []
    const pulls: Array<PullRecord> = []
    for (const intent of intents) {
      const folder = intentFolder(directory, intent)
      const prefix = relative(directory, folder)
      for (const file of yield* scan(directory, globBelow(prefix, "branches/*.json"))) {
        const path = join(directory, file)
        const record = yield* readJson(BranchRecord, path)
        if (record === undefined) continue
        yield* requireLocation(path, branchFile(folder, record))
        if (record.intentId !== intent.id)
          return yield* new CorruptRecord({ path, reason: `the record belongs to ${intent.id}` })
        branches.push(record)
      }
      for (const file of yield* scan(directory, globBelow(prefix, "pulls/*.json"))) {
        const path = join(directory, file)
        const record = yield* readJson(PullRecord, path)
        if (record === undefined) continue
        yield* requireLocation(path, pullFile(folder, record))
        if (record.intentId !== intent.id)
          return yield* new CorruptRecord({ path, reason: `the record belongs to ${intent.id}` })
        pulls.push(record)
      }
    }
    return { branches, pulls } satisfies Links
  })

/**
 * Reads and validates every Intent and Assignment under the state folder. Each file must decode
 * strictly and sit at the path its own fields name (`intents/<slug>-<id>/intent.json`,
 * `.../assignments/<role-task>-<slug>-<id>.json`), and an Assignment must belong to an Intent that
 * exists; a file that does not is reported with its path. A folder with nothing in it is an empty
 * project.
 */
export const loadProject = (directory: string) =>
  Effect.gen(function* () {
    const intents = yield* loadIntents(directory)
    const assignments = yield* loadAssignments(
      directory,
      yield* scan(directory, "intents/*/assignments/*.json"),
      intents,
    )
    return { intents, assignments } satisfies Project
  })

/**
 * Like {@link loadProject}, but for the open Intents only: every Intent file is read to see its
 * state, while Assignment files are read only under the open ones, so the cost does not grow with
 * closed history. The checks on what is read are the same; closed Intents and their Assignments are
 * left out and not validated.
 */
export const loadOpenProject = (directory: string) =>
  Effect.gen(function* () {
    const intents = (yield* loadIntents(directory)).filter((intent) => intent.state === "Open")
    const relatives = yield* Effect.forEach(intents, (intent) =>
      scan(
        directory,
        globBelow(relative(directory, intentFolder(directory, intent)), "assignments/*.json"),
      ),
    )
    const assignments = yield* loadAssignments(directory, relatives.flat(), intents)
    return { intents, assignments } satisfies Project
  })

/**
 * Everything the CLI reads: the versioned project, the branch and pull request records of its
 * Intents and this clone's local state.
 */
export interface Snapshot extends Local {
  readonly project: Project
  readonly links: Links
}

/**
 * The project with the work tree of each Running Assignment put back into its specialist, from the
 * per-clone file that keeps it (see {@link Local.workTrees}).
 */
const withWorkTrees = (project: Project, workTrees: Local["workTrees"]): Project => ({
  ...project,
  assignments: project.assignments.map((row) => {
    const workTree = workTrees[row.id]
    return row.state === "Running" && row.specialist !== undefined && workTree !== undefined
      ? { ...row, specialist: { ...row.specialist, workTree } }
      : row
  }),
})

/** The Assignment as its record holds it: without the work tree of its specialist. */
const withoutWorkTree = (row: Assignment): Assignment => {
  if (row.specialist?.workTree === undefined) return row
  const { workTree: _workTree, ...specialist } = row.specialist
  return { ...row, specialist }
}

/**
 * The work trees of the Running Assignments after `change`: a changed Assignment that is Running
 * keeps the work tree it carries, any other changed one drops its entry, and the rest stay.
 */
const nextWorkTrees = (current: Local["workTrees"], changed: ReadonlyArray<Assignment>) => {
  const touched = new Map(
    changed.map((row) => [row.id, row.state === "Running" ? row.specialist?.workTree : undefined]),
  )
  const kept = Object.entries(current).flatMap(([id, workTree]) => {
    const now = touched.has(id) ? touched.get(id) : workTree
    return now === undefined ? [] : [[id, now]]
  })
  const added = [...touched].filter(([id, workTree]) => workTree !== undefined && !(id in current))
  return Object.fromEntries([...kept, ...added]) as Local["workTrees"]
}

/**
 * Reads the whole state and lays the launch notes of the hooks over it (see `launches.ts`), which
 * `updateState` writes into the records while it holds the lock.
 */
const readOverlaid = (directory: string, load: typeof loadProject = loadProject) =>
  Effect.gen(function* () {
    const loaded = yield* load(directory)
    const links = yield* loadLinks(directory, loaded.intents)
    const local = yield* readLocal(directory)
    const overlaid = yield* overlayLaunches(
      withWorkTrees(loaded, local.workTrees),
      local.specialists,
      yield* pendingLaunches(directory),
    )
    return {
      snapshot: {
        ...local,
        specialists: overlaid.registry,
        project: overlaid.project,
        links,
      } satisfies Snapshot,
      overlaid,
    }
  })

const readSnapshot = (directory: string, load: typeof loadProject = loadProject) =>
  readOverlaid(directory, load).pipe(Effect.map(({ snapshot }) => snapshot))

const retryCorrupt = {
  schedule: Schedule.spaced("25 millis"),
  times: 3,
  while: (error: { readonly _tag: string }) => error._tag === "CorruptRecord",
} as const

/**
 * Reads the whole state without locking. A writer may be between two of its files, which reads as a
 * corrupt record for a moment, so a corrupt read is repeated a few times before it is reported.
 */
export const readState = (directory: string) =>
  readSnapshot(directory).pipe(Effect.retry(retryCorrupt))

/**
 * Reads the state of the open Intents only (see {@link loadOpenProject}), repeating as `readState`
 * does.
 */
export const readOpenState = (directory: string) =>
  readSnapshot(directory, loadOpenProject).pipe(Effect.retry(retryCorrupt))

/** What to write: the changed records of a transition and the per-clone files to update. */
export type StateChange = Change & Omit<LocalChange, "specialists" | "workTrees">

/**
 * Writes the changed records and local files. Everything is encoded and checked before the first
 * file is written, so a record that cannot be stored fails the whole change instead of leaving it
 * half done. Call it under the lock.
 */
const persist = (directory: string, snapshot: Snapshot, change: StateChange) =>
  Effect.gen(function* () {
    const { project } = snapshot
    const intents = [...(change.intents ?? []), ...project.intents]
    const files: Array<File> = []
    for (const intent of change.intents ?? [])
      files.push({
        path: intentFile(directory, intent),
        content: yield* encodeJson(Intent, intent),
      })
    for (const assignment of change.assignments ?? []) {
      const intent = intents.find((candidate) => candidate.id === assignment.intentId)
      if (intent === undefined)
        return yield* new StateIo({
          path: directory,
          cause: `Assignment ${assignment.id} names unknown Intent ${assignment.intentId}`,
        })
      files.push({
        path: assignmentFile(intentFolder(directory, intent), assignment),
        content: yield* encodeJson(Assignment, withoutWorkTree(assignment)),
      })
    }
    for (const record of change.branches ?? []) {
      const intent = intents.find((candidate) => candidate.id === record.intentId)
      if (intent === undefined)
        return yield* new StateIo({
          path: directory,
          cause: `Branch record ${record.id} names unknown Intent ${record.intentId}`,
        })
      files.push({
        path: branchFile(intentFolder(directory, intent), record),
        content: yield* encodeJson(BranchRecord, record),
      })
    }
    for (const record of change.pulls ?? []) {
      const intent = intents.find((candidate) => candidate.id === record.intentId)
      if (intent === undefined)
        return yield* new StateIo({
          path: directory,
          cause: `Pull request record ${record.id} names unknown Intent ${record.intentId}`,
        })
      files.push({
        path: pullFile(intentFolder(directory, intent), record),
        content: yield* encodeJson(PullRecord, record),
      })
    }
    const workTrees = nextWorkTrees(snapshot.workTrees, change.assignments ?? [])
    files.push(
      ...(yield* encodeLocal(directory, {
        ...(change.activeIntent === undefined ? {} : { activeIntent: change.activeIntent }),
        ...(change.registry === undefined ? {} : { specialists: change.registry }),
        ...(JSON.stringify(workTrees) === JSON.stringify(snapshot.workTrees) ? {} : { workTrees }),
      })),
    )
    for (const file of files) yield* commitFile(file.path, file.content)
  })

const MAX_LISTED = 4

/** The subject of the state commit for a change: the records it wrote, by kind and id. */
const describe = (change: StateChange): string => {
  const records = [
    ...(change.intents ?? []).map((intent) => `intent ${intent.id}`),
    ...(change.assignments ?? []).map((row) => `assignment ${row.id} ${row.state}`),
    ...(change.branches ?? []).map((row) => `branch ${row.branch} of ${row.intentId}`),
    ...(change.pulls ?? []).map((row) => `pull request ${row.number} of ${row.intentId}`),
  ]
  const shown = records.slice(0, MAX_LISTED).join(", ")
  const more = records.length - MAX_LISTED
  return `chore(state): record ${records.length === 0 ? "state" : shown}${more > 0 ? ` and ${more} more` : ""}`
}

/**
 * The change to write: the transition's own, plus the Assignments the launch notes recorded and the
 * registry they bound, which the transition (run on the snapshot with the notes laid over it)
 * leaves out when it did not touch them.
 */
const withLaunches = (change: StateChange, snapshot: Snapshot, overlaid: Overlaid): StateChange => {
  if (overlaid.recorded.length === 0) return change
  const own = new Set((change.assignments ?? []).map((row) => row.id))
  return {
    ...change,
    assignments: [
      ...overlaid.recorded.filter((row) => !own.has(row.id)),
      ...(change.assignments ?? []),
    ],
    registry: change.registry ?? snapshot.specialists,
  }
}

/**
 * Applies a transition under the state lock: lock, read, run the transition on what was read, write
 * only the records and local files it changed, and commit the changed records on the state branch
 * (see {@link commitState}; nothing is committed outside the state worktree or when only local files
 * changed). A transition that fails, or a record that cannot be encoded, writes nothing. The files
 * are then written one by one, so a crash between two leaves the earlier ones written; every file
 * on its own is whole. `env` is the environment git runs with for the commit; git's own (the
 * process environment) is always the base. `patience` is how long a busy lock is waited for (see
 * {@link withStateLock}); a plugin hook passes a deadline shared with its other locks to give up
 * inside the host's hook timeout. `resolved` is what `resolveState` found, which the commit then
 * need not read from git again.
 */
export const updateState = <A extends StateChange, E>(
  directory: string,
  transition: (snapshot: Snapshot) => Effect.Effect<A, E>,
  env: Environment = {},
  patience: Patience = STATE_PATIENCE,
  resolved?: Resolved,
  after?: (result: A) => Effect.Effect<void>,
  authorize: Effect.Effect<void, E> = Effect.void,
) =>
  withStateLock(
    directory,
    Effect.gen(function* () {
      const { snapshot, overlaid } = yield* readOverlaid(directory)
      const result = yield* transition(snapshot)
      const written = withLaunches(result, snapshot, overlaid)
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          yield* persist(directory, snapshot, written)
          if (
            written.intents !== undefined ||
            written.assignments !== undefined ||
            written.branches !== undefined ||
            written.pulls !== undefined
          )
            yield* commitState(directory, env, describe(written), [], resolved)
          // Only now are the notes in the records, so a failure above keeps them for the next try.
          yield* discardLaunchNotes(directory, overlaid.seen)
          // The session that made this change is the one the end-of-work reminder speaks to.
          yield* recordTouched(directory, env, result)
          if (after !== undefined) yield* after(result)
        }),
      )
      return result
    }),
    patience,
    authorize,
  )
