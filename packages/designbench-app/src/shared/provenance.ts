import { shortCommit } from "../lib/format.ts"
import { RUN_CONDITION_LABELS } from "./benchmark.ts"
import type { RoundRow, RunOrigin } from "./data.ts"

/** What the site says of a fact the round did not record; a count of zero, or no score, is `none`. */
export const NOT_RECORDED = "not recorded"

/** One condition of the line: its label and version, then `@` and the short commit it came from. */
const originText = ({ condition, version, ref }: RunOrigin): string => {
  const name =
    condition === "baseline"
      ? "Baseline frontend-design"
      : `${RUN_CONDITION_LABELS[condition]}${version === null ? "" : ` ${version}`}`
  return `${name} @ ${ref === null ? NOT_RECORDED : shortCommit(ref)}`
}

/**
 * The line that says what a round's scores rest on: the judge kit's commit, then each condition's
 * label and version with the short commit it was built from. A baseline has no commit, so it shows
 * the hash of the skill it loaded.
 *
 * @example
 *   provenanceText(round) // "judge @ 3f9a1c2 / HolyAgent 0.5.1 @ e053301 / Baseline frontend-design @ d1d1d1d"
 */
export const provenanceText = (round: Pick<RoundRow, "judgeKit" | "origins">): string =>
  [
    `judge @ ${round.judgeKit === null ? NOT_RECORDED : shortCommit(round.judgeKit)}`,
    ...round.origins.map(originText),
  ].join(" / ")
