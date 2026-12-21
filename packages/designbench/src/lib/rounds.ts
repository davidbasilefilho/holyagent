import type { RoundRow } from "../shared/data.ts"
import { isDeprecated } from "../shared/deprecated.ts"

/** The rounds oldest first, the order an iteration runs in. */
export const chronological = (rounds: ReadonlyArray<RoundRow>): ReadonlyArray<RoundRow> =>
  rounds.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt))

/**
 * The rounds in the order the list shows them: the current rounds first, the deprecated ones after
 * them, and each part by time, newest first unless `newestFirst` is false.
 */
export const listed = (
  rounds: ReadonlyArray<RoundRow>,
  newestFirst: boolean,
): ReadonlyArray<RoundRow> => {
  const ordered = newestFirst ? chronological(rounds).toReversed() : chronological(rounds)
  return [
    ...ordered.filter((round) => !isDeprecated(round.id)),
    ...ordered.filter((round) => isDeprecated(round.id)),
  ]
}

/** The rounds a page shows: all of them, or only the valid ones when invalid rounds are hidden. */
export const visibleRounds = (
  rounds: ReadonlyArray<RoundRow>,
  hideInvalid: boolean,
): ReadonlyArray<RoundRow> =>
  hideInvalid ? rounds.filter((round) => round.invalid === null) : rounds

/** The newest round among `rounds`. */
export const latestOf = (rounds: ReadonlyArray<RoundRow>): RoundRow | undefined =>
  chronological(rounds).at(-1)

/**
 * The round of the same type that ran just before `id` among `rounds`, the iteration it follows.
 * Rounds of another type are other kinds of artifact, so none of them is an iteration of this one.
 */
export const previousOf = (id: string, rounds: ReadonlyArray<RoundRow>): RoundRow | undefined => {
  const ordered = chronological(rounds)
  const index = ordered.findIndex((round) => round.id === id)
  const type = ordered[index]?.type
  return index > 0 ? ordered.slice(0, index).findLast((round) => round.type === type) : undefined
}

/**
 * The rounds a comparison shows, oldest first. Several chosen rounds are compared with each other;
 * one chosen round is compared with the iteration before it. Rounds not among `rounds` (unknown, or
 * hidden as invalid) are dropped, and so are rounds of another type than the newest chosen round:
 * their gates and sizes are not the same, so they cannot be set side by side.
 */
export const comparisonOf = (
  chosen: ReadonlyArray<string>,
  rounds: ReadonlyArray<RoundRow>,
): ReadonlyArray<RoundRow> => {
  const chosenRounds = chronological(rounds).filter((round) => chosen.includes(round.id))
  const type = chosenRounds.at(-1)?.type
  const known = chosenRounds.filter((round) => round.type === type)
  const [only] = known
  if (known.length !== 1 || only === undefined) return known
  const previous = previousOf(only.id, rounds)
  return previous === undefined ? known : [previous, only]
}

/** Reads the `rounds` search parameter: round ids joined by commas. */
export const parseRounds = (value: unknown): ReadonlyArray<string> =>
  typeof value === "string"
    ? value
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id))
    : []

/**
 * What the picked rounds will compare, in one line for the bar above the rounds table: a prompt
 * with nothing picked, the pair a single round makes with the one before it, or the count of
 * several. `compared` is {@link comparisonOf} of the same picks.
 *
 * @example
 *   pickedWords([], []) // "Tick a round to compare it with the one before it, or several to compare them."
 */
export const pickedWords = (
  picked: ReadonlyArray<string>,
  compared: ReadonlyArray<RoundRow>,
): string => {
  if (picked.length === 0)
    return "Tick a round to compare it with the one before it, or several to compare them."
  if (picked.length > 1) return `${compared.length} rounds, oldest first.`
  const [only, previous] = compared.toReversed()
  return compared.length === 2
    ? `${only?.id} against ${previous?.id}, the round before it.`
    : `${picked[0]} has no earlier round to compare with.`
}
