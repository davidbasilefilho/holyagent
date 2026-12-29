import { readStdin } from "@holyagent/core/platform/index.ts"
import { Effect } from "effect"

import { StdinMissing } from "./errors.ts"

/** The text on the standard input of the process; a terminal, or a read that fails, is StdinMissing. */
export const stdin = Effect.suspend(() =>
  process.stdin.isTTY
    ? Effect.fail(new StdinMissing({ reason: "stdin is a terminal" }))
    : Effect.tryPromise({
        try: (signal) => readStdin(signal),
        catch: (cause) => new StdinMissing({ reason: String(cause) }),
      }),
)

/** Fails with StdinMissing when the text read from standard input is blank. */
export const nonBlank = <E, R>(text: Effect.Effect<string, E, R>) =>
  Effect.filterOrFail(
    text,
    (read) => read.trim() !== "",
    () => new StdinMissing({ reason: "stdin was empty" }),
  )

/**
 * What a command can do without, read from standard input: undefined when there is none. A pipe
 * that stays open cannot be told from an empty one, so the wait ends after two seconds.
 */
export const ifGiven = <A, E, R>(read: Effect.Effect<A, E, R>) =>
  read.pipe(
    Effect.timeout("2 seconds"),
    Effect.orElseSucceed(() => undefined),
  )
