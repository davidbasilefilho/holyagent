import { Option, Schema } from "effect"

/** The shortest answer, in characters, that counts as a longer one. */
const LONG_ANSWER = 400

/** How many longer answers in a row without a visual are worth a line. */
const UNSEEN_ANSWERS = 2

/** A line of a transcript in which the agent says or does something. */
const Said = Schema.fromJsonString(
  Schema.Struct({
    message: Schema.Struct({
      content: Schema.Array(
        Schema.Struct({
          text: Schema.optional(Schema.String),
          name: Schema.optional(Schema.String),
          input: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
        }),
      ),
    }),
  }),
)

const isLong = (text: string | undefined): boolean =>
  text !== undefined && Array.from(text).length >= LONG_ANSWER

/**
 * How many of the last longer answers in the end of a transcript came without a visual, counted
 * back from the last one to the first that had one.
 */
const answersUnseen = (tail: string): number => {
  let unseen = 0
  let long = false
  let drawn = false
  for (const line of tail.split("\n").toReversed()) {
    if (
      line.includes('"type":"user"') &&
      !line.includes('"tool_result"') &&
      !line.includes('"isMeta":true')
    ) {
      if (long && drawn) return unseen
      if (long) unseen += 1
      long = false
      drawn = false
      continue
    }
    if (!line.includes('"type":"assistant"')) continue
    const entry = Option.getOrUndefined(Schema.decodeUnknownOption(Said)(line))
    for (const { text, name = "", input } of entry?.message.content ?? []) {
      if (name.endsWith("__html_render")) drawn = true
      if (isLong(text) || (name.endsWith("__send_to_user") && isLong(input?.message))) long = true
    }
  }
  return unseen
}

/**
 * The line that tells the root in T3 Code how many longer answers in a row had no visual, or
 * undefined with fewer than {@link UNSEEN_ANSWERS}. In a long thread the root stops drawing without
 * noticing.
 */
export const visualsLine = (tail: string): string | undefined => {
  const unseen = answersUnseen(tail)
  return unseen < UNSEEN_ANSWERS
    ? undefined
    : `The last ${unseen} longer answers in this thread had no visual.`
}
