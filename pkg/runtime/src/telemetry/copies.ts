import { Effect, Schema } from "effect"

import { MAX_SESSION_RECORD_BYTES } from "./limits.ts"

/**
 * What the sync reads in the record of a session, to choose between two copies of it. The program
 * in Blood, which writes the records, checks the whole of one before it counts it
 * (pkg/telemetry/record.blood).
 */
const Copy = Schema.Struct({
  schema: Schema.Literal(2),
  harness: Schema.String,
  key: Schema.String,
  machine: Schema.String,
  startedAt: Schema.String,
  lastAt: Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)),
  state: Schema.Literals(["open", "final"]),
  usage: Schema.Struct({
    calls: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  }),
})
type Copy = typeof Copy.Type

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(Copy))

/**
 * The record of a session in `text`, or undefined when there is none or its own fields give another
 * path than `path`: a remote can write anything there.
 */
const copyAt = (path: string, text: string): Effect.Effect<Copy | undefined> =>
  Buffer.byteLength(text) > MAX_SESSION_RECORD_BYTES
    ? Effect.succeed(undefined)
    : decode(text).pipe(
        Effect.map((it) =>
          `${it.machine}/sessions/${it.startedAt.slice(0, 7)}/${it.harness}-${it.key}.json` === path
            ? it
            : undefined,
        ),
        Effect.orElseSucceed((): Copy | undefined => undefined),
      )

/**
 * Whether `theirs` counts rather than `ours`: the one that goes on for longer, then the one with
 * more calls, then a final one. The two are of one machine, as its id is part of their path. The
 * program chooses between the copies of two machines by the same rule (`Counted.beats` in
 * pkg/telemetry/summary.blood).
 */
const isLater = (ours: Copy, theirs: Copy): boolean => {
  if (ours.lastAt !== theirs.lastAt) return theirs.lastAt > ours.lastAt
  if (ours.usage.calls !== theirs.usage.calls) return theirs.usage.calls > ours.usage.calls
  return ours.state !== theirs.state && theirs.state === "final"
}

/**
 * The later of two copies of the record at `path`. One that is no record, or not the one of that
 * path, loses.
 */
export const laterCopy = (path: string, ours: string, theirs: string): Effect.Effect<string> =>
  Effect.all([copyAt(path, ours), copyAt(path, theirs)]).pipe(
    Effect.map(([a, b]) => {
      if (b === undefined) return a === undefined && ours === "" ? theirs : ours
      return a !== undefined && !isLater(a, b) ? ours : theirs
    }),
  )
