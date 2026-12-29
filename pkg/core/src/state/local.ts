import { createHash } from "node:crypto"
import { lstat, readdir } from "node:fs/promises"
import { join } from "node:path"

import { Context, Effect, Schema } from "effect"

import { AssignmentId, IntentId } from "../domain/ids.ts"
import { Text } from "../domain/primitives.ts"
import { type Registry, SpecialistEntry } from "../domain/specialists.ts"
import { StateIo } from "./errors.ts"
import { commitFile, encodeJson, type File, hasCode, io, readJson, readText } from "./files.ts"
import { localFile } from "./layout.ts"

// Per-clone state: files under `local/` that version control never sees. They hold what means
// nothing on another machine, such as the ids of launched specialists.

const ActiveIntentFile = Schema.Struct({ intentId: IntentId })
const SpecialistsFile = Schema.Struct({ specialists: Schema.Array(SpecialistEntry) })
const WorkTreesFile = Schema.Struct({ workTrees: Schema.Record(AssignmentId, Text) })

/**
 * The top-level folder of the work tree a command runs in. The Intent in use is kept per work tree,
 * so sessions in different work trees of one clone never switch each other's Intent, while all
 * other state stays shared. It is a reference so the reads and writes of one command all see the
 * same work tree without every caller passing it; the CLI sets it for the run of a command, and
 * without it no Intent is in use.
 */
export const WorkTree = Context.Reference<string | undefined>("holyagent/state/WorkTree", {
  defaultValue: () => undefined,
})

/**
 * The id of the session a command runs in. A session that works in several work trees chose its
 * Intent in one of them, or found it chosen there, and that Intent then holds in the others that
 * made no choice.
 */
export const Session = Context.Reference<string | undefined>("holyagent/state/Session", {
  defaultValue: () => undefined,
})

/**
 * A short key for the top-level folder of a work tree: a hash of its path, which names the file of
 * its Intent in use and marks the work tree an Assignment runs in.
 */
export const workTreeKey = (workTree: string): string =>
  createHash("sha1").update(workTree).digest("hex").slice(0, 16)

/** The file that holds the Intent in use of a work tree, named by its {@link workTreeKey}. */
const activeIntentFile = (directory: string, workTree: string): string =>
  localFile(directory, `active-intent/${workTreeKey(workTree)}.json`)

/** The file that holds the Intent a session last put in use, in whichever work tree. */
const sessionIntentFile = (directory: string, sessionId: string): string =>
  localFile(directory, `active-intent/session-${sessionId}.json`)

/** The file the Intent in use was kept in before it was kept per work tree: one for the clone. */
const LEGACY_ACTIVE_INTENT = "active-intent.json"

/** The per-clone state. */
export interface Local {
  /**
   * The Intent the calling work tree works on, absent when it made no choice; it may have closed or
   * gone since.
   */
  readonly activeIntent?: string
  /** The Intent the calling session last put in use, for a work tree that made no choice. */
  readonly sessionIntent?: string
  readonly specialists: Registry
  /**
   * The key of the work tree each Running Assignment was dispatched from (see {@link workTreeKey}),
   * by Assignment id. It lives here and not in the Assignment record, because an older plugin
   * refuses a record with a key it does not know, and a work tree means nothing on another clone.
   */
  readonly workTrees: Readonly<Record<string, string>>
}

/**
 * Refuses a folder of the state worktree that is not a real directory, with `reason` (what the link
 * would break). The state worktree can come from a remote, which could commit the folder as a link,
 * and every write into it would then leave the worktree. A folder that does not exist yet is fine:
 * it is created as a real one.
 */
export const requireRealDirectory = (folder: string, reason: string) =>
  io(folder, () => lstat(folder)).pipe(
    Effect.flatMap((info) =>
      info.isDirectory() && !info.isSymbolicLink()
        ? Effect.void
        : Effect.fail(new StateIo({ path: folder, cause: reason })),
    ),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT") || hasCode(error.cause, "ENOTDIR"),
      () => Effect.void,
    ),
  )

/**
 * Refuses a `local/` folder that is not a real directory. The folder sits in the state worktree,
 * and a state branch fetched from a remote could commit it as a link, which would send every
 * per-clone write (the lock, the reminder records, the launch notes, the Intent in use) to wherever
 * the link points. A folder that does not exist yet is fine: it is created as a real one.
 */
export const requireRealLocalDirectory = (directory: string) =>
  requireRealDirectory(
    localFile(directory, ""),
    "the per-clone folder must be a real directory, not a link or a file, because writes into it would leave the state worktree; remove it",
  )

/**
 * Makes the `local/` folder and, on first use, its `.gitignore` holding `*`, so nothing in it is
 * ever committed (the ignore file ignores itself too). Every writer of the folder comes through
 * here, so {@link requireRealLocalDirectory} guards them all.
 */
export const ensureLocalDirectory = <E = never>(
  directory: string,
  authorize: Effect.Effect<void, E> = Effect.void,
) => {
  const ignore = localFile(directory, ".gitignore")
  return requireRealLocalDirectory(directory).pipe(
    Effect.andThen(readText(ignore)),
    Effect.flatMap((text) =>
      text !== undefined ? Effect.void : authorize.pipe(Effect.andThen(commitFile(ignore, "*\n"))),
    ),
  )
}

const AskedWorkTreeFile = Schema.Struct({ workTree: Text })

/** The file that keeps the work tree a dispatch asked for, one for each Assignment. */
const askedWorkTreeFile = (directory: string, assignmentId: string): string =>
  localFile(directory, `asked-work-trees/${assignmentId}.json`)

/**
 * The work tree a dispatch or start of the Assignment last asked for by name, `undefined` when none
 * did. An Assignment can be Ready again after it was dispatched (its launch failed, or the machine
 * had no room), and the next dispatch by id then has to go to the same place.
 */
export const readAskedWorkTree = (directory: string, assignmentId: string) =>
  readJson(AskedWorkTreeFile, askedWorkTreeFile(directory, assignmentId)).pipe(
    Effect.map((file) => file?.workTree),
  )

/** Keeps the work tree a dispatch or start asked for; see {@link readAskedWorkTree}. */
export const keepAskedWorkTree = (directory: string, assignmentId: string, workTree: string) =>
  Effect.gen(function* () {
    yield* ensureLocalDirectory(directory)
    yield* commitFile(
      askedWorkTreeFile(directory, assignmentId),
      yield* encodeJson(AskedWorkTreeFile, { workTree }),
    )
  })

/**
 * Reads the per-clone state, with the Intent in use of the current {@link WorkTree}, else the one
 * shared choice an older version kept; a file that was never written reads as empty.
 */
export const readLocal = (directory: string) =>
  Effect.gen(function* () {
    const workTree = yield* WorkTree
    const own =
      workTree === undefined
        ? undefined
        : yield* readJson(ActiveIntentFile, activeIntentFile(directory, workTree))
    // A clone that came from a version with one shared choice keeps it until a work tree makes its own.
    const active =
      own ?? (yield* readJson(ActiveIntentFile, localFile(directory, LEGACY_ACTIVE_INTENT)))
    const session = yield* Session
    const chosen =
      session === undefined
        ? undefined
        : yield* readJson(ActiveIntentFile, sessionIntentFile(directory, session))
    const specialists = yield* readJson(SpecialistsFile, localFile(directory, "specialists.json"))
    const workTrees = yield* readJson(WorkTreesFile, localFile(directory, "work-trees.json"))
    return {
      ...(active === undefined ? {} : { activeIntent: active.intentId }),
      ...(chosen === undefined ? {} : { sessionIntent: chosen.intentId }),
      specialists: specialists?.specialists ?? [],
      workTrees: workTrees?.workTrees ?? {},
    } satisfies Local
  })

/** Keeps an Intent as the one a session works on; see {@link Session}. */
export const keepSessionIntent = (directory: string, sessionId: string, intentId: string) =>
  encodeJson(ActiveIntentFile, { intentId }).pipe(
    Effect.flatMap((text) => commitFile(sessionIntentFile(directory, sessionId), text)),
  )

/**
 * Whether a session put the Intent in use, for a caller that has it only because no other is open.
 * A choice nobody can read counts as none.
 */
export const isSessionIntent = (directory: string, intentId: string) => {
  const folder = localFile(directory, "active-intent")
  return io(folder, () => readdir(folder)).pipe(
    Effect.flatMap((names) =>
      Effect.forEach(
        names.filter((name) => /^session-.+\.json$/.test(name)),
        (name) =>
          readJson(ActiveIntentFile, join(folder, name)).pipe(
            Effect.map((choice) => choice?.intentId === intentId),
            Effect.orElseSucceed(() => false),
          ),
      ),
    ),
    Effect.map((found) => found.includes(true)),
    Effect.orElseSucceed(() => false),
  )
}

/**
 * What to change in the per-clone state; an absent field stays as it is. The Intent in use is set
 * for the current {@link WorkTree}.
 */
export interface LocalChange {
  readonly activeIntent?: string
  readonly specialists?: Registry
  readonly workTrees?: Readonly<Record<string, string>>
}

/** Encodes the per-clone files named in the change, without writing anything. */
export const encodeLocal = (directory: string, change: LocalChange) =>
  Effect.gen(function* () {
    const files: Array<File> = []
    if (change.activeIntent !== undefined) {
      const workTree = yield* WorkTree
      if (workTree === undefined)
        return yield* new StateIo({
          path: directory,
          cause: "No work tree to keep the Intent in use for",
        })
      const session = yield* Session
      const content = yield* encodeJson(ActiveIntentFile, { intentId: change.activeIntent })
      files.push({ path: activeIntentFile(directory, workTree), content })
      if (session !== undefined)
        files.push({ path: sessionIntentFile(directory, session), content })
    }
    if (change.specialists !== undefined)
      files.push({
        path: localFile(directory, "specialists.json"),
        content: yield* encodeJson(SpecialistsFile, { specialists: change.specialists }),
      })
    if (change.workTrees !== undefined)
      files.push({
        path: localFile(directory, "work-trees.json"),
        content: yield* encodeJson(WorkTreesFile, { workTrees: change.workTrees }),
      })
    return files
  })
