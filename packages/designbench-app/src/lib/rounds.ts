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

/** The rounds picked in the list, and the one a range starts from. */
export interface Picks {
  readonly picked: ReadonlyArray<string>
  readonly from?: string
}

/**
 * The picks after a press on a round's row, as a file manager does it: a plain press picks that
 * round alone (or drops it when it was the only one), `add` (Ctrl, or Command on a Mac) adds or
 * drops it and keeps the others, and `range` (Shift) picks every round from the last one pressed to
 * it. `order` is the rounds as the list shows them.
 *
 * @example
 *   pickRound({ picked: ["a"], from: "a" }, "c", ["a", "b", "c"], { range: true }).picked // ["a", "b", "c"]
 */
export const pickRound = (
  { picked, from }: Picks,
  id: string,
  order: ReadonlyArray<string>,
  { add = false, range = false }: { readonly add?: boolean; readonly range?: boolean } = {},
): Picks => {
  if (range && from !== undefined && order.includes(from)) {
    const start = order.indexOf(from)
    const end = order.indexOf(id)
    const between = order.slice(Math.min(start, end), Math.max(start, end) + 1)
    return { picked: add ? [...new Set([...picked, ...between])] : between, from }
  }
  const has = picked.includes(id)
  if (add) return { picked: has ? picked.filter((one) => one !== id) : [...picked, id], from: id }
  return { picked: has && picked.length === 1 ? [] : [id], from: id }
}

/**
 * What the picked rounds will compare, in one line: nothing picked says how to pick, one round is
 * set against the one before it, and several against each other. `compared` is {@link comparisonOf}
 * of the same picks.
 */
export const pickedWords = (
  picked: ReadonlyArray<string>,
  compared: ReadonlyArray<RoundRow>,
): string => {
  if (picked.length === 0) return "Pick rounds to compare them."
  const [newest, previous] = compared.toReversed()
  if (picked.length === 1)
    return compared.length === 2
      ? `${newest?.id} against ${previous?.id}, the round before it.`
      : `${picked[0]} has no earlier round to compare with.`
  return compared.length === picked.length
    ? `${picked.length} rounds picked.`
    : `${picked.length} rounds picked. Only rounds of one type compare: ${compared.length} of them do.`
}
