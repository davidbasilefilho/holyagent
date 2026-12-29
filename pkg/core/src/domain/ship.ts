import { Schema } from "effect"

/** The two ship timings that name no release: a later one not chosen yet, and no priority. */
export const SHIP_WORDS = ["future", "whenever"] as const

/** A release as the version it ships in: `0.5.1`, with no prerelease or build part. */
const RELEASE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/

/** What a ship timing may be, for a usage error, a schema failure and help text. */
export const SHIP_RULE =
  "a release version such as 0.5.1, future (a later release, not chosen yet) or whenever (no priority, when there is time)"

/** Whether a value is a ship timing: a release version, `future` or `whenever`. */
export const isShip = (value: string): boolean =>
  RELEASE.test(value) || (SHIP_WORDS as ReadonlyArray<string>).includes(value)

/** Whether a ship timing names a release and not one of the two words. */
export const isRelease = (value: string): boolean => RELEASE.test(value)

/**
 * When an Intent is meant to ship, as exactly one of: a specific release (a version such as
 * `0.5.1`), `future` (a later release, not chosen yet) or `whenever` (no priority, when there is
 * time). A release never equals either word, so the one string says which it is.
 */
export const Ship = Schema.String.check(
  Schema.makeFilter((value: string) => (isShip(value) ? undefined : `ship must be ${SHIP_RULE}`)),
)
/** One ship timing. */
export type Ship = typeof Ship.Type

const parts = (release: string): ReadonlyArray<number> => release.split(".").map(Number)

/**
 * Orders ship timings for a listing: specific releases from the earliest version, then `future`,
 * then `whenever`, then Intents with no ship timing. Versions compare number by number, so 0.10.0
 * follows 0.9.0.
 */
export const compareShip = (a: Ship | undefined, b: Ship | undefined): number => {
  const rank = (value: Ship | undefined) =>
    value === undefined ? 3 : value === "whenever" ? 2 : value === "future" ? 1 : 0
  if (rank(a) !== rank(b)) return rank(a) - rank(b)
  if (a === undefined || b === undefined || rank(a) !== 0) return 0
  const [left, right] = [parts(a), parts(b)]
  return left.reduce((order, part, at) => (order === 0 ? part - (right[at] ?? 0) : order), 0) || 0
}
