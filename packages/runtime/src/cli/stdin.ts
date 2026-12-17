import { Effect } from "effect"

import { readStdin } from "../../../core/src/platform/index.ts"
import { StdinMissing } from "./errors.ts"

/** The text on the standard input of the process; a terminal, or a read that fails, is StdinMissing. */
export const stdin = Effect.suspend(() =>
  process.stdin.isTTY
    ? Effect.fail(new StdinMissing({ reason: "stdin is a terminal" }))
    : Effect.tryPromise({
        try: () => readStdin(),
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
