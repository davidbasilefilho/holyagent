import { lstat, mkdir, readdir, readFile, rename, rm, rmdir } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Effect, type Schema } from "effect"

import { Assignment } from "../domain/assignment.ts"
import { Intent } from "../domain/intent.ts"
import { BranchRecord, PullRecord } from "../domain/links.ts"
import { CorruptRecord, type StateIo } from "./errors.ts"
import { hasCode, io, readJson } from "./files.ts"
import {
  assignmentFile,
  branchFile,
  intentFolder,
  legacyAssignmentFile,
  legacyBranchFile,
  legacyIntentFolder,
  legacyPullFile,
  pullFile,
} from "./layout.ts"

/** One path that moved: the old name and the new name, both absolute. */
export interface Rename {
  readonly from: string
  readonly to: string
}

const entriesOf = (path: string) =>
  io(path, () => readdir(path, { withFileTypes: true })).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT") || hasCode(error.cause, "ENOTDIR"),
      () => Effect.succeed([]),
    ),
  )

const exists = (path: string) =>
  io(path, () => lstat(path)).pipe(
    Effect.as(true),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed(false),
    ),
  )

/** Moves a file; a target that already holds the same bytes is the same record, so the source goes. */
const moveFile = (from: string, to: string): Effect.Effect<void, StateIo | CorruptRecord> =>
  Effect.gen(function* () {
    if (!(yield* exists(to))) {
      yield* io(to, () => mkdir(dirname(to), { recursive: true }))
      yield* io(from, () => rename(from, to))
      return
    }
    const [a, b] = yield* Effect.all([io(from, () => readFile(from)), io(to, () => readFile(to))])
    if (!a.equals(b))
      return yield* new CorruptRecord({
        path: from,
        reason: `the record exists under both names with different content; delete the copy you do not want, ${to} or this one`,
      })
    yield* io(from, () => rm(from))
  })

/** Moves a folder, merging into one that already exists, file by file. */
const moveFolder = (from: string, to: string): Effect.Effect<void, StateIo | CorruptRecord> =>
  Effect.gen(function* () {
    if (!(yield* exists(to))) {
      yield* io(to, () => mkdir(dirname(to), { recursive: true }))
      yield* io(from, () => rename(from, to))
      return
    }
    for (const entry of yield* entriesOf(from))
      yield* entry.isDirectory()
        ? moveFolder(join(from, entry.name), join(to, entry.name))
        : moveFile(join(from, entry.name), join(to, entry.name))
    yield* io(from, () => rmdir(from))
  })

/** A record file that does not decode is left for the loader to report, not for the migration. */
const readable = <A>(read: Effect.Effect<A | undefined, StateIo | CorruptRecord>) =>
  read.pipe(
    Effect.catchIf(
      (error): error is CorruptRecord => error._tag === "CorruptRecord",
      () => Effect.succeed(undefined),
    ),
  )

/** Renames the old-named record files of one kind in an Intent folder, noting each in `renamed`. */
const renameRecords = <S extends Schema.Decoder<unknown>>(
  folder: string,
  kind: "assignments" | "branches" | "pulls",
  schema: S,
  renamed: Array<Rename>,
  moveOf: (record: S["Type"]) => Rename,
) =>
  Effect.gen(function* () {
    for (const file of yield* entriesOf(join(folder, kind))) {
      if (!file.isFile() || !file.name.endsWith(".json")) continue
      const path = join(folder, kind, file.name)
      const record = yield* readable(readJson(schema, path))
      if (record === undefined) continue
      const move = moveOf(record)
      if (path !== move.from || move.from === move.to) continue
      yield* moveFile(move.from, move.to)
      renamed.push(move)
    }
  })

/**
 * Gives every record folder and file under the state folder the name that leaves out its kind
 * (`intents/<slug>-<id without intent->`, `assignments/<role-task>-<slug>-<id without
 * assignment->.json`, `branches/<id without branch->.json`, `pulls/<id without pull->.json`) and
 * returns what moved.
 *
 * A path is renamed only when it sits exactly where the old naming puts its own record, so a file
 * the user placed elsewhere or one that does not decode stays where it is. The ids inside the
 * records are not touched. Each rename is one atomic step in the same filesystem, so a run that
 * stopped half way is finished by the next one and a run on a migrated tree changes nothing. A
 * record that exists under both names with different bytes (two clones that each wrote it) fails
 * with CorruptRecord and moves nothing further. Call it under the state lock.
 */
export const renameLegacyNames = (directory: string) =>
  Effect.gen(function* () {
    const renamed: Array<Rename> = []
    const intentsFolder = join(directory, "intents")
    for (const entry of yield* entriesOf(intentsFolder)) {
      if (!entry.isDirectory()) continue
      const folder = join(intentsFolder, entry.name)
      const intent = yield* readable(readJson(Intent, join(folder, "intent.json")))
      if (intent === undefined) continue
      const current = intentFolder(directory, intent)
      if (folder === legacyIntentFolder(directory, intent)) {
        yield* moveFolder(folder, current)
        renamed.push({ from: folder, to: current })
      } else if (folder !== current) continue
      yield* renameRecords(current, "assignments", Assignment, renamed, (record) => ({
        from: legacyAssignmentFile(current, record),
        to: assignmentFile(current, record),
      }))
      yield* renameRecords(current, "branches", BranchRecord, renamed, (record) => ({
        from: legacyBranchFile(current, record),
        to: branchFile(current, record),
      }))
      yield* renameRecords(current, "pulls", PullRecord, renamed, (record) => ({
        from: legacyPullFile(current, record),
        to: pullFile(current, record),
      }))
    }
    return renamed as ReadonlyArray<Rename>
  })
