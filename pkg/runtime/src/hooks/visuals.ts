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

/** One thing the agent did: a text the person reads, or a visual it showed. */
export interface Part {
  readonly text?: string | undefined
  readonly drew?: boolean
}

/** A step of a thread: the person wrote, or the agent said or did something. */
export type Step = "asked" | ReadonlyArray<Part>

const isLong = (text: string | undefined): boolean =>
  text !== undefined && Array.from(text).length >= LONG_ANSWER

/**
 * How many of the last longer answers came without a visual, counted from the newest step back to
 * the first answer that had one.
 */
const answersUnseen = (newestFirst: Iterable<Step>): number => {
  let unseen = 0
  let long = false
  let drawn = false
  for (const step of newestFirst) {
    if (step === "asked") {
      if (long && drawn) return unseen
      if (long) unseen += 1
      long = false
      drawn = false
      continue
    }
    for (const { text, drew } of step) {
      if (drew) drawn = true
      if (isLong(text)) long = true
    }
  }
  return unseen
}

/** The steps in the end of a Claude Code transcript, newest first. */
function* transcriptSteps(tail: string): Generator<Step> {
  for (const line of tail.split("\n").toReversed()) {
    if (
      line.includes('"type":"user"') &&
      !line.includes('"tool_result"') &&
      !line.includes('"isMeta":true')
    ) {
      yield "asked"
      continue
    }
    if (!line.includes('"type":"assistant"')) continue
    const entry = Option.getOrUndefined(Schema.decodeUnknownOption(Said)(line))
    if (entry !== undefined)
      yield entry.message.content.map(({ text, name = "", input }) => ({
        text: name.endsWith("__send_to_user") ? input?.message : text,
        drew: name.endsWith("__html_render"),
      }))
  }
}

/**
 * The line that tells the root in T3 Code how many longer answers in a row had no visual, or
 * undefined with fewer than {@link UNSEEN_ANSWERS}. In a long thread the root stops drawing without
 * noticing.
 */
export const visualsLine = (newestFirst: Iterable<Step>): string | undefined => {
  const unseen = answersUnseen(newestFirst)
  return unseen < UNSEEN_ANSWERS
    ? undefined
    : `The last ${unseen} longer answers in this thread had no visual.`
}

/** {@link visualsLine} for the end of a Claude Code transcript. */
export const transcriptVisualsLine = (tail: string): string | undefined =>
  visualsLine(transcriptSteps(tail))
