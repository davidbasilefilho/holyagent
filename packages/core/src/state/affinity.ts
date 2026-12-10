import { join } from "node:path"

import { Effect, Schema } from "effect"

import { commitFile, encodeJson, readText } from "./files.ts"
import { localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"

// A thread that ran on a provider and model has that model's prompt cache warm there, so its next
// turn stays on the route while it is eligible and available (see `selectConfiguredRoute`). The
// thread of a Pi specialist is its Assignment. The dispatch records the route it chose, and the
// next dispatch of the same Assignment reads it. One file per thread under `local/affinity`, made
// through a rename like every state file, and read without a lock.

/** A provider and model a thread ran on, as Pi's catalog names them. */
export const RouteBinding = Schema.Struct({
  /** The provider id in Pi's catalog. */
  provider: Schema.String,
  /** The model id as the provider names it. */
  model: Schema.String,
})
/** A decoded route binding. */
export type RouteBinding = typeof RouteBinding.Type

/** One move of a thread to another route, with the reason it left the first. */
export const ThreadMove = Schema.Struct({
  /** When the move was decided, an ISO timestamp. */
  at: Schema.String,
  from: RouteBinding,
  to: RouteBinding,
  /** Why the thread left `from`: ineligible, unavailable or exhausted, with the detail. */
  reason: Schema.String,
})
/** A decoded thread move. */
export type ThreadMove = typeof ThreadMove.Type

/** What `local/affinity/<thread>.json` holds. */
export const ThreadAffinity = Schema.Struct({
  /** The thread: the Assignment id. */
  thread: Schema.String,
  /** The route the thread ran on last. */
  route: RouteBinding,
  /** The reasoning level of that run. */
  effort: Schema.String,
  /** When that run was dispatched, an ISO timestamp. */
  at: Schema.String,
  /** The moves the thread made, oldest first, at most {@link MAX_MOVES}. */
  moves: Schema.Array(ThreadMove),
})
/** A decoded thread affinity. */
export type ThreadAffinity = typeof ThreadAffinity.Type

/** How many moves a thread keeps: the record shows the recent history, not an unbounded log. */
export const MAX_MOVES = 20

const affinityFolder = (directory: string) => localFile(directory, "affinity")

const affinityFile = (directory: string, thread: string) =>
  join(affinityFolder(directory), `${thread.replace(/[^A-Za-z0-9._-]/g, "_")}.json`)

/**
 * The record of a thread, or `undefined` for a thread that never ran or whose file is unreadable: a
 * damaged note can never block routing, it only forgets where the thread ran.
 */
export const readThreadAffinity = (directory: string, thread: string) =>
  readText(affinityFile(directory, thread)).pipe(
    Effect.flatMap((text) =>
      text === undefined
        ? Effect.succeed(undefined)
        : Schema.decodeUnknownEffect(Schema.fromJsonString(ThreadAffinity), {
            onExcessProperty: "error",
          })(text),
    ),
    Effect.orElseSucceed((): ThreadAffinity | undefined => undefined),
  )

/**
 * Records that a thread was dispatched on `route` at `effort`. A route other than the one on record
 * is a move: it is appended to the thread's moves with `reason`, the one `selectConfiguredRoute`
 * gave for leaving the earlier route (a move without a reason is recorded as unexplained, never
 * dropped). The same route again changes only the time. Takes no lock; the file is replaced through
 * a rename.
 */
export const recordThreadRun = (
  directory: string,
  thread: string,
  route: RouteBinding,
  effort: string,
  now: Date,
  reason?: string,
) =>
  Effect.gen(function* () {
    const previous = yield* readThreadAffinity(directory, thread)
    const moved =
      previous !== undefined &&
      (previous.route.provider !== route.provider || previous.route.model !== route.model)
    const moves = [
      ...(previous?.moves ?? []),
      ...(moved
        ? [
            {
              at: now.toISOString(),
              from: previous.route,
              to: route,
              reason: reason ?? "moved without a stated reason",
            },
          ]
        : []),
    ].slice(-MAX_MOVES)
    const record: ThreadAffinity = { thread, route, effort, at: now.toISOString(), moves }
    yield* ensureLocalDirectory(directory)
    yield* commitFile(affinityFile(directory, thread), yield* encodeJson(ThreadAffinity, record))
    return record
  })
