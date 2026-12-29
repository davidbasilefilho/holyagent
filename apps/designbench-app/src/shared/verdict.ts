import type { Condition } from "./benchmark.ts"

/**
 * The margin, in points of the 0 to 1000 run mean, under which two runs count as indistinguishable
 * when a round's judge recorded no margin of its own. It is the margin the blinded judge of round
 * 2026-12-web-3 named for a tie ("under the 25-point margin I use for indistinguishable"), so a
 * round without a recorded verdict is decided the way the judged rounds were: a gap of 25 points or
 * less is a tie, a larger one goes to the higher mean.
 */
export const DEFAULT_MARGIN = 25

/** Where a round's verdict came from: the judge's own words, the margin rule, or nothing to judge. */
export type VerdictSource = "judge" | "margin" | "none"

/** What a judge's report says about the round, once its blind labels are mapped back to runs. */
export interface JudgeVerdict {
  /** The verdict the report records, or `undefined` when it names none. */
  readonly verdict: Condition | "tie" | undefined
  /** The margin the report names for a tie, in points, or `undefined` when it names none. */
  readonly margin: number | undefined
}

const VERDICT_LINE = /\bVerdict\s+(A|B|tie)\b/i
const MARGIN_LINE = /\b(\d{1,3})-point margin\b/i

/**
 * Reads the verdict and the tie margin from a judge's `report.md`. The report names the builds by
 * their blind labels (`Verdict A`, `Verdict tie`); `blinding` maps each label to the run id behind
 * it, and `runs` maps each condition to its run id, so the label becomes a condition. A label the
 * blinding does not map is no verdict.
 */
export const readJudgeVerdict = (
  report: string,
  blinding: Readonly<Record<string, string>> | undefined,
  runs: Readonly<Partial<Record<Condition, string>>>,
): JudgeVerdict => {
  const margin = report.match(MARGIN_LINE)?.[1]
  const said = report.match(VERDICT_LINE)?.[1]
  const marginValue = margin === undefined ? undefined : Number(margin)
  if (said === undefined) return { verdict: undefined, margin: marginValue }
  if (said.toLowerCase() === "tie") return { verdict: "tie", margin: marginValue }
  const runId = blinding?.[said.toUpperCase()]
  const condition = (Object.keys(runs) as Array<Condition>).find((key) => runs[key] === runId)
  return { verdict: condition, margin: marginValue }
}

/**
 * The verdict the means alone give, with a margin: a gap of `margin` points or less is a tie, a
 * larger one goes to the higher mean. This is the fallback for a round whose judge recorded no
 * verdict; a recorded one always wins.
 */
export const verdictByMargin = (
  scores: Readonly<Record<Condition, number | null>>,
  margin: number = DEFAULT_MARGIN,
): Condition | "tie" | undefined => {
  const { baseline, holyagent } = scores
  if (baseline === null || holyagent === null) return undefined
  if (Math.abs(holyagent - baseline) <= margin) return "tie"
  return holyagent > baseline ? "holyagent" : "baseline"
}
