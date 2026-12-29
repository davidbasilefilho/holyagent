import { Option, Schema } from "effect"

import type { Assignment } from "../domain/assignment.ts"

const Line = Schema.String.check(Schema.isPattern(/\S/))

const StepsOf50 = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 1000 }),
  Schema.isMultipleOf(50),
)

/**
 * What a member's review ends with: a score from 0 to 1000 and its evidence for each acceptance
 * criterion, by its number in the prompt, and the problems found.
 */
export const Scorecard = Schema.Struct({
  criteria: Schema.Array(
    Schema.Struct({ criterion: Schema.Int, score: StepsOf50, evidence: Line }),
  ),
  problems: Schema.Array(Schema.Struct({ serious: Schema.Boolean, where: Line, what: Line })),
})
/** One scorecard, see the schema of the same name. */
export type Scorecard = typeof Scorecard.Type

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Scorecard), {
  onExcessProperty: "error",
})

/** The part of a review prompt that asks for the scorecard, for a review with these criteria. */
export const SCORECARD_REQUEST = [
  "Score each acceptance criterion above, by its number, from 0 to 1000 in steps of 50: 0 is not met, 500 is met in the main case with a gap you can show, 1000 is met with nothing left that you could find. Score only what you can point to: evidence names the file and line you read or the output you saw, and a criterion you could not check is left out, not guessed.",
  "A problem is serious when it breaks a criterion, loses or exposes data, or breaks what worked before. Name where it is and what happens.",
  "End your answer with this scorecard, in one `json` code block and with nothing after it:",
  "```json",
  '{"criteria": [{"criterion": 1, "score": 850, "evidence": "src/a.ts:12 returns early on an empty list"}], "problems": [{"serious": true, "where": "src/a.ts:30", "what": "a second save overwrites the first"}]}',
  "```",
] as const

/** What a review's scorecard adds up to, as `assignment council run` prints it. */
export interface Scored {
  /**
   * `blocked` when a serious problem is open or a blocking criterion scored under 500, `incomplete`
   * when a criterion has no score or no scorecard could be read, `pass` otherwise.
   */
  readonly verdict: "pass" | "blocked" | "incomplete"
  /** The mean over the criteria scored, rounded; absent when none was. */
  readonly score?: number
  /** The numbers of the criteria with no score. */
  readonly unscored: ReadonlyArray<number>
  /** How many serious problems the member found. */
  readonly serious: number
}

/** The last fenced block of an answer: the scorecard is asked for at the end. */
const lastBlock = (answer: string): string | undefined =>
  [...answer.matchAll(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)].at(-1)?.[1]

/**
 * Reads the scorecard at the end of a review and works out its score and verdict. The numbers are
 * computed here and not taken from the member. A criterion scored twice, or one the Assignment does
 * not have, makes the card unreadable, since nobody can say which score counts.
 *
 * @example
 *   scoreReview(assignment.criteria, run.result) // { verdict: "pass", score: 925, unscored: [], serious: 0 }
 */
export const scoreReview = (criteria: Assignment["criteria"], answer: string): Scored => {
  const all = criteria.map((_, index) => index + 1)
  const unreadable: Scored = { verdict: "incomplete", unscored: all, serious: 0 }
  const block = lastBlock(answer)
  const card = block === undefined ? undefined : Option.getOrUndefined(decode(block))
  if (card === undefined) return unreadable
  const scores = new Map(card.criteria.map(({ criterion, score }) => [criterion, score]))
  if (scores.size !== card.criteria.length || [...scores.keys()].some((at) => !all.includes(at)))
    return unreadable
  const serious = card.problems.filter((problem) => problem.serious).length
  const unscored = all.filter((at) => !scores.has(at))
  const failed = criteria.some(
    ({ blocking }, index) => blocking && (scores.get(index + 1) ?? 1000) < 500,
  )
  const total = [...scores.values()].reduce((sum, score) => sum + score, 0)
  return {
    verdict: serious > 0 || failed ? "blocked" : unscored.length > 0 ? "incomplete" : "pass",
    ...(scores.size === 0 ? {} : { score: Math.round(total / scores.size) }),
    unscored,
    serious,
  }
}
