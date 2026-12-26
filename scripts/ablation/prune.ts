/** One case that cites a rule: its pass rate (0 to 1) with the rule and without it. */
export interface CaseRates {
  readonly name: string
  readonly with: number
  readonly without: number
}

/** What the prune rule reads about one rule: the cases that cite it and the words of both arms. */
export interface Evidence {
  readonly rule: string
  /** The cases that cite the rule; a case that does not cite it says nothing about it. */
  readonly cases: ReadonlyArray<CaseRates>
  readonly wordsWith: number
  readonly wordsWithout: number
}

/**
 * Why a rule is kept or pruned: `uncited` (no case cites it, so nothing measures it), `dropped` (a
 * citing case lost more than the margin), `tie` (a citing case lost exactly the margin), `larger`
 * (the arm without the rule is not smaller) and `harmless` (every citing case lost less than the
 * margin).
 */
export type Reason = "uncited" | "dropped" | "tie" | "larger" | "harmless"

/** The verdict on one rule. `drop` is the largest loss on a citing case, in percentage points. */
export interface Verdict {
  readonly rule: string
  readonly prune: boolean
  readonly reason: Reason
  readonly drop: number | null
}

// A rate of 1/3 less one of 2/3 is 33.333...: rounding to six places keeps a drop that is exactly
// the margin on the margin, and not a hair either side of it.
const points = (value: number) => Math.round(value * 1e6) / 1e6

/** The gap from `lower` to `higher`, both pass rates from 0 to 1, in percentage points. */
export const gapPoints = (higher: number, lower: number): number => points((higher - lower) * 100)

/**
 * The registered prune rule for one rule (a requirement id, or a file and section). It is pruned
 * only when removing it measurably cost nothing: every case that cites it lost less than `delta`
 * percentage points of pass rate, and the arm without it is smaller. It is kept when no case cites
 * it, when a citing case lost `delta` points or more, and when the arm without it is not smaller. A
 * loss of exactly `delta` is the tie, and the tie keeps the rule.
 */
export const decide = (evidence: Evidence, delta: number): Verdict => {
  const { rule } = evidence
  if (evidence.cases.length === 0) return { rule, prune: false, reason: "uncited", drop: null }
  const drop = Math.max(...evidence.cases.map((entry) => gapPoints(entry.with, entry.without)))
  const margin = points(delta)
  if (drop > margin) return { rule, prune: false, reason: "dropped", drop }
  if (drop === margin) return { rule, prune: false, reason: "tie", drop }
  if (evidence.wordsWithout >= evidence.wordsWith)
    return { rule, prune: false, reason: "larger", drop }
  return { rule, prune: true, reason: "harmless", drop }
}

/** One layer of the first stage: its gap to the layer below it and whether it is a candidate. */
export interface Tier {
  readonly gap: number
  readonly candidate: boolean
}

/** The first stage's reading of three arms: which layers the second stage may try to prune. */
export interface Tiers {
  /** `full` against `domain-only`: the root layer (agents, hooks, CLI, root-internal skills). */
  readonly root: Tier
  /** `domain-only` against `minimal`: the domain layer (the standalone category skills). */
  readonly domain: Tier
}

const tier = (higher: number, lower: number, delta: number): Tier => {
  const gap = gapPoints(higher, lower)
  return { gap, candidate: gap < points(delta) }
}

/**
 * Reads the first stage's pass rates (0 to 1). The root layer becomes a candidate for the second
 * stage when `domain-only` is within `delta` points of `full`, and the domain layer when `minimal`
 * is within `delta` points of `domain-only`; a gap of exactly `delta` keeps the layer.
 */
export const tiers = (
  rates: { readonly full: number; readonly domainOnly: number; readonly minimal: number },
  delta: number,
): Tiers => ({
  root: tier(rates.full, rates.domainOnly, delta),
  domain: tier(rates.domainOnly, rates.minimal, delta),
})
