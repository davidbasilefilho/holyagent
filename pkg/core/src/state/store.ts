import { join, relative } from "node:path"

import { Effect, Schedule } from "effect"

import { Assignment } from "../domain/assignment.ts"
import { Intent } from "../domain/intent.ts"
import { BranchRecord, type Links, PullRecord } from "../domain/links.ts"
import { type Person, type Reports, reportsFor } from "../domain/personal-fact.ts"
import type { Change, Project } from "../domain/project.ts"
import { CorruptRecord, StateIo } from "./errors.ts"
import { commitFile, encodeJson, type File, hasCode, io, readJson } from "./files.ts"
import { discardLaunchNotes, overlayLaunches, type Overlaid, pendingLaunches } from "./launches.ts"
import {
  assignmentFile,
  branchFile,
  intentFile,
  intentFolder,
  legacyAssignmentFile,
  legacyBranchFile,
  legacyIntentFolder,
  legacyPullFile,
  pullFile,
} from "./layout.ts"
import { encodeLocal, type Local, type LocalChange, readLocal } from "./local.ts"
import { deadlineIn, HOOK_WAIT_MS, type Patience, STATE_PATIENCE, withStateLock } from "./lock.ts"
import { renameLegacyNames } from "./migration-names.ts"
import { personHere, requireImpersonal } from "./person.ts"
import { recordTouched } from "./reminders.ts"
import { scanMatching } from "./scan.ts"
import { statusTimeFile } from "./status-time.ts"
import { commitState, type Environment, type Resolved } from "./tree.ts"

/** The relative paths below the state folder that match, in a stable order. */
const scan = (directory: string, pattern: string) =>
  io(directory, () => scanMatching(directory, pattern)).pipe(
    Effect.map((paths) => paths.toSorted()),
    // A project that never stored anything has no state folder yet.
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed([] as ReadonlyArray<string>),
    ),
  )

/**
 * Whether a load met a record under its old name, which still loads (see {@link requireLocation})
 * and which the next locked access renames.
 */
export interface Legacy {
  seen: boolean
}

/**
 * Fails unless the file sits where the record says it belongs, since a write would go there. The
 * name from before records dropped their kind is accepted too, so a tree that was only partly
 * renamed still loads, and noted in `legacy`.
 */
const requireLocation = (
  path: string,
  expected: string,
  legacy: Legacy,
  old: ReadonlyArray<string>,
) => {
  if (path === expected) return Effect.void
  if (!old.includes(path))
    return Effect.fail(new CorruptRecord({ path, reason: `the record belongs in ${expected}` }))
  legacy.seen = true
  return Effect.void
}

/** The folders an Intent may sit in: the current name first, then the old one. */
const folderNames = (directory: string, intent: Intent) => ({
  current: intentFolder(directory, intent),
  old: legacyIntentFolder(directory, intent),
})

/**
 * How many record files are read at once. The state holds a file for every Assignment ever made, so
 * reading them one after the other makes every command as slow as the history is long.
 */
const READ_CONCURRENCY = 16

const loadIntents = (directory: string, legacy: Legacy) =>
  Effect.gen(function* () {
    const read = yield* Effect.forEach(
      yield* scan(directory, "intents/*/intent.json"),
      (file) =>
        Effect.gen(function* () {
          const path = join(directory, file)
          const intent = yield* readJson(Intent, path)
          if (intent === undefined) return []
          const { current, old } = folderNames(directory, intent)
          yield* requireLocation(path, join(current, "intent.json"), legacy, [
            join(old, "intent.json"),
          ])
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
  legacy: Legacy,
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
          const { current, old } = folderNames(directory, intent)
          yield* requireLocation(path, assignmentFile(current, assignment), legacy, [
            legacyAssignmentFile(current, assignment),
            assignmentFile(old, assignment),
            legacyAssignmentFile(old, assignment),
          ])
          return [assignment]
        }),
      { concurrency: READ_CONCURRENCY },
    )
    return read.flat()
  })

const loadLinks = (directory: string, intents: ReadonlyArray<Intent>, legacy: Legacy) =>
  Effect.gen(function* () {
    const branches: Array<BranchRecord> = []
    const pulls: Array<PullRecord> = []
    for (const intent of intents) {
      const { current, old } = folderNames(directory, intent)
      for (const folder of [current, old]) {
        const prefix = relative(directory, folder)
        for (const file of yield* scan(directory, `${prefix}/branches/*.json`)) {
          const path = join(directory, file)
          const record = yield* readJson(BranchRecord, path)
          if (record === undefined) continue
          yield* requireLocation(path, branchFile(current, record), legacy, [
            legacyBranchFile(current, record),
            branchFile(old, record),
            legacyBranchFile(old, record),
          ])
          if (record.intentId !== intent.id)
            return yield* new CorruptRecord({ path, reason: `the record belongs to ${intent.id}` })
          branches.push(record)
        }
        for (const file of yield* scan(directory, `${prefix}/pulls/*.json`)) {
          const path = join(directory, file)
          const record = yield* readJson(PullRecord, path)
          if (record === undefined) continue
          yield* requireLocation(path, pullFile(current, record), legacy, [
            legacyPullFile(current, record),
            pullFile(old, record),
            legacyPullFile(old, record),
          ])
          if (record.intentId !== intent.id)
            return yield* new CorruptRecord({ path, reason: `the record belongs to ${intent.id}` })
          pulls.push(record)
        }
      }
    }
    return { branches, pulls } satisfies Links
  })

/**
 * Reads and validates every Intent and Assignment under the state folder. Each file must decode
 * strictly and sit at the path its own fields name (`intents/<slug>-<id without
 * intent->/intent.json`, `.../assignments/<role-task>-<slug>-<id without assignment->.json`) or at
 * the name from before the ids lost their kind, and an Assignment must belong to an Intent that
 * exists; a file that does not is reported with its path. A folder with nothing in it is an empty
 * project. A record under an old name sets `legacy.seen`.
 */
export const loadProject = (directory: string, legacy: Legacy = { seen: false }) =>
  Effect.gen(function* () {
    const intents = yield* loadIntents(directory, legacy)
    const assignments = yield* loadAssignments(
      directory,
      yield* scan(directory, "intents/*/assignments/*.json"),
      intents,
      legacy,
    )
    return { intents, assignments } satisfies Project
  })

/**
 * Like {@link loadProject}, but for the open Intents only: every Intent file is read to see its
 * state, while Assignment files are read only under the open ones, so the cost does not grow with
 * closed history. The checks on what is read are the same; closed Intents and their Assignments are
 * left out and not validated.
 */
export const loadOpenProject = (directory: string, legacy: Legacy = { seen: false }) =>
  Effect.gen(function* () {
    const intents = (yield* loadIntents(directory, legacy)).filter(
      (intent) => intent.state === "Open",
    )
    const relatives = yield* Effect.forEach(intents, (intent) => {
      const { current, old } = folderNames(directory, intent)
      return Effect.forEach([current, old], (folder) =>
        scan(directory, `${relative(directory, folder)}/assignments/*.json`),
      ).pipe(Effect.map((rows) => rows.flat()))
    })
    const assignments = yield* loadAssignments(directory, relatives.flat(), intents, legacy)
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

/** Makes the change of a transition from what was read. `reports` takes in the text of a report. */
export type Transition<A extends StateChange, E> = (
  snapshot: Snapshot,
  reports: Reports,
) => Effect.Effect<A, E>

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
const readOverlaid = (
  directory: string,
  load: typeof loadProject = loadProject,
  legacy: Legacy = { seen: false },
) =>
  Effect.gen(function* () {
    const loaded = yield* load(directory, legacy)
    const links = yield* loadLinks(directory, loaded.intents, legacy)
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

/**
 * Renames the records that still carry their kind in their names (see {@link renameLegacyNames}) and
 * commits the renames as one commit on the state branch (nothing is committed in the other modes,
 * see {@link commitState}). Returns whether anything was renamed. Call it under the state lock.
 */
const migrateNames = (directory: string, env: Environment, resolved?: Resolved) =>
  Effect.uninterruptible(
    Effect.gen(function* () {
      const renamed = yield* renameLegacyNames(directory)
      if (renamed.length === 0) return false
      yield* commitState(
        directory,
        env,
        `chore(state): rename ${renamed.length} records without their kind`,
        [],
        resolved,
      )
      return true
    }),
  )

/**
 * Reads the state, and when a record sits under an old name, takes the state lock to rename the old
 * names (see {@link migrateNames}) and reads again. The wait for the lock is bounded like a hook's:
 * a busy lock or a state folder that cannot be written leaves the names for a later access, and the
 * read is served as it was, since a record under either name loads.
 */
const readSnapshot = (directory: string, load: typeof loadProject = loadProject) =>
  Effect.gen(function* () {
    const legacy: Legacy = { seen: false }
    const { snapshot } = yield* readOverlaid(directory, load, legacy)
    if (!legacy.seen) return snapshot
    const patience = yield* deadlineIn(HOOK_WAIT_MS)
    const migrated = yield* withStateLock(directory, migrateNames(directory, {}), patience).pipe(
      Effect.catchIf(
        (error) => error._tag === "StateLocked" || error._tag === "StateIo",
        () => Effect.succeed(false),
      ),
    )
    return migrated ? (yield* readOverlaid(directory, load)).snapshot : snapshot
  })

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
const persist = (
  directory: string,
  snapshot: Snapshot,
  change: StateChange,
  person: Person | undefined,
) =>
  Effect.gen(function* () {
    const { project, links } = snapshot
    for (const [now, before] of [
      [change.intents, project.intents],
      [change.assignments?.map(withoutWorkTree), project.assignments],
      [change.branches, links.branches],
      [change.pulls, links.pulls],
    ] as const)
      for (const record of now ?? [])
        yield* requireImpersonal(
          person,
          before.find(({ id }) => id === record.id),
          record,
        )
    const intents = [...(change.intents ?? []), ...project.intents]
    const files: Array<File> = []
    for (const intent of change.intents ?? []) {
      const before = project.intents.find(({ id }) => id === intent.id)
      files.push(
        { path: intentFile(directory, intent), content: yield* encodeJson(Intent, intent) },
        ...(yield* statusTimeFile(directory, intent, before)),
      )
    }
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
 * only the records and local files it changed (see {@link requireImpersonal} for what a record that
 * is published may not say), and commit the changed records on the state branch (see
 * {@link commitState}; nothing is committed outside the state worktree or when only local files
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
  transition: Transition<A, E>,
  env: Environment = {},
  patience: Patience = STATE_PATIENCE,
  resolved?: Resolved,
  after?: (result: A) => Effect.Effect<void>,
  authorize: Effect.Effect<void, E> = Effect.void,
) =>
  withStateLock(
    directory,
    Effect.gen(function* () {
      const legacy: Legacy = { seen: false }
      let read = yield* readOverlaid(directory, loadProject, legacy)
      // Renamed under the lock this transition holds, before it writes records under the new names.
      if (legacy.seen && (yield* migrateNames(directory, env, resolved)))
        read = yield* readOverlaid(directory)
      const { snapshot, overlaid } = read
      const person = yield* personHere(directory, env, resolved)
      const result = yield* transition(snapshot, reportsFor(person))
      const written = withLaunches(result, snapshot, overlaid)
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          yield* persist(directory, snapshot, written, person)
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
