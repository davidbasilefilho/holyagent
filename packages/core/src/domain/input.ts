import { Effect, Schema } from "effect"

import { InvalidDraft } from "./errors.ts"

/** The problems of a refused input on one line, each with the place it is at. */
export const problemsOf = (error: { readonly message: string }): string =>
  error.message.replace(/\n\s+at /g, " at ").replace(/\n/g, "; ")

/**
 * Decodes the input of a transition, failing on excess properties and with every problem at once. A
 * mismatch is an InvalidDraft that says everything that is wrong, so a transition refuses bad input
 * before it changes anything.
 */
export const decodeInput = <S extends Schema.Decoder<unknown>>(schema: S, input: unknown) =>
  Schema.decodeUnknownEffect(schema, { onExcessProperty: "error", errors: "all" })(input).pipe(
    Effect.mapError((error) => new InvalidDraft({ message: problemsOf(error) })),
  )
