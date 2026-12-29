import { createHash } from "node:crypto"
import { readdir, rm, stat } from "node:fs/promises"
import { join } from "node:path"

import { Clock, Effect, Schema } from "effect"

import { AssignmentId, IntentId } from "../domain/ids.ts"
import type { SnoozeCounts, Touched } from "../domain/reminder.ts"
import { isSessionId } from "./delivery.ts"
import { commitFile, encodeJson, hasCode, io, readJson } from "./files.ts"
import { localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"

// What the end-of-work reminder keeps per clone, under `local/reminders` where version control never
// looks: the Intents and Assignments each session opened or used, when each session was last
// reminded, and the idle stops already counted against each snooze. Each file is replaced through a
// rename, so a reader sees the old content or the new. The record of a session is written under the
// state lock by the command that changed the work; the hook writes only the other two files.

/** The environment variables that carry the id of the session a command runs in, in order. */
const SESSION_VARIABLES: ReadonlyArray<string> = [
  "CLAUDE_CODE_SESSION_ID",
  "PI_SESSION_ID",
  "CODEX_THREAD_ID",
  "ANTIGRAVITY_CONVERSATION_ID",
]

/**
 * The id of the session a command runs in: `CLAUDE_CODE_SESSION_ID`, which Claude Code sets in
 * every Bash tool process and hook to the `session_id` of the hook payloads, else `PI_SESSION_ID`,
 * which Pi's bash tool sets to the session id its extensions see, else the id Codex or `agy` sets
 * in the shells of a conversation, else one for the T3 Code thread, whatever host it runs. That
 * thread's own id has characters no file name may have. Undefined when none holds a usable id.
 */
export const sessionOf = (
  env: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  for (const name of SESSION_VARIABLES) {
    const value = env[name]?.trim()
    if (isSessionId(value)) return value
  }
  const thread = env["T3CODE_THREAD_ID"]?.trim()
  return thread === undefined || thread === ""
    ? undefined
    : `t3-${createHash("sha1").update(thread).digest("hex").slice(0, 16)}`
}

const TouchedFile = Schema.Struct({
  intents: Schema.Array(IntentId),
  assignments: Schema.Array(AssignmentId),
})
const FiredFile = Schema.Struct({ at: Schema.Number })
const ChildFile = Schema.Struct({ at: Schema.Number })
const CountsFile = Schema.Struct({ counts: Schema.Record(Schema.String, Schema.Int) })

const folder = (directory: string) => localFile(directory, "reminders")

/** The file that lists what a session opened or used. */
export const touchedFile = (directory: string, sessionId: string) =>
  join(folder(directory), "touched", `${sessionId}.json`)

/** The file that holds when a session was last reminded, in milliseconds since the epoch. */
export const firedFile = (directory: string, sessionId: string) =>
  join(folder(directory), "fired", `${sessionId}.json`)

/** The file that holds the idle stops counted against each snooze. */
export const countsFile = (directory: string) => join(folder(directory), "snoozes.json")

/**
 * How long a child cloud session counts as running after the last sign of it (its creation, or a
 * check that still showed it working). A child is meant to end through an archive or a status the
 * session saw, but a root that never checks it again must not stay silent for good, so a record
 * older than this stops holding the reminder back. The bound errs toward silence: a cloud session
 * can work for hours.
 */
export const CHILD_WINDOW_MS = 12 * 60 * 60 * 1000

/** Files nobody has written for this long belong to sessions that ended, and are removed. */
const STALE_MS = 30 * 24 * 60 * 60 * 1000

const prune = (directory: string, now: number) =>
  Effect.forEach(
    ["touched", "fired", "children"],
    (name) => {
      const where = join(folder(directory), name)
      return io(where, () => readdir(where)).pipe(
        Effect.flatMap((names) =>
          Effect.forEach(
            names,
            (file) =>
              io(file, () => stat(join(where, file))).pipe(
                Effect.filterOrFail((found) => now - found.mtimeMs > STALE_MS),
                Effect.flatMap(() =>
                  io(file, () => rm(join(where, file), { force: true, recursive: true })),
                ),
                Effect.ignore,
              ),
            { discard: true },
          ),
        ),
        Effect.ignore,
      )
    },
    { discard: true },
  )

/** The Intents and Assignments a session opened or used; none for a session without a record. */
export const readTouched = (directory: string, sessionId: string) =>
  readJson(TouchedFile, touchedFile(directory, sessionId)).pipe(
    Effect.map((found): Touched => found ?? { intents: [], assignments: [] }),
  )

/** What a transition wrote that counts as the session having opened or used it. */
interface Changed {
  readonly intents?: ReadonlyArray<{ readonly id: string }>
  readonly assignments?: ReadonlyArray<{ readonly id: string; readonly intentId: string }>
  readonly activeIntent?: string
}

/**
 * Adds what a transition created, dispatched, updated or put in use to the record of the session it
 * ran in (see {@link sessionOf}), with the Intent of each Assignment. Call it under the state lock.
 * A command outside a session records nothing, and a record that cannot be written is not a
 * failure: the work is already stored, and the reminder only misses the item.
 */
export const recordTouched = (
  directory: string,
  env: Readonly<Record<string, string | undefined>>,
  change: Changed,
) => {
  const sessionId = sessionOf(env)
  const intents = [
    ...(change.intents ?? []).map(({ id }) => id),
    ...(change.assignments ?? []).map(({ intentId }) => intentId),
    ...(change.activeIntent === undefined ? [] : [change.activeIntent]),
  ]
  const assignments = (change.assignments ?? []).map(({ id }) => id)
  if (sessionId === undefined || (intents.length === 0 && assignments.length === 0))
    return Effect.void
  return Effect.gen(function* () {
    const known = yield* readTouched(directory, sessionId).pipe(
      Effect.orElseSucceed((): Touched => ({ intents: [], assignments: [] })),
    )
    const next = {
      intents: [...new Set([...known.intents, ...intents])],
      assignments: [...new Set([...known.assignments, ...assignments])],
    }
    yield* ensureLocalDirectory(directory)
    yield* commitFile(touchedFile(directory, sessionId), yield* encodeJson(TouchedFile, next))
    yield* prune(directory, yield* Clock.currentTimeMillis)
  }).pipe(Effect.ignore)
}

/** The idle stops counted against each snooze; none before the first. */
export const readCounts = (directory: string) =>
  readJson(CountsFile, countsFile(directory)).pipe(
    Effect.map((found): SnoozeCounts => found?.counts ?? {}),
  )

/**
 * Counts one idle stop against each key and forgets every key not in `keep` (a snooze that was
 * replaced or whose item closed). Not under the lock: two stops at the same moment may count once.
 */
export const countStops = (
  directory: string,
  counts: SnoozeCounts,
  counted: ReadonlyArray<string>,
  keep: ReadonlyArray<string>,
) => {
  const next = Object.fromEntries(
    keep.map((key) => [key, (counts[key] ?? 0) + (counted.includes(key) ? 1 : 0)]),
  )
  return JSON.stringify(next) === JSON.stringify(counts)
    ? Effect.void
    : ensureLocalDirectory(directory).pipe(
        Effect.andThen(encodeJson(CountsFile, { counts: next })),
        Effect.flatMap((text) => commitFile(countsFile(directory), text)),
      )
}

/** True when the session was reminded less than `gapMs` ago. */
export const firedWithin = (directory: string, sessionId: string, gapMs: number) =>
  readJson(FiredFile, firedFile(directory, sessionId)).pipe(
    Effect.zip(Clock.currentTimeMillis),
    Effect.map(([found, now]) => found !== undefined && now - found.at < gapMs),
  )

/** Records that the session was reminded now. */
export const markFired = (directory: string, sessionId: string) =>
  Effect.gen(function* () {
    yield* ensureLocalDirectory(directory)
    yield* commitFile(
      firedFile(directory, sessionId),
      yield* encodeJson(FiredFile, { at: yield* Clock.currentTimeMillis }),
    )
  })

/** The file that marks a child cloud session, created by `parent`, as running. */
export const childFile = (directory: string, parent: string, child: string) =>
  join(folder(directory), "children", parent, `${child}.json`)

/**
 * Records that the session `parent` created the child cloud session `child`, which counts as
 * running until {@link endChild} or {@link CHILD_WINDOW_MS}. One file per child, written by a
 * rename, so parallel launches never overwrite each other. Both ids must be usable as file names.
 */
export const recordChild = (directory: string, parent: string, child: string) =>
  isSessionId(parent) && isSessionId(child)
    ? Effect.gen(function* () {
        yield* ensureLocalDirectory(directory)
        yield* commitFile(
          childFile(directory, parent, child),
          yield* encodeJson(ChildFile, { at: yield* Clock.currentTimeMillis }),
        )
        yield* prune(directory, yield* Clock.currentTimeMillis)
      })
    : Effect.void

/**
 * Forgets a child cloud session in every parent's record, because it ended (archived, or a status
 * that shows it completed or failed): whichever session saw that, it is true for the creator too.
 */
export const endChild = (directory: string, child: string) => {
  if (!isSessionId(child)) return Effect.void
  const root = join(folder(directory), "children")
  return io(root, () => readdir(root)).pipe(
    Effect.flatMap((parents) =>
      Effect.forEach(
        parents,
        (parent) => io(parent, () => rm(join(root, parent, `${child}.json`), { force: true })),
        { discard: true },
      ),
    ),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.void,
    ),
  )
}

/**
 * The child cloud sessions `parent` created that are still taken to be running: recorded, not
 * ended, and not older than {@link CHILD_WINDOW_MS}. A folder that was never written has none; any
 * other read failure is an error, which the reminder reads as silence.
 */
export const runningChildren = (directory: string, parent: string) =>
  Effect.gen(function* () {
    if (!isSessionId(parent)) return [] as ReadonlyArray<string>
    const where = join(folder(directory), "children", parent)
    const names = yield* io(where, () => readdir(where)).pipe(
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([] as Array<string>),
      ),
    )
    const now = yield* Clock.currentTimeMillis
    const running: Array<string> = []
    for (const name of names) {
      const found = yield* readJson(ChildFile, join(where, name))
      if (found !== undefined && now - found.at < CHILD_WINDOW_MS)
        running.push(name.replace(/\.json$/, ""))
    }
    return running
  })
