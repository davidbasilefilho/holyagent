import type { RoundRow } from "../shared/data.ts"

/** The rounds oldest first, the order an iteration runs in. */
export const chronological = (rounds: ReadonlyArray<RoundRow>): ReadonlyArray<RoundRow> =>
  rounds.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt))

/** The rounds a page shows: all of them, or only the valid ones when invalid rounds are hidden. */
export const visibleRounds = (
  rounds: ReadonlyArray<RoundRow>,
  hideInvalid: boolean,
): ReadonlyArray<RoundRow> =>
  hideInvalid ? rounds.filter((round) => round.invalid === null) : rounds

/** The newest round among `rounds`. */
export const latestOf = (rounds: ReadonlyArray<RoundRow>): RoundRow | undefined =>
  chronological(rounds).at(-1)

/** The round that ran just before `id` among `rounds`, the iteration it follows. */
export const previousOf = (id: string, rounds: ReadonlyArray<RoundRow>): RoundRow | undefined => {
  const ordered = chronological(rounds)
  const index = ordered.findIndex((round) => round.id === id)
  return index > 0 ? ordered[index - 1] : undefined
}

/**
 * The rounds a comparison shows, oldest first. Several chosen rounds are compared with each other;
 * one chosen round is compared with the iteration before it. Rounds not among `rounds` (unknown, or
 * hidden as invalid) are dropped.
 */
export const comparisonOf = (
  chosen: ReadonlyArray<string>,
  rounds: ReadonlyArray<RoundRow>,
): ReadonlyArray<RoundRow> => {
  const known = chronological(rounds).filter((round) => chosen.includes(round.id))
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
