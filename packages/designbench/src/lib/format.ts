/** A score on the 0 to 1000 scale, as the viewer shows it. */
export const formatScore = (score: number | null | undefined): string =>
  score === null || score === undefined ? "none" : String(Math.round(score))

/** A signed difference of two scores, with a real minus sign. */
export const formatDelta = (delta: number): string => {
  if (delta === 0) return "0"
  return `${delta > 0 ? "+" : "−"}${Math.abs(Math.round(delta))}`
}

/** A date and time in UTC, which is how the benchmark records them. */
export const formatWhen = (iso: string): string =>
  `${new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`

/** A length of time in minutes and seconds. */
export const formatDuration = (seconds: number): string =>
  `${Math.floor(seconds / 60)} min ${seconds % 60} s`

/** A cost in dollars, or `none` when the run did not record one. */
export const formatCost = (usd: number | null): string =>
  usd === null ? "none" : `$${usd.toFixed(2)}`

/** The first seven characters of a commit. */
export const shortCommit = (commit: string): string => commit.slice(0, 7)
